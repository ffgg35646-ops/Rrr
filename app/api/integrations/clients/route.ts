import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { normaliseSnapshot } from "@/lib/shop-data";

export const runtime = "nodejs";

async function requireOwner(request: Request) {
  const session = verifySession(bearerToken(request));
  if (!session?.accountId || !session.storeId || !ObjectId.isValid(session.sub)) {
    return { error: "انتهت جلسة الدخول.", status: 401 as const };
  }
  const db = await getDb();
  const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId });
  if (actor?.active === false) return { error: "تم إيقاف هذا الحساب.", status: 403 as const };
  if (!session.legacyOwner && !["owner", "admin"].includes(String(actor?.role || ""))) {
    return { error: "إدارة مفاتيح API متاحة للمالك أو المدير فقط.", status: 403 as const };
  }
  return { db, session };
}

function safeClient(client: Record<string, unknown>) {
  return {
    id: String(client.id || client._id || ""),
    name: String(client.name || ""),
    role: String(client.role || ""),
    branchId: String(client.branchId || ""),
    keyPrefix: String(client.keyPrefix || ""),
    active: client.active !== false,
    createdAt: client.createdAt,
    lastUsedAt: client.lastUsedAt || null
  };
}

export async function GET(request: Request) {
  try {
    const access = await requireOwner(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const clients = await access.db.collection("api_clients").find({ accountId: access.session.accountId }).sort({ createdAt: -1 }).toArray();
    return NextResponse.json({ clients: clients.map((client) => safeClient(client as Record<string, unknown>)) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل مفاتيح API حاليًا." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await requireOwner(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = await request.json() as { action?: string; id?: string; name?: string; role?: string; branchId?: string };
    const clients = access.db.collection("api_clients");
    const id = String(body.id || "");
    if (body.action === "revoke") {
      const result = await clients.updateOne({ accountId: access.session.accountId, id, active: true }, { $set: { active: false, revokedAt: new Date() } });
      if (!result.matchedCount) return NextResponse.json({ error: "مفتاح API غير موجود أو موقوف بالفعل." }, { status: 404 });
      return NextResponse.json({ success: true, active: false });
    }
    if (body.action !== "create") return NextResponse.json({ error: "نوع العملية غير مدعوم." }, { status: 400 });
    const name = String(body.name || "").trim();
    const role = String(body.role || "").trim();
    const branchId = String(body.branchId || "").trim();
    if (name.length < 2 || name.length > 80 || !role || !branchId) return NextResponse.json({ error: "أدخل اسم التكامل والدور والفرع." }, { status: 400 });

    const state = await access.db.collection<{ _id: string; snapshot?: unknown }>("shop_state").findOne({ _id: access.session.storeId });
    const snapshot = normaliseSnapshot(state?.snapshot || state);
    if (!snapshot.systemSettings.roles.some((item) => item.name === role)) return NextResponse.json({ error: "الدور المحدد غير موجود." }, { status: 400 });
    if (branchId !== "*" && !snapshot.branches.some((item) => item.id === branchId && !item.off)) return NextResponse.json({ error: "الفرع المحدد غير موجود أو غير نشط." }, { status: 400 });

    const apiKey = "rrr_live_" + newSecret(36);
    const client = {
      id: randomUUID(), accountId: access.session.accountId, storeId: access.session.storeId,
      name, role, branchId, keyPrefix: apiKey.slice(0, 16), keyHash: hashSecret(apiKey),
      active: true, createdAt: new Date(), createdBy: access.session.sub
    };
    await clients.insertOne(client);
    return NextResponse.json({ success: true, client: safeClient(client), apiKey }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء أو تحديث مفتاح API." }, { status: 503 });
  }
}
