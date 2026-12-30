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

/** Positive customer receipts create a credit balance (negative account balance). */
export function getPackagePrepaidBalance(balance: number): number {
  const currentBalance = Number(balance || 0);
  if (!Number.isFinite(currentBalance)) return 0;
  return Math.max(0, Math.round(-currentBalance * 100) / 100);
}

/** Spendable prepaid credit plus any remaining configured credit line. */
export function getPackageAvailableCredit(balance: number, creditLimit?: number | null): number {
  const currentBalance = Number(balance || 0);
  if (!Number.isFinite(currentBalance)) return 0;
  const prepaidBalance = getPackagePrepaidBalance(currentBalance);
  if (creditLimit === undefined || creditLimit === null) return prepaidBalance;
  const limit = Number(creditLimit);
  if (!Number.isFinite(limit) || limit < 0) return prepaidBalance;
  const remainingCreditLine = Math.max(0, limit - Math.max(0, currentBalance));
  return Math.round((prepaidBalance + remainingCreditLine) * 100) / 100;
}

/** Package charges must fit within the customer's prepaid credit and/or configured credit line. */
export function hasSufficientPackageCredit(balance: number, creditLimit: number | null | undefined, charge: number): boolean {
  const amount = Number(charge);
  return Number.isFinite(amount) && amount >= 0 && amount <= getPackageAvailableCredit(balance, creditLimit) + 0.01;
}
