import test from "node:test";
import assert from "node:assert/strict";
import { calculateAnnualLeaveBalance } from "../lib/hrms-annual-leave-balances.ts";

test("annual leave report subtracts only approved annual leave in the selected year", () => {
  const employee = { id: "employee-1", annualLeaveDays: 15 };
  const requests = [
    { employeeId: "employee-1", status: "معتمد", from: "2026-01-05", days: 4, deductAnnualBalance: "نعم" },
    { employeeId: "employee-1", status: "معلق", from: "2026-02-01", days: 3, deductAnnualBalance: "نعم" },
    { employeeId: "employee-1", status: "معتمد", from: "2026-03-01", days: 2, deductAnnualBalance: "لا" },
    { employeeId: "employee-1", status: "معتمد", from: "2025-12-20", days: 5, deductAnnualBalance: "نعم" },
    { employeeId: "employee-2", status: "معتمد", from: "2026-03-01", days: 7, deductAnnualBalance: "نعم" }
  ];

  assert.deepEqual(calculateAnnualLeaveBalance(employee, requests, 2026), {
    year: 2026,
    entitlement: 15,
    approvedDays: 4,
    pendingDays: 3,
    remainingDays: 11
  });
});

test("employees without an actual saved entitlement stay explicitly undefined", () => {
  const employee = { id: "employee-2" };
  const result = calculateAnnualLeaveBalance(employee, [
    { employeeId: "employee-2", status: "معتمد", from: "2026-04-01", days: 2, deductAnnualBalance: "نعم" },
    { employeeId: "employee-2", status: "معلق", from: "2026-05-01", days: 1, deductAnnualBalance: "نعم" }
  ], 2026);

  assert.deepEqual(result, {
    year: 2026,
    entitlement: null,
    approvedDays: 2,
    pendingDays: 1,
    remainingDays: null
  });
});

test("the report preserves a negative balance when historical approved leave exceeds the saved entitlement", () => {
  const result = calculateAnnualLeaveBalance({ id: "employee-3", annualLeaveDays: 10 }, [
    { employeeId: "employee-3", status: "معتمد", from: "2026-01-01", days: 12, deductAnnualBalance: "نعم" }
  ], 2026);
  assert.equal(result.remainingDays, -2);
});

test("invalid entitlement and year values are rejected rather than silently converted to zero", () => {
  assert.throws(() => calculateAnnualLeaveBalance({ id: "employee-4", annualLeaveDays: -1 }, [], 2026), /استحقاق الإجازة السنوي/);
  assert.throws(() => calculateAnnualLeaveBalance({ id: "employee-4", annualLeaveDays: "غير معروف" }, [], 2026), /استحقاق الإجازة السنوي/);
  assert.throws(() => calculateAnnualLeaveBalance({ id: "employee-4", annualLeaveDays: 10 }, [], 0), /سنة حساب رصيد الإجازات/);
});
