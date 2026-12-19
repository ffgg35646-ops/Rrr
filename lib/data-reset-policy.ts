export const RESET_PRESERVED_LOCAL_KEYS = [
  "deviceId",
  "deviceSecret",
  "deviceToken",
  "licenseState",
  "platformCatalog",
  "localDeviceAdminId",
  "ownerWhatsapp",
  "ownerFacebook"
] as const;

export const RESET_EVENT_DEVICE_ID = "system:reset";

export function isResetPrivilegedRole(role: unknown, legacyOwner = false) {
  return legacyOwner || ["owner", "admin"].includes(String(role || "").trim().toLowerCase());
}

export function nextDataResetVersion(value: unknown) {
  const version = Number(value);
  return (Number.isSafeInteger(version) && version > 0 ? version : 1) + 1;
}

export function clearBusinessIdentity<T extends Record<string, unknown>>(user: T): T {
  const next = { ...user };
  delete next.businessDomainKey;
  delete next.businessDomainName;
  delete next.businessStoreName;
  delete next.businessSpecialization;
  return next;
}
