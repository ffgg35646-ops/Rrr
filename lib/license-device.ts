import { createHash } from "node:crypto";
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
  linkStatus?: "waiting_for_other_side" | "linked";
  linkedAt?: Date;
  blockedAt?: Date;
  blockedReason?: string;
  userAgent?: string;
  deviceSecretHash?: string;
  status?: string;
};

export function accountLicenseDeviceId(accountId: string, storeId: string) {
  return "acct_" + createHash("sha256").update(accountId + ":" + storeId).digest("hex").slice(0, 48);
}

export function licenseDeviceKey(platform: LicensePlatform, deviceId: string) {
  return platform + ":" + deviceId;
}

export async function getLicenseAccessError(db: Db, platform: LicensePlatform, deviceId: string, expectedTenant?: { accountId?: string; storeId?: string }) {
  if (!deviceId) return null;
  const scopedDeviceId = platform === "web" && expectedTenant?.accountId && expectedTenant?.storeId
    ? accountLicenseDeviceId(expectedTenant.accountId, expectedTenant.storeId)
    : deviceId;
  const devices = db.collection<LicenseDeviceRecord>("license_devices");
  // Older web releases registered one license row per browser. Keep those
  // records valid after switching the web identity to account + store scope.
  const record = await devices.findOne({ _id: licenseDeviceKey(platform, scopedDeviceId) }) ||
    (platform === "web" && expectedTenant?.accountId && expectedTenant?.storeId
      ? await devices.findOne(
          { platform: "web", accountId: expectedTenant.accountId, storeId: expectedTenant.storeId },
          { sort: { activatedAt: -1, lastSeenAt: -1 } }
        )
      : null);
  if (!record) return "هذا الجهاز غير مسجل في نظام التراخيص. افتح التطبيق واتصل بالإنترنت لإكمال تسجيله.";
  if (record.blockedAt) return "هذا الجهاز محظور من لوحة الإدارة. تواصل مع الدعم عبر واتساب.";
  if (expectedTenant && ((expectedTenant.accountId && record.accountId !== expectedTenant.accountId) || (expectedTenant.storeId && record.storeId !== expectedTenant.storeId))) {
    return "هوية المنشأة لا تطابق الترخيص المرتبط بهذا الجهاز.";
  }
  if (record.activatedAt) {
    if (record.activationCodeId && record.linkStatus !== "linked") {
      return "تم تفعيل هذا الطرف، لكن المزامنة تنتظر إدخال نفس كود التفعيل في الطرف الآخر لإكمال الربط.";
    }
    return null;
  }
  if (record.trialEndsAt && record.trialEndsAt.getTime() <= Date.now()) {
    return "انتهت الفترة التجريبية. أدخل كود التفعيل للمتابعة.";
  }
  return null;
}
