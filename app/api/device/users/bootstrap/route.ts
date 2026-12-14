import { NextResponse } from "next/server";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { createWindowsUserSession } from "@/lib/auth";
import { getActiveDevice, hashSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const device = await getActiveDevice(request);
  if (!device) return NextResponse.json({ error: "الجهاز غير مرتبط أو تم إيقاف ربطه." }, { status: 401 });

  const body = await request.json().catch(() => ({})) as {
    bootstrapToken?: string;
    user?: { id?: string; username?: string; salt?: string; passwordHash?: string };
  };
  const bootstrapToken = String(body.bootstrapToken || "");
  const id = String(body.user?.id || "").trim();
  const username = String(body.user?.username || "").trim();
  const salt = String(body.user?.salt || "");
  const passwordHash = String(body.user?.passwordHash || "");
  if (!/^[a-f0-9]{64}$/i.test(bootstrapToken) || !id || id.length > 120 ||
      !/^[a-zA-Z0-9._-]{3,40}$/.test(username) || !/^[a-f0-9]{32,128}$/i.test(salt) ||
      !/^[a-f0-9]{64}$/i.test(passwordHash)) {
    return NextResponse.json({ error: "بيانات تهيئة مدير Windows غير صالحة." }, { status: 400 });
  }

  const db = await getDb();
  const client = await getMongoClient();
  const session = client.startSession();
  let created = false;
  try {
    await session.withTransaction(async () => {
      const links = db.collection("device_links");
      const link = await links.findOne({
        accountId: device.accountId,
        storeId: device.storeId,
        deviceId: device.deviceId,
        status: "active",
        bootstrapTokenHash: hashSecret(bootstrapToken),
        bootstrapTokenExpiresAt: { $gt: new Date() }
      }, { session });
      if (!link) throw new Error("BOOTSTRAP_TOKEN_INVALID");

      const users = db.collection("windows_device_users");
      const existing = await users.countDocuments({
        accountId: device.accountId, storeId: device.storeId, deviceId: device.deviceId
      }, { session });
      if (existing) throw new Error("WINDOWS_USERS_ALREADY_BOOTSTRAPPED");

      await users.createIndex({ accountId: 1, deviceId: 1, username: 1 }, { unique: true });
      await users.insertOne({
        _id: id,
        accountId: device.accountId,
        storeId: device.storeId,
        deviceId: device.deviceId,
        username,
        salt,
        passwordHash,
        roleName: "admin",
        branchId: "*",
        active: true,
        authVersion: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        provisionedBy: String(link.pairingOwnerUserId || "")
      }, { session });
      await links.updateOne({ _id: link._id }, {
        $unset: { bootstrapTokenHash: "", bootstrapTokenExpiresAt: "" },
        $set: { bootstrappedAt: new Date(), lastSeenAt: new Date() }
      }, { session });
      created = true;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "BOOTSTRAP_TOKEN_INVALID") return NextResponse.json({ error: "مفتاح التهيئة منتهي أو غير صالح. أعد ربط الجهاز من حساب مالك المنشأة." }, { status: 403 });
    if (message === "WINDOWS_USERS_ALREADY_BOOTSTRAPPED") return NextResponse.json({ error: "تم تهيئة مستخدمي هذا الجهاز بالفعل. سجّل الدخول بحساب Windows." }, { status: 409 });
    console.error("[device/users/bootstrap] setup failed", error);
    return NextResponse.json({ error: "تعذر تهيئة مدير Windows." }, { status: 503 });
  } finally {
    await session.endSession();
  }

  if (!created) return NextResponse.json({ error: "تعذر تهيئة مدير Windows." }, { status: 503 });
  const token = createWindowsUserSession({
    id,
    username,
    accountId: device.accountId,
    storeId: device.storeId,
    deviceId: device.deviceId,
    authVersion: 1
  });
  return NextResponse.json({ ok: true, token, user: { id, username, role: "admin", branchId: "*" } });
}
