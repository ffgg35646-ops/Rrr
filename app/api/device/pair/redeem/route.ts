import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { hashSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.accountId || !session.storeId) return NextResponse.json({ error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
    const body = await request.json() as { code?: string };
    const code = String(body.code || "").replace(/\s/g, "").toUpperCase();
    if (!/^[A-Z0-9]{40}$/.test(code)) return NextResponse.json({ error: "كود الربط يجب أن يتكون من 40 حرفًا." }, { status: 400 });
    const db = await getDb();
    const actor = await db.collection("users").findOne({
      _id: new ObjectId(session.sub),
      accountId: session.accountId
    });
    if (!actor || actor.active === false) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك صلاحية ربط الأجهزة." }, { status: 403 });
    if (!session.legacyOwner && !["owner", "admin"].includes(String(actor.role || ""))) {
      return NextResponse.json({ error: "ربط برنامج Windows متاح لمالك المنشأة أو المدير فقط." }, { status: 403 });
    }
    const codes = db.collection("device_pairing_codes");
    const pairing = await codes.findOne({ codeHash: hashSecret(code), status: "pending", expiresAt: { $gt: new Date() } });
    if (!pairing) return NextResponse.json({ error: "الكود غير صالح أو منتهي أو تم استخدامه." }, { status: 404 });
    const links = db.collection("device_links");
    await links.createIndex({ accountId: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
    await links.createIndex({ accountLock: 1 }, { unique: true, partialFilterExpression: { accountLock: { $exists: true } } });
    await links.createIndex({ deviceLock: 1 }, { unique: true, partialFilterExpression: { deviceLock: { $exists: true } } });
    const existing = await links.findOne({ accountId: session.accountId, status: { $in: ["active", "pending"] }, revokedAt: { $exists: false } });
    if (existing) return NextResponse.json({ error: "هذا الحساب مرتبط بالفعل بجهاز. افصل الجهاز الحالي أولًا." }, { status: 409 });
    const deviceExisting = await links.findOne({ deviceId: pairing.deviceId, status: { $in: ["active", "pending"] }, revokedAt: { $exists: false } });
    if (deviceExisting) return NextResponse.json({ error: "هذا البرنامج مرتبط بالفعل بحساب آخر. افصل الربط السابق أولًا." }, { status: 409 });
    const claimed = await codes.updateOne({ _id: pairing._id, status: "pending", expiresAt: { $gt: new Date() } }, {
      $set: { status: "claimed", claimedAt: new Date(), accountId: session.accountId, storeId: session.storeId, username: session.username }
    });
    if (claimed.modifiedCount !== 1) return NextResponse.json({ error: "تم استخدام الكود بالفعل." }, { status: 409 });
    await links.insertOne({
      accountId: session.accountId, accountLock: session.accountId, storeId: session.storeId, deviceId: pairing.deviceId, deviceLock: pairing.deviceId,
      deviceSecretHash: pairing.deviceSecretHash, status: "pending", createdAt: new Date(),
      pairingCodeId: pairing._id
    });
    return NextResponse.json({ ok: true, message: "تم قبول الكود. افتح البرنامج ليكمل تأكيد الربط." });
  } catch {
    return NextResponse.json({ error: "تعذر إتمام ربط الجهاز." }, { status: 503 });
  }
}
