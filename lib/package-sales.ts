export type PackageDefinition = Record<string, unknown>;

function positiveNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** Returns the number of visits/sessions/lessons included in a package. */
export function getPackageEntitlementCount(definition: PackageDefinition): number {
  for (const key of ["sessions", "visits", "lessons", "classes", "credits", "quantity"]) {
    const value = positiveNumber(definition[key]);
    if (value > 0) return Math.trunc(value);
  }
  return 0;
}

/** Supports the different validity field names used by business domains. */
export function getPackageValidityDays(definition: PackageDefinition): number {
  for (const key of ["validityDays", "validDays", "durationDays"]) {
    const value = positiveNumber(definition[key]);
    if (value > 0) return Math.trunc(value);
  }
  return 0;
}

export function isPackageAvailable(definition: PackageDefinition): boolean {
  return !["موقوفة", "موقوف", "غير متاحة", "ملغاة", "غير نشطة"].includes(String(definition.status || ""));
}
