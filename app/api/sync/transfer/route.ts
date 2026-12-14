import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

async function identity(request: Request) {
  const session = verifySession(bearerToken(request));
  if (session?.storeId) return {
    storeId: String(session.storeId),
    accountId: String(session.accountId || ""),
    userId: String(session.sub || ""),
    side: "web" as const,
    clientId: String(session.deviceId || request.headers.get("x-rrr-client-id") || "web-legacy").slice(0, 120)
  };
  const device = await getActiveDevice(request);
  return device ? {
    storeId: String(device.storeId),
    accountId: String(device.accountId),
    side: "windows" as const,
    clientId: String(device.deviceId).slice(0, 120)
  } : null;
}

async function activeWebUser(who: Awaited<ReturnType<typeof identity>>, db: Awaited<ReturnType<typeof getDb>>) {
  if (!who || who.side !== "web") return true;
  if (!ObjectId.isValid(who.userId)) return false;
  const actor = await db.collection("users").findOne({
    _id: new ObjectId(who.userId),
    accountId: who.accountId
  });
  return Boolean(actor && actor.active !== false);
}

async function activeLink(db: Awaited<ReturnType<typeof getDb>>, accountId: string, storeId: string) {
  return db.collection("device_links").findOne({
    accountId, storeId, status: "active", revokedAt: { $exists: false }
  });
}

export async function GET(request: Request) {
  try {
    const who = await identity(request);
    if (!who) return NextResponse.json({ error: "سجل الدخول أو اربط الجهاز أولًا." }, { status: 401 });
    const db = await getDb();
    if (!await activeWebUser(who, db)) return NextResponse.json({ error: "الحساب غير نشط ولا يملك صلاحية الوصول." }, { status: 403 });
    const link = await activeLink(db, who.accountId, who.storeId);
    if (!link) return NextResponse.json({ linked: false, request: null });
    const pending = await db.collection("sync_transfer_requests").findOne({
      storeId: who.storeId, targetSide: who.side, status: "pending"
    }, { sort: { requestedAt: 1 } });
    return NextResponse.json({
      linked: true,
      request: pending ? {
        id: String(pending._id),
        sourceSide: String(pending.sourceSide),
        requestedAt: pending.requestedAt instanceof Date ? pending.requestedAt.toISOString() : null
      } : null
    });
  } catch {
    return NextResponse.json({ error: "تعذر فحص طلبات التحديث حاليًا." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const who = await identity(request);
    if (!who) return NextResponse.json({ error: "سجل الدخول أو اربط الجهاز أولًا." }, { status: 401 });
    const db = await getDb();
    if (!await activeWebUser(who, db)) return NextResponse.json({ error: "الحساب غير نشط ولا يملك صلاحية الوصول." }, { status: 403 });
    const link = await activeLink(db, who.accountId, who.storeId);
    if (!link) return NextResponse.json({ linked: false, error: "Windows غير مربوط حاليًا بحساب الويب." }, { status: 409 });
    const body = await request.json().catch(() => ({})) as { action?: string; requestId?: string };
    const requests = db.collection("sync_transfer_requests");
    if (body.action === "complete") {
      if (!body.requestId) return NextResponse.json({ error: "معرّف طلب التحديث غير صالح." }, { status: 400 });
      await requests.updateOne(
        { _id: ObjectId.isValid(body.requestId) ? new ObjectId(body.requestId) : new ObjectId("000000000000000000000000"), storeId: who.storeId, targetSide: who.side, status: "pending" },
        { $set: { status: "completed", completedAt: new Date(), completedBy: who.clientId } }
      );
      return NextResponse.json({ ok: true });
    }
    const targetSide = who.side === "web" ? "windows" : "web";
    const existing = await requests.findOne({
      storeId: who.storeId, sourceSide: who.side, sourceClientId: who.clientId, targetSide, status: "pending"
    });
    if (existing) return NextResponse.json({ ok: true, requestId: String(existing._id), pending: true });
    const requestId = new ObjectId();
    await requests.insertOne({
      _id: requestId, storeId: who.storeId, accountId: who.accountId,
      sourceSide: who.side, sourceClientId: who.clientId, targetSide,
      status: "pending", requestedAt: new Date()
    });
    return NextResponse.json({ ok: true, requestId: requestId.toHexString(), pending: true });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء طلب التحديث حاليًا، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
