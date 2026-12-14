import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";
import { normaliseSnapshot } from "@/lib/shop-data";
import { restrictSnapshotForAccess } from "@/lib/access-control";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const apiKey = request.headers.get("x-api-key") || "";
    if (!apiKey || apiKey.length > 256) return NextResponse.json({ error: "مفتاح API مطلوب." }, { status: 401 });
    const db = await getDb();
    const clients = db.collection("api_clients");
    const client = await clients.findOne({ keyHash: hashSecret(apiKey), active: true });
    if (!client) return NextResponse.json({ error: "مفتاح API غير صالح أو موقوف." }, { status: 401 });
    const state = await db.collection<{ _id: string; snapshot?: unknown }>("shop_state").findOne({ _id: String(client.storeId) });
    if (!state) return NextResponse.json({ error: "بيانات المنشأة غير متاحة." }, { status: 404 });
    const snapshot = normaliseSnapshot(state.snapshot || state);
    const branchId = String(client.branchId || "").trim();
    if (!branchId) return NextResponse.json({ error: "مفتاح API غير مرتبط بفرع أو نطاق فروع صريح." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    const restricted = restrictSnapshotForAccess(snapshot, {
      privileged: false,
      roleName: String(client.role || ""),
      branchId
    });
    await clients.updateOne({ _id: client._id, active: true }, { $set: { lastUsedAt: new Date() } });
    return NextResponse.json({
      version: restricted.version,
      store: restricted.name,
      data: restricted
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تنفيذ طلب API حاليًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
