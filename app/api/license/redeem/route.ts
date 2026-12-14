import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice, hashSecret } from "@/lib/device-sync-auth";
import { hashOwnerCode } from "@/lib/owner-admin";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";
import { type LicenseDeviceRecord, type LicensePlatform, licenseDeviceKey } from "@/lib/license-device";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { code?: string; deviceId?: string; deviceSecret?: string; platform?: string; username?: string };
    const code = String(body.code || "").replace(/\s/g, "").toUpperCase();
    const deviceId = String(body.deviceId || "");
    const deviceSecret = String(body.deviceSecret || "");
    const platform = body.platform === "web" || body.platform === "windows" ? body.platform as LicensePlatform : null;
    if (!/^[A-F0-9]{40}$/.test(code) || !platform || !/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || (platform === "windows" && (deviceSecret.length < 32 || deviceSecret.length > 180))) {
      return NextResponse.json({ error: "أدخل كود التفعيل وبيانات الجهاز بشكل صحيح." }, { status: 400 });
    }

    const retryAfter = await rateLimitExceeded([
      { scope: "license-redeem-ip", identity: requestIp(request), limit: 30, windowMs: 15 * 60 * 1000 },
      { scope: "license-redeem-device", identity: platform + ":" + deviceId, limit: 10, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "محاولات تفعيل كثيرة لهذا الجهاز أو الاتصال. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );

    const sessionToken = bearerToken(request);
    const sessionUser = verifySession(sessionToken);
    const linkedDevice = sessionUser ? null : await getActiveDevice(request);
    if (platform === "web" && !sessionUser?.storeId) {
      return NextResponse.json({ error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
    }
    if (platform === "windows" && linkedDevice && linkedDevice.deviceId !== deviceId) {
      return NextResponse.json({ error: "هوية الجهاز غير مطابقة." }, { status: 403 });
    }

    const username = String(platform === "web" ? sessionUser?.username : body.username || "Windows User").trim().slice(0, 80);
    const db = await getDb();
    if (platform === "web") {
      if (!sessionUser || !ObjectId.isValid(sessionUser.sub)) return NextResponse.json({ error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
      const actor = await db.collection("users").findOne({ _id: new ObjectId(sessionUser.sub), accountId: sessionUser.accountId });
      if (!actor || actor.active === false) return NextResponse.json({ error: "الحساب غير نشط ولا يمكنه تفعيل الأجهزة." }, { status: 403 });
      if (!sessionUser.legacyOwner && !["owner", "admin"].includes(String(actor.role || ""))) {
        return NextResponse.json({ error: "تفعيل الترخيص من الويب متاح لمالك المنشأة أو المدير فقط." }, { status: 403 });
      }
    }
    const devices = db.collection<LicenseDeviceRecord>("license_devices");
    const key = licenseDeviceKey(platform, deviceId);
    const currentDevice = await devices.findOne({ _id: key });
    if (!currentDevice) {
      return NextResponse.json({ error: "لم يتم تسجيل هذا الجهاز بعد. أعد فتح البرنامج أو سجل الدخول للويب أولًا." }, { status: 409 });
    }
    if (platform === "windows" && currentDevice.deviceSecretHash !== hashSecret(deviceSecret)) {
      return NextResponse.json({ error: "سر هوية جهاز Windows غير مطابق." }, { status: 403 });
    }
    if (platform === "web" && sessionUser?.deviceId && sessionUser.deviceId !== deviceId) {
      return NextResponse.json({ error: "هوية متصفح الويب غير مطابقة لجلسة الدخول." }, { status: 403 });
    }
    if (currentDevice.blockedAt) return NextResponse.json({ error: "هذا الجهاز محظور ولا يمكن تفعيله." }, { status: 403 });
    if (currentDevice.activatedAt) return NextResponse.json({ error: "هذا الجهاز مفعل بالفعل." }, { status: 409 });

    const client = await getMongoClient();
    const mongoSession = client.startSession();
    const now = new Date();
    let outcome = "";
    try {
      await mongoSession.withTransaction(async () => {
        const codes = db.collection("activation_codes");
        const codeRecord = await codes.findOne({
          codeHash: hashOwnerCode(code),
          status: "active",
          [`uses.${platform}`]: { $exists: false }
        }, { session: mongoSession });
        if (!codeRecord) {
          outcome = "الكود غير صالح أو سبق استخدامه على هذا النوع من الأجهزة.";
          throw new Error(outcome);
        }

        const claimed = await codes.updateOne({
          _id: codeRecord._id,
          status: "active",
          [`uses.${platform}`]: { $exists: false }
        }, {
          $set: {
            [`uses.${platform}`]: {
              deviceId,
              username,
              usedAt: now
            }
          }
        }, { session: mongoSession });
        if (claimed.modifiedCount !== 1) {
          outcome = "تم استخدام هذا الجزء من الكود بالفعل.";
          throw new Error(outcome);
        }

        const activated = await devices.updateOne(
          { _id: key, blockedAt: { $exists: false }, activatedAt: { $exists: false } },
          { $set: { activatedAt: now, activationCodeId: String(codeRecord._id), status: "active", username, lastSeenAt: now } },
          { session: mongoSession }
        );
        if (activated.modifiedCount !== 1) {
          outcome = "تعذر تفعيل الجهاز. لم يتم اعتماد استخدام الكود.";
          throw new Error(outcome);
        }
      });
    } catch (error) {
      if (outcome) return NextResponse.json({ error: outcome }, { status: 409 });
      throw error;
    } finally {
      await mongoSession.endSession();
    }

    return NextResponse.json({
      ok: true,
      status: "active",
      message: "تم تفعيل هذا الجهاز بنجاح. هذا الكود لا يمكن استخدامه مرة أخرى على نفس نوع الجهاز."
    });
  } catch {
    return NextResponse.json({ error: "تعذر تفعيل الجهاز الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
