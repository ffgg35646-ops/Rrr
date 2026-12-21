import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { canAccessBranchOperation, canApplyOperation, restrictSnapshotForAccess } from "../lib/access-control.ts";

const operation = (id, type, payload) => ({
  id,
  type,
  createdAt: "2026-12-21T12:00:00.000Z",
  payload
});

const invoice = ({ id, name, total, sellerId = null, refId = null, quantity, paymentAmount }) => ({
  id,
  code: id.toUpperCase(),
  name,
  partyId: "party-cash",
  branchId: "branch-main",
  cart: [{ itemId: "item-1", q: quantity, p: 1000, cost: 100, unitId: "base", unitFactor: 1, discount: 0, discountType: "v", branchId: "branch-main" }],
  disc: 0,
  total,
  refId,
  sellerId,
  pay: 0,
  paidAmount: paymentAmount,
  paymentParts: [{ account: 0, amount: paymentAmount }],
  date: "2026-12-20",
  hour: 12,
  createdAt: "2026-12-20T12:00:00.000Z",
  taxAmount: 0,
  taxIncludedAmount: 0,
  invoiceDiscountAmount: 0,
  settlementAmount: 0,
  shippingFee: 0,
  status: "active"
});

test("employee seller commission is reduced by returns, added to payroll once, and paid once", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 5000;
  state.items.push({
    id: "item-1", code: "ITEM-1", n: "صنف اختبار", bar: "2000000000015", cat: "عام",
    unit: "قطعة", cost: 100, price: 1000, min: 0, stock: { "branch-main": 100 }, kind: "stock"
  });
  state.hrms.employees.push({
    id: "employee-1", code: "EMP-0001", name: "موظف اختبار", jobTitle: "كاشير",
    branchId: "branch-main", status: "نشط", basicSalary: 1000, isSeller: true, commissionRate: 5, commissionToPayroll: true
  });

  state = applyShopOperation(state, operation("sale-1", "invoice.create", {
    invoice: invoice({ id: "sale-1", name: "المبيعات", total: 1000, sellerId: "employee-1", quantity: 1, paymentAmount: 1000 })
  }));

  let commissionEntries = state.systemSettings.preferences.commissions.entries;
  assert.equal(commissionEntries.length, 1);
  assert.equal(commissionEntries[0].beneficiaryId, "employee-1");
  assert.equal(commissionEntries[0].amount, 50);

  state = applyShopOperation(state, operation("return-1", "invoice.create", {
    invoice: invoice({ id: "return-1", name: "مرتجع مبيعات", total: 200, refId: "sale-1", quantity: 0.2, paymentAmount: 200 })
  }));

  commissionEntries = state.systemSettings.preferences.commissions.entries;
  assert.equal(commissionEntries[0].amount, 40, "200 returned from a 1,000 sale reverses 10 of the 50 commission");

  state = applyShopOperation(state, operation("payroll-run-1", "hrms.payroll.run", {
    runName: "اختبار ديسمبر", month: "2026-12", dueDate: "2026-12-31",
    employeeIds: ["employee-1"], criteria: "تحديد الموظفين", branch: "branch-main", department: "*"
  }));

  const payslip = state.hrms.payroll.find(row => row.employeeId === "employee-1" && row.month === "2026-12");
  assert.ok(payslip);
  assert.equal(payslip.basic, 1000);
  assert.equal(payslip.gross, 1040);
  assert.equal(payslip.net, 1040);
  assert.equal(payslip.salaryItems.find(item => item.name === "عمولات مستحقة")?.amount, 40);
  commissionEntries = state.systemSettings.preferences.commissions.entries;
  assert.equal(commissionEntries[0].status, "مضافة للراتب");
  assert.equal(commissionEntries[0].payrollId, payslip.id);

  state = applyShopOperation(state, operation("approve-payroll-1", "hrms.status", {
    kind: "payroll", recordId: payslip.id, status: "معتمد", account: 0
  }));

  const treasuryBeforePayrollPayment = state.balances[0];
  state = applyShopOperation(state, operation("pay-payroll-1", "hrms.payroll.payment", {
    date: "2026-12-21",
    payments: [{ recordId: payslip.id, amount: 1040, account: 0, method: "نقدي" }]
  }));
  assert.equal(state.balances[0], treasuryBeforePayrollPayment - 1040);
  assert.equal(state.hrms.payroll.find(row => row.id === payslip.id)?.paidAmount, 1040);
  assert.equal(state.hrms.payroll.find(row => row.id === payslip.id)?.status, "تم الصرف");

  assert.throws(() => applyShopOperation(state, operation("pay-payroll-again", "hrms.payroll.payment", {
    date: "2026-12-21",
    payments: [{ recordId: payslip.id, amount: 1040, account: 0, method: "نقدي" }]
  })));
  assert.equal(state.systemSettings.preferences.commissions.entries[0].status, "مضافة للراتب");
});

