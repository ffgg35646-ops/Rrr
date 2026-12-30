import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { calculateHRMSShiftMonthlyDays, countHRMSShiftDaysInMonth, normalizeHRMSShiftDays } from "../lib/hrms-shifts.ts";

const op = (id, type, payload) => ({ id, type, payload, createdAt: "2026-12-26T12:00:00.000Z" });

test("weekday normalization keeps all seven days in Saturday-to-Friday order and supports legacy values", () => {
  assert.deepEqual(
    normalizeHRMSShiftDays(["الجمعة", "الاحد", "الاتنين", "السبت", "الأحد"]),
    ["السبت", "الأحد", "الإثنين", "الجمعة"]
  );
  assert.deepEqual(
    normalizeHRMSShiftDays("الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس"),
    ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"]
  );
  assert.deepEqual(normalizeHRMSShiftDays('["السبت","الجمعة"]'), ["السبت", "الجمعة"]);
});

test("monthly shift-day count uses actual weekdays in the selected calendar month", () => {
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد"], "2026-12"), 8);
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد", "الجمعة"], "2026-12"), 12);
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"], "2024-02"), 29);
  assert.equal(countHRMSShiftDaysInMonth(["السبت"], "invalid-month"), 0);
});

test("saving a shift canonicalizes selected weekdays and stores its weekly-day count", () => {
  const state = createDefaultSnapshot();
  const saved = applyShopOperation(state, op("shift-create", "hrms.save", {
    kind: "shifts",
    record: {
      id: "shift-morning",
      name: "الوردية الصباحية",
      start: "09:00",
      end: "17:00",
      graceMinutes: "10",
      days: ["الجمعة", "الاحد", "الاتنين"]
    }
  }));
  const shift = saved.hrms.shifts.find(row => row.id === "shift-morning");
  assert.deepEqual(shift.days, ["الأحد", "الإثنين", "الجمعة"]);
  assert.equal(shift.weeklyDaysCount, 3);
  assert.equal(shift.graceMinutes, 10);
  assert.equal(state.hrms.shifts.length, 0, "the source snapshot must remain unchanged");
});

test("saving a shift rejects an empty workweek and invalid work times", () => {
  const state = createDefaultSnapshot();
  assert.throws(() => applyShopOperation(state, op("shift-no-days", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-no-days", name: "وردية", start: "09:00", end: "17:00", days: [] }
  })), /حدد يوم عمل واحدًا على الأقل/);
  assert.throws(() => applyShopOperation(state, op("shift-invalid-time", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-invalid-time", name: "وردية", start: "25:00", end: "17:00", days: ["السبت"] }
  })), /وقت بداية ونهاية صحيحين/);
});

test("HRMS shift page uses weekday checkboxes, employee shift selection, monthly count, and existing salary data", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /type==="weekdays"/);
  assert.match(screen, /type="checkbox"/);
  assert.match(screen, /type==="shift-select"/);
  assert.match(screen, /monthlyDaysCount/);
  assert.match(screen, /employeeMonthlySalary/);
  assert.match(screen, /إجمالي المرتبات/);
  assert.match(screen, /4 أيام أسبوعيًا = 16 يومًا/);
});

test("four selected weekdays immediately display sixteen monthly workdays", () => {
  assert.equal(calculateHRMSShiftMonthlyDays(["السبت", "الأحد", "الإثنين", "الثلاثاء"]), 16);
  assert.equal(calculateHRMSShiftMonthlyDays(["السبت", "الأحد"]), 8);
  assert.equal(calculateHRMSShiftMonthlyDays([]), 0);
});
test("legacy shift salary never replaces the employee monthly base salary in payroll", () => {
  const state = createDefaultSnapshot();
  const employeeState = applyShopOperation(state, op("employee-shift-salary", "hrms.save", {
    kind: "employees",
    record: { id: "employee-shift-salary", name: "موظف الوردية", status: "نشط", basicSalary: 10000, shiftId: "shift-salary" }
  }));
  const shiftState = applyShopOperation(employeeState, op("shift-save-salary", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-salary", name: "وردية براتب", start: "09:00", end: "17:00", days: ["السبت", "الأحد", "الإثنين", "الثلاثاء"], graceMinutes: 0, shiftSalary: 5200 }
  }));
  const payrollState = applyShopOperation(shiftState, op("payroll-run-shift-salary", "hrms.payroll.run", {
    runName: "مسير راتب الوردية", month: "2026-12", dueDate: "2026-12-31", employeeIds: ["employee-shift-salary"]
  }));
  const payslip = payrollState.hrms.payroll.find(row => row.employeeId === "employee-shift-salary");
  assert.equal(payslip.basic, 10000);
  assert.equal(payslip.net, 10000);
});
test("HRMS weekday controls are compact and shift salary is not configured on a shift", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.ok(!screen.includes('["shiftSalary","المرتب الشهري للموظف على الوردية"'));
  assert.ok(screen.includes("calculateHRMSShiftMonthlyDays"));
  assert.ok(screen.includes("hrms-weekday-options"));
});


