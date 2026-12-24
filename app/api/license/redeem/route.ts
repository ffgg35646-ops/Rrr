import { licenseJson, licenseOptions } from "@/lib/license-cors";
import { ObjectId } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice, hashSecret } from "@/lib/device-sync-auth";
import { hashOwnerCode } from "@/lib/owner-admin";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";
import { accountLicenseDeviceId, type LicenseDeviceRecord, type LicensePlatform, licenseDeviceKey } from "@/lib/license-device";

export const runtime = "nodejs";

export function OPTIONS(request: Request) { return licenseOptions(request); }

export async function POST(request: Request) {
  try {
    const body = await request.json() as { code?: string; deviceId?: string; deviceSecret?: string; platform?: string; username?: string };
    const code = String(body.code || "").replace(/\s/g, "").toUpperCase();
    let deviceId = String(body.deviceId || "");
    const deviceSecret = String(body.deviceSecret || "");
    const platform = body.platform === "web" || body.platform === "windows" ? body.platform as LicensePlatform : null;
    if (!/^[A-F0-9]{40}$/.test(code) || !platform || !/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || (platform === "windows" && (deviceSecret.length < 32 || deviceSecret.length > 180))) {
      return licenseJson(request, { error: "أدخل كود التفعيل وبيانات الجهاز بشكل صحيح." }, { status: 400 });
    }

    const retryAfter = await rateLimitExceeded([
      { scope: "license-redeem-ip", identity: requestIp(request), limit: 30, windowMs: 15 * 60 * 1000 },
      { scope: "license-redeem-device", identity: platform + ":" + deviceId, limit: 10, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return licenseJson(request, 
      { error: "محاولات تفعيل كثيرة لهذا الجهاز أو الاتصال. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );

    const sessionUser = verifySession(bearerToken(request));
    const linkedDevice = sessionUser ? null : await getActiveDevice(request);
    if (platform === "web" && !sessionUser?.storeId) {
      return licenseJson(request, { error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
    }
    if (platform === "windows" && linkedDevice && linkedDevice.deviceId !== deviceId) {
      return licenseJson(request, { error: "هوية برنامج Windows لا تطابق الجهاز المسجل." }, { status: 403 });
    }

    const db = await getDb();
    let accountId = "";
    let storeId = "";
    let username = "";
    if (platform === "web") {
      if (!sessionUser || !ObjectId.isValid(sessionUser.sub)) return licenseJson(request, { error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
      const actor = await db.collection("users").findOne({ _id: new ObjectId(sessionUser.sub), accountId: sessionUser.accountId });
      if (!actor || actor.active === false) return licenseJson(request, { error: "الحساب غير نشط ولا يمكنه تفعيل الأجهزة." }, { status: 403 });
      if (!sessionUser.legacyOwner && !["owner", "admin"].includes(String(actor.role || ""))) {
        return licenseJson(request, { error: "تفعيل الترخيص من الويب متاح لمالك المنشأة أو المدير فقط." }, { status: 403 });
      }
      accountId = String(sessionUser.accountId || "");
      storeId = String(sessionUser.storeId || "");
      username = String(sessionUser.username || actor.username || "").trim().slice(0, 80);
      deviceId = accountLicenseDeviceId(accountId, storeId);
    } else {
      accountId = String(linkedDevice?.accountId || "");
      storeId = String(linkedDevice?.storeId || "");
      username = String(body.username || linkedDevice?.username || "Windows User").trim().slice(0, 80);
    }
    if (!username || (platform === "web" && (!accountId || !storeId))) {
      return licenseJson(request, { error: "تعذر تحديد حساب المنشأة لهذا الطرف." }, { status: 403 });
    }

    const devices = db.collection<LicenseDeviceRecord>("license_devices");
    const key = licenseDeviceKey(platform, deviceId);
    const currentDevice = await devices.findOne({ _id: key });
    if (!currentDevice) return licenseJson(request, { error: "لم يتم تسجيل هذا الجهاز بعد. أعد فتح البرنامج أو سجل الدخول للويب أولًا." }, { status: 409 });
    if (platform === "windows" && currentDevice.deviceSecretHash !== hashSecret(deviceSecret)) {
      return licenseJson(request, { error: "سر هوية جهاز Windows غير مطابق." }, { status: 403 });
    }

    if (currentDevice.blockedAt) return licenseJson(request, { error: "هذا الجهاز محظور ولا يمكن تفعيله." }, { status: 403 });
    if (currentDevice.activatedAt) return licenseJson(request, { error: "هذا الجهاز مفعل بالفعل." }, { status: 409 });

    const client = await getMongoClient();
    const mongoSession = client.startSession();
    const now = new Date();
    let outcome = "";
    let linked = false;
    try {
      await mongoSession.withTransaction(async () => {
        const codes = db.collection("activation_codes");
        const codeRecord = await codes.findOne({
          codeHash: hashOwnerCode(code),
          status: "active",
          [`uses.${platform}`]: { $exists: false }
        }, { session: mongoSession });
        if (!codeRecord) {
          outcome = "الكود غير صالح أو تم استخدامه بالفعل على هذا الطرف.";
          throw new Error(outcome);
        }

        const otherPlatform: LicensePlatform = platform === "web" ? "windows" : "web";
        const otherUse = codeRecord.uses?.[otherPlatform];
        if (platform === "windows") {
          accountId = String(otherUse?.accountId || codeRecord.linkedAccountId || accountId || "");
          storeId = String(otherUse?.storeId || codeRecord.linkedStoreId || storeId || "");
        }
        if (otherUse && otherUse.accountId && otherUse.storeId &&
            (String(otherUse.accountId) !== accountId || String(otherUse.storeId) !== storeId)) {
          outcome = "هذا الكود تم تفعيله للطرف الآخر على منشأة مختلفة، ولا يمكن ربط منشأتين مختلفتين.";
          throw new Error(outcome);
        }

        const claimed = await codes.updateOne({
          _id: codeRecord._id,
          status: "active",
          [`uses.${platform}`]: { $exists: false }
        }, {
          $set: {
            [`uses.${platform}`]: { deviceId, username, ...(accountId && storeId ? { accountId, storeId } : {}), usedAt: now }
          }
        }, { session: mongoSession });
        if (claimed.modifiedCount !== 1) {
          outcome = "تم استخدام كود التفعيل لهذا الطرف بالفعل.";
          throw new Error(outcome);
        }

        const licenseId = String(codeRecord._id);
        const activated = await devices.updateOne(
          { _id: key, blockedAt: { $exists: false }, activatedAt: { $exists: false } },
          { $set: {
            activatedAt: now, activationCodeId: licenseId, status: "active",
            username, ...(accountId && storeId ? { accountId, storeId } : {}),
            linkStatus: otherUse ? "linked" : "waiting_for_other_side",
            ...(otherUse ? { linkedAt: now } : {})
          } },
          { session: mongoSession }
        );
        if (activated.modifiedCount !== 1) {
          outcome = "تعذر تفعيل الجهاز. لم يتم اعتماد استخدام الكود.";
          throw new Error(outcome);
        }

        if (otherUse) {
          const otherDeviceKey = licenseDeviceKey(otherPlatform, String(otherUse.deviceId || ""));
          const otherDevice = await devices.findOne({ _id: otherDeviceKey, activationCodeId: licenseId, activatedAt: { $exists: true } }, { session: mongoSession });
          if (!otherDevice) {
            outcome = "تم تسجيل استخدام الطرف الآخر لكن تعذر العثور على جهازه المرتبط. لم يكتمل الربط."; 
            throw new Error(outcome);
          }
          linked = true;
          await codes.updateOne(
            { _id: codeRecord._id },
            { $set: { status: "consumed", linkedAt: now, licenseId, linkedAccountId: accountId, linkedStoreId: storeId } },
            { session: mongoSession }
          );
          await devices.updateOne(
            { _id: licenseDeviceKey(otherPlatform, String(otherUse.deviceId)), activationCodeId: licenseId },
            { $set: { linkStatus: "linked", linkedAt: now, accountId, storeId, status: "active" } },
            { session: mongoSession }
          );
          if (otherPlatform === "web") {
            // Keep the account-scoped web license row in sync with the legacy
            // browser row referenced by older activation codes.
            await devices.updateMany(
              { platform: "web", accountId, storeId, activationCodeId: licenseId },
              { $set: { linkStatus: "linked", linkedAt: now, accountId, storeId, status: "active" } },
              { session: mongoSession }
            );
          }
          if (!otherUse.accountId || !otherUse.storeId) {
            await codes.updateOne(
              { _id: codeRecord._id },
              { $set: {
                ["uses." + otherPlatform + ".accountId"]: accountId,
                ["uses." + otherPlatform + ".storeId"]: storeId
              } },
              { session: mongoSession }
            );
          }
        }
      });
    } catch (error) {
      if (outcome) return licenseJson(request, { error: outcome }, { status: 409 });
      throw error;
    } finally {
      await mongoSession.endSession();
    }

    return licenseJson(request, {
      ok: true,
      status: "active",
      linked,
      linkStatus: linked ? "linked" : "waiting_for_other_side",
      message: linked
        ? "تم تفعيل الطرفين وربط برنامج Windows بالموقع بنجاح. الكود استُهلك نهائيًا."
        : "تم تفعيل هذا الطرف. أدخل نفس كود التفعيل في الطرف الآخر لإكمال ربط Windows بالموقع."
    });
  } catch (error) {
    console.error("[license/redeem] request failed", error);
    return licenseJson(request, { error: "تعذر تفعيل الجهاز الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