test("employee-user and seller links are explicit identifiers, not name or username matching", async () => {
  const { readFileSync } = await import("node:fs");
  const api = readFileSync(new URL("../app/api/staff-users/route.ts", import.meta.url), "utf8");
  const data = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  const access = readFileSync(new URL("../lib/access-control.ts", import.meta.url), "utf8");
  const sync = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");
  assert.match(api, /employeeId/);
  assert.match(api, /duplicateEmployee/);
  assert.match(data, /seller\?\.employeeId/);
  assert.doesNotMatch(data, /person\.username\s*\|\|\s*""\)\.toLowerCase\(\)\s*===\s*String\(seller\?\.user/);
  assert.match(access, /payroll:\s*\[\]/);
  assert.match(access, /branchIds/);
  assert.match(sync, /disabledByEmployeeStatus/);
  assert.match(sync, /users\.updateMany/);
  assert.match(sync, /createdByUserId: String\("sub" in identity/);
});


test("payroll values and salary writes are restricted by server permissions", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.hrms.employees.push({ id: "employee-1", name: "موظف", branchId: "branch-main", status: "نشط", basicSalary: 1000 });
  snapshot.hrms.payroll.push({ id: "payroll-1", employeeId: "employee-1", basic: 1000, net: 1000, status: "مسودة" });
  snapshot.systemSettings.roles = [{
    id: "role-hr",
    name: "مسؤول موارد بشرية",
    permissions: { "الموارد البشرية": { view: true, add: true, edit: true, delete: false } },
    pages: {}
  }];
  const access = { privileged: false, roleName: "مسؤول موارد بشرية", branchId: "branch-main", branchIds: ["branch-main"], username: "hr-user" };
  const restricted = restrictSnapshotForAccess(snapshot, access);
  assert.equal(restricted.hrms.employees[0].basicSalary, undefined);
  assert.deepEqual(restricted.hrms.payroll, []);
  assert.equal(canApplyOperation(snapshot, access, {
    id: "change-salary", type: "hrms.save", createdAt: "2026-12-21T12:00:00.000Z",
    payload: { kind: "employees", record: { id: "employee-1", basicSalary: 2000 } }
  }), false);
  assert.equal(canApplyOperation(snapshot, access, {
    id: "change-name", type: "hrms.save", createdAt: "2026-12-21T12:00:00.000Z",
    payload: { kind: "employees", record: { id: "employee-1", name: "اسم جديد" } }
  }), true);
  assert.equal(canApplyOperation(snapshot, access, {
    id: "change-commission", type: "hrms.save", createdAt: "2026-12-21T12:00:00.000Z",
    payload: { kind: "employees", record: { id: "employee-1", isSeller: true, commissionRate: 5 } }
  }), false);
});

test("multi-branch accounts can access only their explicitly assigned branches", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({ id: "branch-other", key: "other", n: "فرع آخر" });
  snapshot.docs.push(
    { id: "doc-main", name: "المبيعات", branchId: "branch-main", partyId: "party-cash", cart: [], disc: 0, total: 0, refId: null, sellerId: null, pay: 0, date: "2026-12-21", hour: 1, createdAt: "2026-12-21T00:00:00.000Z" },
    { id: "doc-other", name: "المبيعات", branchId: "branch-other", partyId: "party-cash", cart: [], disc: 0, total: 0, refId: null, sellerId: null, pay: 0, date: "2026-12-21", hour: 1, createdAt: "2026-12-21T00:00:00.000Z" }
  );
  const role = { id: "role-sales", name: "مبيعات", permissions: { "المبيعات": { view: true, add: true, edit: true, delete: false } }, pages: {} };
  snapshot.systemSettings.roles = [role];
  const multi = { privileged: false, roleName: "مبيعات", branchId: "branch-main", branchIds: ["branch-main", "branch-other"] };
  const restricted = restrictSnapshotForAccess(snapshot, multi);
  assert.deepEqual(restricted.docs.map(doc => doc.id).sort(), ["doc-main", "doc-other"]);
  const invoiceOperation = { id: "sale-other", type: "invoice.create", payload: { invoice: { id: "sale-other", name: "المبيعات", branchId: "branch-other", cart: [] } } };
  assert.equal(canAccessBranchOperation(snapshot, multi, invoiceOperation), true);
  assert.equal(canAccessBranchOperation(snapshot, { ...multi, branchIds: ["branch-main"] }, invoiceOperation), false);
});