test("monthly contract salary remains the payroll base regardless of legacy shift salary", () => {
  const state = createDefaultSnapshot();
  const employeeState = applyShopOperation(state, op("employee-contract-shift", "hrms.save", {
    kind: "employees",
    record: { id: "employee-contract-shift", name: "موظف بعقد ووردية", status: "نشط", basicSalary: 3000, shiftId: "shift-contract-salary" }
  }));
  const contractState = applyShopOperation(employeeState, op("contract-shift-salary", "hrms.save", {
    kind: "contracts",
    record: {
      id: "contract-shift-salary", employeeId: "employee-contract-shift", status: "نشط",
      startDate: "2026-01-01", endDate: "2027-01-01", basicSalary: 3000,
      salaryItems: [
        { id: "base", name: "الراتب الأساسي", kind: "earning", calculationType: "fixed", amount: 3000 },
        { id: "allowance", name: "بدل انتقال", kind: "earning", calculationType: "fixed", amount: 500 }
      ]
    }
  }));
  const shiftState = applyShopOperation(contractState, op("shift-contract-salary", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-contract-salary", name: "وردية العقد", start: "09:00", end: "17:00", days: ["السبت", "الأحد", "الإثنين", "الثلاثاء"], graceMinutes: 0, shiftSalary: 5200 }
  }));
  const payrollState = applyShopOperation(shiftState, op("payroll-run-contract-shift", "hrms.payroll.run", {
    runName: "مسير العقد والوردية", month: "2026-12", dueDate: "2026-12-31", employeeIds: ["employee-contract-shift"]
  }));
  const payslip = payrollState.hrms.payroll.find(row => row.employeeId === "employee-contract-shift");
  assert.equal(payslip.basic, 3000);
  assert.equal(payslip.allowances, 500);
  assert.equal(payslip.net, 3500);
  assert.equal(payslip.salaryItems.find(item => item.name === "الراتب الأساسي").amount, 3000);
});

test("POS and employee custody treasuries receive separate auto-created detailed accounts when a code is already used", () => {
  const state = createDefaultSnapshot();
  const first = applyShopOperation(state, op("treasury-main", "finance.treasury.save", {
    treasury: { id: "treasury-main", name: "الخزينة الرئيسية", code: "1101", type: "cash", category: "cash", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  const pos = applyShopOperation(first, op("treasury-pos", "finance.treasury.save", {
    treasury: { id: "treasury-pos", name: "صندوق البيع 1", code: "1101", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  const custody = applyShopOperation(pos, op("treasury-custody", "finance.treasury.save", {
    treasury: { id: "treasury-custody", name: "عهدة أحمد", code: "1101", type: "cash", category: "employee", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  const saved = custody.treasuries.filter(row => ["treasury-main", "treasury-pos", "treasury-custody"].includes(row.id));
  assert.equal(new Set(saved.map(row => row.code)).size, 3);
  assert.equal(custody.financeAccounts.find(account => account.code === saved.find(row => row.id === "treasury-pos").code).parent, "11");
  assert.equal(custody.financeAccounts.find(account => account.code === saved.find(row => row.id === "treasury-custody").code).parent, "11");
});


test("saving a shift assigns selected active employees and clears employees removed from that shift", () => {
  const state = createDefaultSnapshot();
  const employees = ["employee-one", "employee-two", "employee-three"].reduce((current, id, index) =>
    applyShopOperation(current, op("create-" + id, "hrms.save", {
      kind: "employees",
      record: { id, code: "EMP-" + (index + 1), name: "موظف " + (index + 1), status: "نشط", basicSalary: 1000 }
    })), state);
  const firstShift = applyShopOperation(employees, op("shift-first", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-first", name: "الصباحية", start: "09:00", end: "17:00", days: ["السبت"], assignedEmployeeIds: ["employee-one", "employee-two"] }
  }));
  assert.equal(firstShift.hrms.employees.find(employee => employee.id === "employee-one").shiftId, "shift-first");
  assert.equal(firstShift.hrms.employees.find(employee => employee.id === "employee-two").shiftId, "shift-first");
  const secondShift = applyShopOperation(firstShift, op("shift-second", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-second", name: "المسائية", start: "17:00", end: "23:00", days: ["السبت"], assignedEmployeeIds: ["employee-two", "employee-three"] }
  }));
  assert.equal(secondShift.hrms.employees.find(employee => employee.id === "employee-two").shiftId, "shift-second");
  assert.equal(secondShift.hrms.employees.find(employee => employee.id === "employee-three").shiftId, "shift-second");
  const updatedFirst = applyShopOperation(secondShift, op("shift-first-update", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-first", name: "الصباحية", start: "09:00", end: "17:00", days: ["السبت"], assignedEmployeeIds: [] }
  }));
  assert.equal(updatedFirst.hrms.employees.find(employee => employee.id === "employee-one").shiftId, undefined);
  assert.equal(updatedFirst.hrms.employees.find(employee => employee.id === "employee-two").shiftId, "shift-second");
});
