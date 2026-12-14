import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload, id) => ({ id, type, payload, createdAt: "2026-12-14T00:00:00.000Z" });

function seedPurchaseState(preferences = {}) {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = { ...state.systemSettings.preferences, ...preferences };
  state = applyShopOperation(state, operation("item.save", {
    item: { id: "purchase-item", code: "P-100", bar: "622100", n: "اختبار شراء", cat: "عام", unit: "قطعة", cost: 20, price: 30, min: 0, stock: { "branch-main": 0 } }
  }, "seed-purchase-item"));
  return state;
}

test("purchase settings enforce locked cost, disabled discounts and mandatory approval", () => {
  let state = seedPurchaseState({ purchases: { allowEditPrice: false, itemDiscount: false, invoiceDiscount: false, requireApproval: true } });
  state = applyShopOperation(state, operation("purchaseOrder.save", {
    purchaseOrder: {
      id: "purchase-order-1", code: "PO-1", partyId: "party-supplier-cash", branchId: "branch-main",
      date: "2026-12-14", lines: [{ itemId: "purchase-item", description: "اختبار", quantity: 2, price: 1, discount: 90, discountType: "v", tax: 0, total: 2 }],
      subtotal: 2, invoiceDiscount: 50, invoiceDiscountType: "v", total: 1, notes: "", attachments: [], status: "أمر شراء", createdAt: "2026-12-14T00:00:00.000Z"
    }
  }, "purchase-order-1"));
  const order = state.purchaseOrders[0];
  assert.equal(order.lines[0].price, 20);
  assert.equal(order.lines[0].discount, 0);
  assert.equal(order.invoiceDiscount, 0);
  assert.equal(order.total, 40);
  assert.equal(order.status, "طلب شراء");
  assert.equal(order.approvalStatus, "معلق");
});

test("purchase custom included tax is applied using the selected stored tax rate", () => {
  let state = seedPurchaseState({
    taxRates: [{ id: "tax-included-5", name: "ضريبة شاملة", rate: 5, included: true }],
    purchases: { allowEditPrice: true, itemDiscount: true, invoiceDiscount: true, requireApproval: false }
  });
  state = applyShopOperation(state, operation("purchaseOrder.save", {
    purchaseOrder: {
      id: "purchase-order-2", code: "PO-2", partyId: "party-supplier-cash", branchId: "branch-main",
      date: "2026-12-14",
      lines: [{ itemId: "purchase-item", description: "اختبار", quantity: 1, price: 100, discount: 0, discountType: "v", tax: 5, taxId: "tax-included-5", taxIncluded: true, total: 100 }],
      subtotal: 100, invoiceDiscount: 0, invoiceDiscountType: "v", total: 100, notes: "", attachments: [], status: "أمر شراء", createdAt: "2026-12-14T00:00:00.000Z"
    }
  }, "purchase-order-2"));
  assert.equal(state.purchaseOrders[0].lines[0].tax, 5);
  assert.equal(state.purchaseOrders[0].lines[0].total, 100);
});

test("HR payroll requires attendance when configured and calculates from employee salary", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = { hr: { requireAttendance: true, workdayHours: 8 } };
  state = applyShopOperation(state, operation("hrms.save", {
    kind: "employees",
    record: { id: "employee-payroll-1", code: "EMP-1", name: "موظف", basicSalary: 12000, status: "نشط" }
  }, "seed-hr-employee"));
  assert.throws(() => applyShopOperation(state, operation("hrms.save", {
    kind: "payroll",
    record: { id: "payroll-no-attendance", employeeId: "employee-payroll-1", month: "2026-12", basic: 1, allowances: 500, deductions: 200 }
  }, "payroll-without-attendance")), /تسجيل حضور الموظف/);
  state = applyShopOperation(state, operation("hrms.save", {
    kind: "attendance",
    record: { id: "attendance-payroll-1", employeeId: "employee-payroll-1", date: "2026-12-14", checkIn: "09:00", status: "حاضر" }
  }, "seed-hr-attendance"));
  state = applyShopOperation(state, operation("hrms.save", {
    kind: "payroll",
    record: { id: "payroll-with-attendance", employeeId: "employee-payroll-1", month: "2026-12", basic: 1, allowances: 500, deductions: 200 }
  }, "payroll-with-attendance"));
  assert.equal(state.hrms.payroll[0].basic, 12000);
  assert.equal(state.hrms.payroll[0].net, 12300);
  assert.throws(() => applyShopOperation(state, operation("hrms.save", {
    kind: "payroll",
    record: { id: "payroll-duplicate", employeeId: "employee-payroll-1", month: "2026-12", allowances: 0, deductions: 0 }
  }, "payroll-duplicate")), /بالفعل/);
});