test("advance disbursement is recorded once and repeated payout is rejected", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 5000;
  state.hrms.employees.push({ id: "employee-advance", name: "كاشير", branchId: "branch-main", status: "نشط", basicSalary: 0 });
  state = applyShopOperation(state, operation("loan-create-1", "hrms.save", {
    kind: "loans",
    record: {
      id: "loan-1", employeeId: "employee-advance", branchId: "branch-main",
      amount: 1000, installments: 2, installmentAmount: 500, monthly: 500,
      date: "2026-12-20", firstInstallmentDate: "2027-01-20",
      paymentAccount: 0, paymentMethod: "نقدي", paid: 0, remaining: 1000,
      repayments: [], status: "معلق", autoDisburseOnCreate: true
    }
  }));
  const loan = state.hrms.loans.find(row => row.id === "loan-1");
  assert.equal(loan?.status, "تم الصرف");
  assert.equal(loan?.disbursementJournalId, "loan-create-1");
  assert.equal(state.balances[0], 4000);
  assert.throws(() => applyShopOperation(state, operation("loan-payout-again", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 0
  })));
  assert.equal(state.balances[0], 4000);
});


test("linked seller identity is independent and only an explicit payroll choice routes commissions to employee salary", () => {
  const prepare = (payrollToEmployee) => {
    let state = createDefaultSnapshot();
    state.items.push({
      id: "item-1", code: "ITEM-1", n: "صنف اختبار", bar: "2000000000015", cat: "عام",
      unit: "قطعة", cost: 100, price: 1000, min: 0, stock: { "branch-main": 100 }, kind: "stock"
    });
    state.hrms.employees.push({
      id: "employee-1", code: "EMP-0001", name: "محمد علي", jobTitle: "كاشير",
      branchId: "branch-main", status: "نشط", basicSalary: 1000, isSeller: false, commissionRate: 0, commissionToPayroll: false
    });
    state.sellers.push({
      id: "seller-1", n: "محمد علي", code: "SELL-1", branchId: "branch-main", user: "",
      employeeId: "employee-1", payrollToEmployee, rate: 5
    });
    state = applyShopOperation(state, operation("linked-sale", "invoice.create", {
      invoice: invoice({ id: "linked-sale", name: "المبيعات", total: 1000, sellerId: "seller-1", quantity: 1, paymentAmount: 1000 })
    }));
    state = applyShopOperation(state, operation("linked-payroll", "hrms.payroll.run", {
      runName: "اختبار ربط اختياري", month: "2026-12", dueDate: "2026-12-31",
      employeeIds: ["employee-1"], criteria: "تحديد الموظفين", branch: "branch-main", department: "*"
    }));
    return state;
  };

  const independent = prepare(false);
  const independentPayslip = independent.hrms.payroll.find(row => row.employeeId === "employee-1");
  assert.equal(independentPayslip?.basic, 1000);
  assert.equal(independentPayslip?.gross, 1000);
  assert.equal(independentPayslip?.net, 1000);
  assert.equal(independent.systemSettings.preferences.commissions.entries[0].status, "مستحقة");
  assert.equal(independent.systemSettings.preferences.commissions.entries[0].payrollId, undefined);

  const included = prepare(true);
  const includedPayslip = included.hrms.payroll.find(row => row.employeeId === "employee-1");
  assert.equal(includedPayslip?.basic, 1000);
  assert.equal(includedPayslip?.gross, 1050);
  assert.equal(includedPayslip?.net, 1050);
  assert.equal(includedPayslip?.salaryItems.find(item => item.source === "commission")?.amount, 50);
  assert.equal(included.systemSettings.preferences.commissions.entries[0].status, "مضافة للراتب");
});

test("a seller and a login user can exist independently without an employee record", () => {
  const state = createDefaultSnapshot();
  state.sellers.push({ id: "seller-only", n: "محمد علي", code: "S-1", branchId: "branch-main", user: "", rate: 5 });
  state.users.push({
    id: "user-only", n: "محمد علي", user: "mohamed.cashier", branchId: "branch-main",
    phone: "", email: "", role: "كاشير", pages: { "نقاط البيع": true }
  });
  assert.equal(state.sellers.find(row => row.id === "seller-only")?.employeeId, undefined);
  assert.equal(state.users.find(row => row.id === "user-only")?.employeeId, undefined);
  assert.equal(state.hrms.employees.some(row => row.name === "محمد علي"), false);
});
