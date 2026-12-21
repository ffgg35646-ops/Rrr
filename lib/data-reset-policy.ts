export const RESET_PRESERVED_LOCAL_KEYS = [
  "deviceId",
  "deviceSecret",
  "deviceToken",
  "licenseState",
  "platformCatalog",
  "localDeviceAdminId",
] as const;

export const RESET_EVENT_DEVICE_ID = "system:reset";

export function isResetPrivilegedRole(role: unknown, legacyOwner = false) {
  return legacyOwner || ["owner", "admin"].includes(String(role || "").trim().toLowerCase());
}

export function nextDataResetVersion(value: unknown) {
  const version = Number(value);
  return (Number.isSafeInteger(version) && version > 0 ? version : 1) + 1;
}

export function clearBusinessIdentity<T extends object>(user: T): T {
  const next = { ...user } as T & Record<string, unknown>;
  delete next.businessDomainKey;
  delete next.businessDomainName;
  delete next.businessStoreName;
  delete next.businessSpecialization;
  return next;
}

export function hasBusinessDomainChanged(
  currentKey: unknown,
  currentName: unknown,
  nextKey: unknown,
  nextName: unknown
): boolean {
  const current = String(currentKey || "").trim();
  const next = String(nextKey || "").trim();
  if (!current || !next) return false;
  if (current !== next) return true;
  return next === "custom" &&
    String(currentName || "").trim().toLocaleLowerCase() !==
    String(nextName || "").trim().toLocaleLowerCase();
}
