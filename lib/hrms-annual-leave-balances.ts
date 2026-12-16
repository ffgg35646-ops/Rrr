export type AnnualLeaveEmployee = {
  id: string;
  annualLeaveDays?: number;
  [key: string]: unknown;
};

export type AnnualLeaveRequest = {
  employeeId?: string;
  status?: string;
  from?: string;
  days?: number | string | string[];
  deductAnnualBalance?: string;
};

export type AnnualLeaveBalance = {
  year: number;
  entitlement: number | null;
  approvedDays: number;
  pendingDays: number;
  remainingDays: number | null;
};

function validYear(year: number): boolean {
  return Number.isInteger(year) && year >= 1900 && year <= 9999;
}

/**
 * Returns the annual leave allowance and the requests charged to it for one
 * calendar year. Pending requests are reported separately and never reduce
 * the remaining balance. Requests explicitly marked as non-deductible do not
 * consume annual entitlement.
 */
export function calculateAnnualLeaveBalance(
  employee: AnnualLeaveEmployee,
  requests: AnnualLeaveRequest[],
  year: number
): AnnualLeaveBalance {
  if (!validYear(year)) throw new Error("سنة حساب رصيد الإجازات غير صحيحة.");

  const rawEntitlement = employee.annualLeaveDays;
  const entitlement = rawEntitlement === undefined || rawEntitlement === null || rawEntitlement === ""
    ? null
    : Number(rawEntitlement);
  if (entitlement !== null && (!Number.isFinite(entitlement) || entitlement < 0 || entitlement > 365)) {
    throw new Error("استحقاق الإجازة السنوي المسجل للموظف غير صحيح.");
  }

  const yearText = String(year);
  const charged = requests.filter((request) =>
    request.employeeId === employee.id &&
    String(request.from || "").slice(0, 4) === yearText &&
    String(request.deductAnnualBalance || "نعم") !== "لا"
  );

  const sumDays = (status: string) => charged
    .filter((request) => request.status === status)
    .reduce((total, request) => {
      const days = Number(request.days || 0);
      return total + (Number.isFinite(days) && days > 0 ? days : 0);
    }, 0);

  const approvedDays = sumDays("معتمد");
  const pendingDays = sumDays("معلق");
  return {
    year,
    entitlement,
    approvedDays,
    pendingDays,
    remainingDays: entitlement === null ? null : Math.round((entitlement - approvedDays) * 100) / 100
  };
}
