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

/** Returns the amount a customer can still buy on account; null means no credit limit is configured. */
export function getPackageAvailableCredit(balance: number, creditLimit?: number | null): number | null {
  if (creditLimit === undefined || creditLimit === null) return null;
  const currentBalance = Number(balance || 0);
  const limit = Number(creditLimit);
  if (!Number.isFinite(currentBalance) || !Number.isFinite(limit) || limit < 0) return 0;
  return Math.max(0, Math.round((limit - currentBalance) * 100) / 100);
}

/** Uses the same debit-balance plus outstanding-charge rule enforced by invoice.create. */
export function hasSufficientPackageCredit(balance: number, creditLimit: number | null | undefined, charge: number): boolean {
  if (creditLimit === undefined || creditLimit === null) return true;
  const currentBalance = Number(balance || 0);
  const limit = Number(creditLimit);
  const amount = Number(charge);
  return Number.isFinite(currentBalance) && Number.isFinite(limit) && Number.isFinite(amount) &&
    limit >= 0 && amount >= 0 && currentBalance + amount <= limit + 0.01;
}
