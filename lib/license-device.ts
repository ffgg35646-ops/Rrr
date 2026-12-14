import type { Db, Document } from "mongodb";

export type LicensePlatform = "web" | "windows";
export type LicenseDeviceRecord = Document & {
  _id: string;
  deviceId: string;
  platform: LicensePlatform;
  username?: string;
  accountId?: string;
  storeId?: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  trialStartedAt: Date;
  trialEndsAt: Date;
  activatedAt?: Date;
  activationCodeId?: string;
  blockedAt?: Date;
  blockedReason?: string;
  userAgent?: string;
  deviceSecretHash?: string;
  status?: string;
};

export function licenseDeviceKey(platform: LicensePlatform, deviceId: string) {
  return platform + ":" + deviceId;
}

export async function getLicenseAccessError(db: Db, platform: LicensePlatform, deviceId: string) {
  if (!deviceId) return null;
  const record = await db.collection<LicenseDeviceRecord>("license_devices")
    .findOne({ _id: licenseDeviceKey(platform, deviceId) });
  // Existing installs register themselves at the next successful login/check.
  if (!record) return null;
  if (record.blockedAt) return "هذا الجهاز محظور من لوحة الإدارة. تواصل مع الدعم عبر واتساب.";
  if (record.activatedAt) return null;
  if (record.trialEndsAt && record.trialEndsAt.getTime() <= Date.now()) {
    return "انتهت فترة التجربة المجانية (7 أيام). أدخل كود التفعيل للمتابعة.";
  }
  return null;
}
