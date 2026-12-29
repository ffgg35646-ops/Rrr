import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const openShift = (state, id, branchId, cashier = "محمد علي") => applyShopOperation(state, {
  id,
  type: "shift.open",
  createdAt: "2026-12-29T09:00:00.000Z",
  payload: { shiftId: id, code: "POS-" + id, cashier, branchId, openingCash: 0 }
});

test("opening a cashier shift creates one linked employee and seller record automatically", () => {
  let state = createDefaultSnapshot();
  state.users.push({
    id: "user-cashier-1", n: "محمد علي", user: "mohamed", branchId: "branch-main",
    phone: "", email: "", role: "كاشير"
  });

  state = openShift(state, "cashier-shift-1", "branch-main");

  assert.equal(state.hrms.employees.length, 1);
  const employee = state.hrms.employees[0];
  assert.equal(employee.name, "محمد علي");
  assert.equal(employee.jobTitle, "كاشير");
  assert.equal(employee.userId, "user-cashier-1");
  assert.equal(employee.isSeller, true);
  assert.equal(employee.commissionRate, 0);

  assert.equal(state.sellers.length, 1);
  const seller = state.sellers[0];
  assert.equal(seller.n, "محمد علي");
  assert.equal(seller.user, "mohamed");
  assert.equal(seller.employeeId, employee.id);
  assert.equal(seller.rate, 0);

  const shift = state.cashierShifts[0];
  assert.equal(shift.cashierEmployeeId, employee.id);
  assert.equal(shift.cashierSellerId, seller.id);
});

test("later cashier shifts reuse the same employee and seller instead of duplicating them", () => {
  let state = createDefaultSnapshot();
  state.branches.push({ id: "branch-second", key: "second", n: "الفرع الثاني" });
  state.users.push({
    id: "user-cashier-1", n: "محمد علي", user: "mohamed", branchId: "branch-main",
    phone: "", email: "", role: "كاشير"
  });

  state = openShift(state, "cashier-shift-main", "branch-main");
  state = openShift(state, "cashier-shift-second", "branch-second");

  assert.equal(state.hrms.employees.length, 1);
  assert.equal(state.sellers.length, 1);
  assert.equal(state.cashierShifts.length, 2);
  assert.equal(state.cashierShifts[0].cashierEmployeeId, state.cashierShifts[1].cashierEmployeeId);
  assert.equal(state.cashierShifts[0].cashierSellerId, state.cashierShifts[1].cashierSellerId);
});

test("an existing employee and seller linked to the cashier are reused", () => {
  let state = createDefaultSnapshot();
  state.users.push({
    id: "user-cashier-1", n: "محمد علي", user: "mohamed", branchId: "branch-main",
    phone: "", email: "", role: "كاشير"
  });
  state.hrms.employees.push({
    id: "employee-existing", code: "EMP-1", name: "محمد علي", jobTitle: "موظف مبيعات",
    branchId: "branch-main", status: "نشط", basicSalary: 1000, userId: "user-cashier-1",
    isSeller: false, commissionRate: 4
  });
  state.sellers.push({
    id: "seller-existing", n: "محمد علي", code: "SELL-1", branchId: "branch-main",
    user: "mohamed", employeeId: "employee-existing", payrollToEmployee: false, rate: 4
  });

  state = openShift(state, "cashier-shift-existing", "branch-main");

  assert.equal(state.hrms.employees.length, 1);
  assert.equal(state.sellers.length, 1);
  assert.equal(state.hrms.employees[0].isSeller, true);
  assert.equal(state.cashierShifts[0].cashierEmployeeId, "employee-existing");
  assert.equal(state.cashierShifts[0].cashierSellerId, "seller-existing");
  assert.equal(state.sellers[0].rate, 4);
});
