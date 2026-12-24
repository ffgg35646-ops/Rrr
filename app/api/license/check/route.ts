import { licenseJson, licenseOptions } from "@/lib/license-cors";
import type { Document } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice, hashSecret } from "@/lib/device-sync-auth";
import { accountLicenseDeviceId, type LicenseDeviceRecord, type LicensePlatform, licenseDeviceKey } from "@/lib/license-device";

export const runtime = "nodejs";
const DEFAULT_TRIAL_DURATION = { value: 7, unit: "days" as const };
type OwnerSettings = Document & { _id: string; trialDuration?: { value?: number; unit?: "hours" | "days" } };

function durationMs(value: number, unit: "hours" | "days") {
  return value * (unit === "hours" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
}

export function OPTIONS(request: Request) { return licenseOptions(request); }

export async function POST(request: Request) {
  try {
    const body = await request.json() as { deviceId?: string; deviceSecret?: string; platform?: string; username?: string; trialStartedAt?: string };
    let deviceId = String(body.deviceId || "");
    const platform = body.platform === "web" || body.platform === "windows" ? body.platform as LicensePlatform : null;
    if (!platform || !/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId)) {
      return licenseJson(request, { error: "هوية الجهاز غير صالحة." }, { status: 400 });
    }

    const deviceSecret = String(body.deviceSecret || "");
    if (platform === "windows" && (deviceSecret.length < 32 || deviceSecret.length > 180)) {
      return licenseJson(request, { error: "بيانات هوية برنامج Windows غير مكتملة." }, { status: 400 });
    }

    const token = bearerToken(request);
    const session = verifySession(token);
    const linkedDevice = session ? null : await getActiveDevice(request);

    if (platform === "web" && !session?.storeId) {
      return licenseJson(request, { error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
    }

    if (platform === "windows" && linkedDevice && linkedDevice.deviceId !== deviceId) {
      return licenseJson(request, { error: "هوية برنامج Windows لا تطابق الجهاز المرتبط." }, { status: 403 });
    }
    if (platform === "windows" && session?.storeId) {
      return licenseJson(request, { error: "استخدم هوية جهاز Windows وليس جلسة الموقع." }, { status: 403 });
    }

    if (platform === "web" && session?.accountId && session?.storeId) {
      deviceId = accountLicenseDeviceId(session.accountId, session.storeId);
    }
    const username = String(platform === "web" ? session?.username : body.username || linkedDevice?.accountId || "Windows User").trim().slice(0, 80);
    if (!username) return licenseJson(request, { error: "اسم المستخدم مطلوب لتسجيل الجهاز." }, { status: 400 });

    const db = await getDb();
    if (platform === "web") {
      if (!session || !ObjectId.isValid(session.sub)) return licenseJson(request, { error: "سجل الدخول إلى حساب الموقع أولًا." }, { status: 401 });
      const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId });
      if (!actor || actor.active === false) return licenseJson(request, { error: "الحساب غير نشط ولا يملك صلاحية الوصول." }, { status: 403 });
    }
    const ownerSettings = await db.collection<OwnerSettings>("owner_admin_settings").findOne({ _id: "owner-global" });
    const configured = ownerSettings?.trialDuration;
    const trialValue = Number.isInteger(configured?.value) && Number(configured?.value) >= 1 ? Number(configured?.value) : DEFAULT_TRIAL_DURATION.value;
    const trialUnit = configured?.unit === "hours" ? "hours" : "days";
    const trialMs = durationMs(trialValue, trialUnit);
    const devices = db.collection<LicenseDeviceRecord>("license_devices");
    const now = new Date();
    const requestedStart = body.trialStartedAt ? new Date(body.trialStartedAt) : now;
    const initialTrialStart = Number.isFinite(requestedStart.getTime()) && requestedStart.getTime() <= now.getTime()
      ? requestedStart
      : now;
    const key = licenseDeviceKey(platform, deviceId);
    const scopedExisting = await devices.findOne({ _id: key });
    const legacyBase: { platform: LicensePlatform; accountId: string; storeId: string } | null = platform === "web" && session?.accountId && session?.storeId
      ? { platform: "web", accountId: String(session.accountId), storeId: String(session.storeId) }
      : null;
    const legacyExisting = legacyBase
      ? await devices.findOne({ ...legacyBase, blockedAt: { $exists: true } }) ||
        await devices.findOne({ ...legacyBase, activatedAt: { $exists: true } }, { sort: { activatedAt: 1 } }) ||
        await devices.findOne(legacyBase, { sort: { trialStartedAt: 1, firstSeenAt: 1 } })
      : null;
    let existing = scopedExisting || legacyExisting;
    if (scopedExisting && legacyExisting &&
        (!scopedExisting.activatedAt || legacyExisting.blockedAt) &&
        (legacyExisting.activatedAt || legacyExisting.blockedAt ||
          (legacyExisting.trialStartedAt && (!scopedExisting.trialStartedAt ||
            legacyExisting.trialStartedAt.getTime() < scopedExisting.trialStartedAt.getTime())))) {
      const carry = {
        ...(legacyExisting.activatedAt ? { activatedAt: legacyExisting.activatedAt } : {}),
        ...(legacyExisting.activationCodeId ? { activationCodeId: legacyExisting.activationCodeId } : {}),
        ...(legacyExisting.linkStatus ? { linkStatus: legacyExisting.linkStatus } : {}),
        ...(legacyExisting.linkedAt ? { linkedAt: legacyExisting.linkedAt } : {}),
        ...(legacyExisting.blockedAt ? { blockedAt: legacyExisting.blockedAt } : {}),
        ...(legacyExisting.blockedReason ? { blockedReason: legacyExisting.blockedReason } : {}),
        ...(legacyExisting.trialStartedAt ? { trialStartedAt: legacyExisting.trialStartedAt } : {}),
        ...(legacyExisting.trialEndsAt ? { trialEndsAt: legacyExisting.trialEndsAt } : {}),
        ...(legacyExisting.firstSeenAt ? { firstSeenAt: legacyExisting.firstSeenAt } : {}),
        ...(legacyExisting.status ? { status: legacyExisting.status } : {})
      };
      await devices.updateOne({ _id: key }, { $set: carry });
      existing = { ...scopedExisting, ...carry };
    }
    const deviceSecretHash = platform === "windows" ? hashSecret(deviceSecret) : undefined;
    if (existing?.deviceSecretHash && deviceSecretHash && existing.deviceSecretHash !== deviceSecretHash) {
      return licenseJson(request, { error: "سر هوية هذا الجهاز غير مطابق للتسجيل السابق." }, { status: 403 });
    }
    await devices.updateOne(
      { _id: key },
      {
        $set: {
          deviceId,
          platform,
          username,
          lastSeenAt: now,
          userAgent: String(request.headers.get("user-agent") || "").slice(0, 500),
          ...(deviceSecretHash ? { deviceSecretHash } : {}),
          ...(session ? { accountId: String(session.accountId || ""), storeId: String(session.storeId || "") } : {}),
          ...(linkedDevice ? { accountId: linkedDevice.accountId, storeId: linkedDevice.storeId } : {})
        },
        $setOnInsert: {
          firstSeenAt: existing?.firstSeenAt || initialTrialStart,
          trialStartedAt: existing?.trialStartedAt || initialTrialStart,
          trialEndsAt: existing?.trialEndsAt || new Date(initialTrialStart.getTime() + trialMs),
          ...(existing?.activatedAt ? { activatedAt: existing.activatedAt } : {}),
          ...(existing?.activationCodeId ? { activationCodeId: existing.activationCodeId } : {}),
          ...(existing?.linkStatus ? { linkStatus: existing.linkStatus } : {}),
          ...(existing?.linkedAt ? { linkedAt: existing.linkedAt } : {}),
          ...(existing?.blockedAt ? { blockedAt: existing.blockedAt } : {}),
          ...(existing?.blockedReason ? { blockedReason: existing.blockedReason } : {}),
          status: existing?.status || "trial"
        }
      },
      { upsert: true }
    );

    let record = await devices.findOne({ _id: key });
    if (!record) return licenseJson(request, { error: "تعذر تسجيل الجهاز." }, { status: 503 });
    if (!record.activatedAt) {
      const trialStart = record.trialStartedAt || record.firstSeenAt || now;
      const configuredEnd = new Date(trialStart.getTime() + trialMs);
      if (!record.trialEndsAt || record.trialEndsAt.getTime() !== configuredEnd.getTime()) {
        await devices.updateOne({ _id: key }, { $set: { trialStartedAt: trialStart, trialEndsAt: configuredEnd } });
        record = { ...record, trialStartedAt: trialStart, trialEndsAt: configuredEnd };
      }
    }
    if (record.blockedAt) {
      return licenseJson(request, {
        status: "blocked",
        blockedAt: record.blockedAt,
        message: "هذا الجهاز محظور من مالك النظام. تواصل مع الدعم عبر واتساب."
      }, { status: 403 });
    }

    let status: "trial" | "active" | "activation_required" = "trial";
    if (record.activatedAt) status = "active";
    else if (record.trialEndsAt.getTime() <= now.getTime()) status = "activation_required";
    await devices.updateOne({ _id: key, blockedAt: { $exists: false } }, { $set: { status } });

    let deviceToken: string | undefined;
    if (platform === "windows" && status === "active" && record.linkStatus === "linked" &&
        record.accountId && record.storeId && record.deviceSecretHash === hashSecret(deviceSecret)) {
      // The device secret is already unique to this Windows installation.
      // Use it as the stable sync bearer so a later check cannot invalidate an
      // active session by rotating a token that another request just received.
      deviceToken = deviceSecret;
      await devices.updateOne(
        { _id: key, deviceSecretHash: hashSecret(deviceSecret), linkStatus: "linked", blockedAt: { $exists: false } },
        { $set: { syncTokenHash: hashSecret(deviceToken), accountId: record.accountId, storeId: record.storeId } }
      );
    }

    return licenseJson(request, {
      status,
      platform,
      ...(deviceToken ? { deviceToken } : {}),
      username,
      firstSeenAt: record.firstSeenAt,
      trialEndsAt: record.trialEndsAt,
      activatedAt: record.activatedAt || null,
      linkStatus: record.linkStatus || (record.activatedAt ? "legacy_unpaired" : null),
      linkedAt: record.linkedAt || null,
      remainingMs: status === "trial" ? Math.max(0, record.trialEndsAt.getTime() - now.getTime()) : null,
      checkedAt: now.toISOString()
    });
  } catch (error) {
    console.error("[license/check] request failed", error);
    return licenseJson(request, { error: "تعذر التحقق من ترخيص الجهاز حاليًا، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
