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

test("party edits preserve balances unless account editing is enabled", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "party-balance-1", n: "عميل اختبار", phone: "", c: 1, bal: 750 }
  }, "party-create-balance"));
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "party-balance-1", n: "عميل اختبار معدل", phone: "", c: 1, bal: 0 }
  }, "party-edit-preserve"));
  assert.equal(state.parties.find((party) => party.id === "party-balance-1")?.bal, 750);
  assert.equal(state.partyLog[0].after, 750);
  state.systemSettings.preferences = { clients: { allowEditAccount: true } };
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "party-balance-1", n: "عميل اختبار معدل", phone: "", c: 1, bal: 500 }
  }, "party-edit-adjust"));
  assert.equal(state.parties.find((party) => party.id === "party-balance-1")?.bal, 500);
  assert.equal(state.partyLog[0].after, 500);
  assert.equal(state.partyLog[0].amount, -250);
});

test("party custom required fields and responsible employee settings are enforced", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    clients: { enableResponsibleEmployee: true },
    customFields: [{ id: "custom-1", name: "رقم ملف العميل", entity: "العملاء", type: "نص", required: true }]
  };
  state = applyShopOperation(state, operation("user.save", {
    user: { id: "responsible-1", n: "مسؤول", user: "responsible1", branchId: "branch-main", phone: "", email: "", role: "مدير" }
  }, "seed-responsible"));
  assert.throws(() => applyShopOperation(state, operation("party.save", {
    party: { id: "party-custom-invalid", n: "عميل", phone: "", c: 1, bal: 0, responsibleUserId: "responsible-1" }
  }, "party-custom-invalid")), /الحقل الإضافي/);
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "party-custom-valid", n: "عميل", phone: "", c: 1, bal: 0, responsibleUserId: "responsible-1", customData: { "custom-1": "C-100" } }
  }, "party-custom-valid"));
  assert.equal(state.parties.find((party) => party.id === "party-custom-valid")?.responsibleUserId, "responsible-1");
  assert.equal(state.parties.find((party) => party.id === "party-custom-valid")?.customData?.["custom-1"], "C-100");
});


test("standard sales accept the verified active promotion price and reject a forged lower price", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 500;
  state.items = [{
    id:"promo-item",code:"PROMO-1",n:"منتج عرض",bar:"123456",cat:"ملابس",unit:"قطعة",
    cost:40,price:100,min:0,stock:{"branch-main":10},variants:[]
  }];
  state.clothingPromotions = [{
    id:"promo-1",name:"خصم 20%",kind:"p",value:20,target:"all",targetId:"",
    startsAt:"2026-12-01",endsAt:"2026-12-31",active:true
  }];
  state.systemSettings.preferences.sales = { ...state.systemSettings.preferences.sales, allowEditPrice:false };
  const invoice = {
    id:"promo-sale-1",code:"PROMO-SALE-1",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"promo-item",q:1,p:80,cost:40}],disc:0,total:80,refId:null,sellerId:null,
    pay:0,paidAmount:80,date:"2026-12-14",hour:10,createdAt:"2026-12-14T10:00:00.000Z"
  };
  state = applyShopOperation(state,operation("invoice.create",{invoice},"promo-sale-op"));
  assert.equal(state.docs[0].total,80);
  assert.equal(state.items[0].stock["branch-main"],9);
  assert.throws(() => applyShopOperation(state,operation("invoice.create",{invoice:{
    ...invoice,id:"promo-sale-forged",code:"PROMO-SALE-2",
    cart:[{itemId:"promo-item",q:1,p:70,cost:40}],total:70
  }},"promo-sale-forged-op")),/تعديل أسعار البيع معطل/);
});

test("product and partner list assignments persist on branches and records", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.productLists = ["ملابس"];
  state.systemSettings.partnerLists = ["عملاء التجزئة"];
  state = applyShopOperation(state, operation("branch.save", {
    branch: { ...state.branches[0], productList: "ملابس", partnerList: "عملاء التجزئة" }
  }, "branch-lists"));
  state = applyShopOperation(state, operation("item.save", {
    item: { id: "list-item", code: "L-1", n: "قميص", bar: "12345", cat: "ملابس", unit: "قطعة", cost: 10, price: 20, min: 0, stock: { "branch-main": 2 }, productList: "ملابس" }
  }, "item-list"));
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "list-party", n: "عميل قائمة", phone: "", c: 1, bal: 0, branchId: "branch-main", partnerList: "عملاء التجزئة" }
  }, "party-list"));
  assert.equal(state.branches[0].productList, "ملابس");
  assert.equal(state.branches[0].partnerList, "عملاء التجزئة");
  assert.equal(state.items.find(item => item.id === "list-item")?.productList, "ملابس");
  assert.equal(state.parties.find(party => party.id === "list-party")?.partnerList, "عملاء التجزئة");
});
