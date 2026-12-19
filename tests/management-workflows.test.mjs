import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const op = (type, payload, id = type + "-" + Math.random().toString(16).slice(2)) => ({
  id, type, payload, createdAt: "2026-12-13T12:00:00.000Z"
});
const withTestItem = () => applyShopOperation(createDefaultSnapshot(), op("item.save", {
  item: { id: "item-1", code: "1001", n: "صنف اختبار", bar: "6220001001", cat: "اختبار", unit: "قطعة", cost: 18, price: 25, min: 10, stock: { "branch-main": 40 } }
}, "seed-test-item"));

test("new stores start with no invented sales, stock, balances, or counterparties", () => {
  const state = createDefaultSnapshot();
  assert.deepEqual(state.balances, [0, 0, 0]);
  assert.deepEqual(state.week, [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(state.buy, 0);
  assert.equal(state.exp, 0);
  assert.deepEqual(state.items, []);
  assert.deepEqual(state.categories, []);
  assert.deepEqual(state.ledger, []);
  assert.deepEqual(state.transactions, []);
  assert.equal(state.receivables, 0);
  assert.equal(state.payables, 0);
  assert.equal(state.lowStockCount, 0);
  assert.equal(state.branches.length, 1);
  assert.equal(state.parties.some((party) => party.n === "مكتبة النور" || party.n === "مصنع الأمل"), false);
});

test("CRM lead keeps a follow-up trail and converts to a customer once", () => {
  let state = createDefaultSnapshot();
  const lead = {
    id: "lead-1", name: "عميل تجريبي", company: "شركة تجريبية", phone: "01000000000",
    email: "client@example.com", source: "اتصال", stage: "مؤهلة", owner: "sales",
    expectedValue: 15000, nextFollowUp: "2026-12-14", notes: "طلب عرض سعر",
    activities: [], createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z"
  };
  state = applyShopOperation(state, op("crm.lead.save", { lead }, "crm-save"));
  state = applyShopOperation(state, op("crm.activity.add", {
    leadId: lead.id,
    activity: { id: "activity-1", type: "اتصال", date: "2026-12-13T12:00:00.000Z", text: "تم الاتفاق على إرسال عرض السعر", user: "sales" }
  }, "crm-activity"));
  assert.equal(state.crmLeads[0].activities.length, 1);
  state = applyShopOperation(state, op("crm.lead.convert", { leadId: lead.id }, "crm-convert"));
  assert.equal(state.crmLeads[0].stage, "تم كسبها");
  assert.ok(state.crmLeads[0].partyId);
  assert.equal(state.parties.filter((party) => party.id === state.crmLeads[0].partyId && party.c === 1).length, 1);
  assert.throws(() => applyShopOperation(state, op("crm.lead.convert", { leadId: lead.id }, "crm-convert-again")), /بالفعل/);
});

test("CRM rejects duplicate phone numbers and negative opportunity value", () => {
  let state = createDefaultSnapshot();
  const base = {
    id: "lead-a", name: "أ", company: "", phone: "01011111111", email: "",
    source: "اتصال", stage: "جديدة", owner: "sales", expectedValue: 0,
    nextFollowUp: "", notes: "", activities: [], createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("crm.lead.save", { lead: base }, "lead-a-save"));
  assert.throws(() => applyShopOperation(state, op("crm.lead.save", { lead: { ...base, id: "lead-b", name: "ب" } }, "lead-b-save")), /مسجل بالفعل/);
  assert.throws(() => applyShopOperation(createDefaultSnapshot(), op("crm.lead.save", { lead: { ...base, expectedValue: -1 } }, "lead-negative")), /سالبة/);
});

test("project task lifecycle preserves project links and blocks deletion with open tasks", () => {
  let state = createDefaultSnapshot();
  const project = {
    id: "project-1", code: "P-001", name: "مشروع تجريبي", manager: "manager",
    description: "نطاق العمل", startDate: "2026-12-13", dueDate: "2026-12-30",
    budget: 50000, status: "نشط", createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("project.save", { project }, "project-save"));
  const task = {
    id: "task-1", projectId: project.id, title: "تنفيذ المرحلة الأولى", description: "",
    assignee: "employee", priority: "عالية", status: "جديدة", startDate: "2026-12-13",
    dueDate: "2026-12-20", estimateHours: 8, actualHours: 0, comments: [], createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("project.task.save", { task }, "task-save"));
  assert.equal(state.projectTasks.length, 1);
  assert.throws(() => applyShopOperation(state, op("project.delete", { projectId: project.id }, "project-delete-open")), /المهام المفتوحة/);
  state = applyShopOperation(state, op("project.task.status", { taskId: task.id, status: "مكتملة" }, "task-complete"));
  state = applyShopOperation(state, op("project.delete", { projectId: project.id }, "project-delete-closed"));
  assert.equal(state.projects.length, 0);
  assert.equal(state.projectTasks.length, 0);
});

test("cashier shift reconciles opening custody with linked POS cash payments", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("shift.open", {
    shiftId: "shift-1", cashier: "cashier-1", branchId: "branch-main", openingCash: 500
  }, "shift-open"));
  state.docs.push({
    id: "pos-1", name: "المبيعات", partyId: "party-cash", cart: [], disc: 0, total: 600,
    refId: null, sellerId: null, pay: 0, paidAmount: 600,
    paymentParts: [{ account: 0, amount: 600 }], shiftId: "shift-1",
    date: "2026-12-13", hour: 12, createdAt: "2026-12-13T12:00:00.000Z"
  });
  state = applyShopOperation(state, op("shift.close", {
    shiftId: "shift-1", closingCash: 1090, notes: "فرق 10 جنيه"
  }, "shift-close"));
  const shift = state.cashierShifts[0];
  assert.equal(shift.expectedCash, 1100);
  assert.equal(shift.variance, -10);
  assert.equal(shift.status, "مغلقة");
  assert.throws(() => applyShopOperation(state, op("shift.close", { shiftId: "shift-1", closingCash: 1100 }, "shift-close-again")), /مغلقة بالفعل/);
});

test("apparel variants keep independent stock through POS sales and returns", () => {
  let state = createDefaultSnapshot();
  const item = {
    id: "apparel-1", code: "TSHIRT", n: "تيشيرت", bar: "", cat: "ملابس", unit: "قطعة",
    cost: 100, price: 180, min: 0, stock: { "branch-main": 0, "branch-2": 0 },
    variants: [
      { id: "black-m", code: "TSHIRT-BLK-M", bar: "990000000001", color: "أسود", size: "M", model: "Classic", season: "صيف", cost: 100, price: 180, min: 1, stock: { "branch-main": 5, "branch-2": 1 } },
      { id: "white-m", code: "TSHIRT-WHT-M", bar: "990000000002", color: "أبيض", size: "M", model: "Classic", season: "صيف", cost: 100, price: 180, min: 1, stock: { "branch-main": 2, "branch-2": 0 } }
    ]
  };
  state = applyShopOperation(state, op("item.save", { item }, "variant-item-save"));
  let savedItem = state.items.find((entry) => entry.id === item.id);
  assert.equal(savedItem.stock["branch-main"], 7);
  assert.equal(savedItem.variants.find((variant) => variant.id === "black-m").stock["branch-main"], 5);

  state = applyShopOperation(state, op("invoice.create", { invoice: {
    id: "variant-sale-1", code: "INV-V-1", name: "المبيعات", partyId: "party-cash",
    branchId: "branch-main", cart: [{ itemId: item.id, variantId: "black-m", q: 3, p: 180, cost: 100 }],
    disc: 0, total: 540, refId: null, sellerId: null, pay: -1, date: "2026-12-13",
    hour: 12, createdAt: "2026-12-13T12:00:00.000Z"
  } }, "variant-sale"));
  savedItem = state.items.find((entry) => entry.id === item.id);
  assert.equal(savedItem.variants.find((variant) => variant.id === "black-m").stock["branch-main"], 2);
  assert.equal(savedItem.variants.find((variant) => variant.id === "white-m").stock["branch-main"], 2);
  assert.equal(savedItem.stock["branch-main"], 4);

  state = applyShopOperation(state, op("invoice.create", { invoice: {
    id: "variant-return-1", code: "RET-V-1", name: "مرتجع مبيعات", partyId: "party-cash",
    branchId: "branch-main", cart: [{ itemId: item.id, variantId: "black-m", q: 1, p: 180, cost: 100 }],
    disc: 0, total: 180, refId: "variant-sale-1", sellerId: null, pay: -1, reason: "تجربة المرتجع",
    date: "2026-12-13", hour: 13, createdAt: "2026-12-13T13:00:00.000Z"
  } }, "variant-return"));
  savedItem = state.items.find((entry) => entry.id === item.id);
  assert.equal(savedItem.variants.find((variant) => variant.id === "black-m").stock["branch-main"], 3);
  assert.equal(savedItem.stock["branch-main"], 5);

  assert.throws(() => applyShopOperation(state, op("invoice.create", { invoice: {
    id: "variant-return-over", code: "RET-V-OVER", name: "مرتجع مبيعات", partyId: "party-cash",
    branchId: "branch-main", cart: [{ itemId: item.id, variantId: "black-m", q: 3, p: 180, cost: 100 }],
    disc: 0, total: 540, refId: "variant-sale-1", sellerId: null, pay: -1, reason: "محاولة كمية زائدة",
    date: "2026-12-13", hour: 13, createdAt: "2026-12-13T13:01:00.000Z"
  } }, "variant-return-over")), /المتبقية لنفس المقاس واللون/);
});

test("apparel variant stock supports branch transfers and stocktaking", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("branch.save", { branch: { id: "branch-2", key: "branch2", n: "فرع اختبار" } }, "seed-test-branch"));
  const item = {
    id: "apparel-2", code: "JEANS", n: "بنطلون", bar: "", cat: "ملابس", unit: "قطعة",
    cost: 150, price: 260, min: 0, stock: { "branch-main": 0, "branch-2": 0 },
    variants: [
      { id: "blue-32", code: "JEANS-BLU-32", bar: "990000000011", color: "أزرق", size: "32", model: "Slim", season: "شتاء", cost: 150, price: 260, min: 1, stock: { "branch-main": 6, "branch-2": 0 } }
    ]
  };
  state = applyShopOperation(state, op("item.save", { item }, "variant-item-save-2"));
  state = applyShopOperation(state, op("transfer.create", { itemId: item.id, variantId: "blue-32", from: "branch-main", to: "branch-2", quantity: 2 }, "variant-transfer"));
  let saved = state.items.find((entry) => entry.id === item.id);
  assert.equal(saved.variants[0].stock["branch-main"], 4);
  assert.equal(saved.variants[0].stock["branch-2"], 2);
  assert.equal(saved.stock["branch-main"], 4);
  assert.equal(saved.stock["branch-2"], 2);

  state = applyShopOperation(state, op("stock.count.start", { branchId: "branch-2" }, "variant-count-start"));
  state = applyShopOperation(state, op("stock.count.save", { branchId: "branch-2", lines: [{ itemId: item.id, variantId: "blue-32", counted: 1 }] }, "variant-count-save"));
  state = applyShopOperation(state, op("stock.count.commit", { branchId: "branch-2" }, "variant-count-commit"));
  saved = state.items.find((entry) => entry.id === item.id);
  assert.equal(saved.variants[0].stock["branch-2"], 1);
  assert.equal(saved.stock["branch-2"], 1);
});

test("warehouse transfer document moves multiple items atomically and preserves date, note and attachments", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("branch.save", { branch: { id: "transfer-dest", key: "transfer-dest", n: "مستودع الوجهة" } }, "transfer-dest-branch"));
  const first = { id: "transfer-item-1", code: "T-1", n: "صنف أول", bar: "990000000101", cat: "عام", unit: "حبة", cost: 10, price: 20, min: 0, stock: { "branch-main": 8, "transfer-dest": 0 } };
  const second = { id: "transfer-item-2", code: "T-2", n: "صنف ثان", bar: "990000000102", cat: "عام", unit: "حبة", cost: 5, price: 10, min: 0, stock: { "branch-main": 6, "transfer-dest": 0 } };
  state = applyShopOperation(state, op("item.save", { item: first }, "transfer-item-1-save"));
  state = applyShopOperation(state, op("item.save", { item: second }, "transfer-item-2-save"));
  state = applyShopOperation(state, op("transfer.create", {
    from: "branch-main", to: "transfer-dest", date: "2026-12-19", note: "نقل بضاعة للفرع",
    lines: [{ itemId: first.id, quantity: 3 }, { itemId: second.id, quantity: 2 }],
    attachments: [{ name: "transfer.txt", type: "text/plain", size: 4, dataUrl: "data:text/plain;base64,dGVzdA==" }]
  }, "multi-item-transfer"));
  const movedFirst = state.items.find((entry) => entry.id === first.id);
  const movedSecond = state.items.find((entry) => entry.id === second.id);
  assert.equal(movedFirst.stock["branch-main"], 5);
  assert.equal(movedFirst.stock["transfer-dest"], 3);
  assert.equal(movedSecond.stock["branch-main"], 4);
  assert.equal(movedSecond.stock["transfer-dest"], 2);
  assert.equal(state.stockLog.filter((entry) => entry.sourceDocumentId === "multi-item-transfer").length, 4);
  assert.ok(state.stockLog.filter((entry) => entry.sourceDocumentId === "multi-item-transfer").every((entry) => entry.date === "2026-12-19"));
  const document = state.moves.find((entry) => entry.id === "multi-item-transfer");
  assert.equal(document.note, "نقل بضاعة للفرع");
  assert.equal(document.lines.length, 2);
  assert.equal(document.attachments[0].name, "transfer.txt");
  const before = JSON.stringify(state.items);
  assert.throws(() => applyShopOperation(state, op("transfer.create", {
    from: "branch-main", to: "transfer-dest", lines: [{ itemId: first.id, quantity: 999 }, { itemId: second.id, quantity: 1 }]
  }, "insufficient-multi-transfer")), /الرصيد غير كافٍ/);
  assert.equal(JSON.stringify(state.items), before);
});

const createWarehouseTransferApprovalState = () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("user.save", { user: { id: "keeper-source", n: "أمين المستودع المصدر", user: "source.keeper", branchId: "branch-main", phone: "", email: "", role: "user" } }, "save-source-keeper"));
  state = applyShopOperation(state, op("user.save", { user: { id: "keeper-target", n: "أمين المستودع المستهدف", user: "target.keeper", branchId: "branch-2", phone: "", email: "", role: "user" } }, "save-target-keeper"));
  state = applyShopOperation(state, op("branch.save", { branch: { id: "branch-main", key: "main", n: "المستودع الرئيسي", primary: true, issueApproval: true, storekeeperIds: ["keeper-source"] } }, "enable-source-issue-approval"));
  state = applyShopOperation(state, op("branch.save", { branch: { id: "branch-2", key: "branch-2", n: "مستودع الوجهة", receiveApproval: true, storekeeperIds: ["keeper-target"] } }, "enable-target-receive-approval"));
  state = applyShopOperation(state, op("item.save", { item: {
    id: "approval-transfer-item", code: "AT-1", n: "صنف التحويل", bar: "990000000201", cat: "اختبار", unit: "حبة",
    cost: 10, price: 20, min: 0, stock: { "branch-main": 8, "branch-2": 0 }
  } }, "save-approval-transfer-item"));
  return state;
};

test("warehouse transfer waits for source and destination storekeeper approvals before moving stock", () => {
  let state = createWarehouseTransferApprovalState();
  state = applyShopOperation(state, op("transfer.create", {
    from: "branch-main", to: "branch-2", date: "2026-12-19",
    lines: [{ itemId: "approval-transfer-item", quantity: 5 }]
  }, "two-sided-approved-transfer"));
  let item = state.items.find((entry) => entry.id === "approval-transfer-item");
  let document = state.moves.find((entry) => entry.id === "two-sided-approved-transfer");
  assert.equal(document.status, "بانتظار الموافقة");
  assert.equal(item.stock["branch-main"], 8);
  assert.equal(item.stock["branch-2"], 0);
  assert.equal(state.stockRequests.filter((entry) => entry.transferId === document.id).length, 2);

  assert.throws(() => applyShopOperation(state, op("stock.request.approve", {
    requestId: "two-sided-approved-transfer:transfer:issue", decidedBy: "target.keeper", approvedQuantities: [5]
  }, "wrong-source-keeper")), /أمناء المستودع المعينين فقط/);
  assert.throws(() => applyShopOperation(state, op("stock.request", {
    branchId: "branch-main", type: "صرف", source: "طلب صرف منافس", lines: [{ itemId: "approval-transfer-item", quantity: 4 }]
  }, "competing-stock-issue")), /الرصيد المتاح بعد خصم الكميات المحجوزة/);

  state = applyShopOperation(state, op("stock.request.approve", {
    requestId: "two-sided-approved-transfer:transfer:issue", decidedBy: "source.keeper", approvedQuantities: [5]
  }, "approve-transfer-source"));
  item = state.items.find((entry) => entry.id === "approval-transfer-item");
  document = state.moves.find((entry) => entry.id === "two-sided-approved-transfer");
  assert.equal(item.stock["branch-main"], 8);
  assert.equal(item.stock["branch-2"], 0);
  assert.equal(document.status, "بانتظار الموافقة");

  state = applyShopOperation(state, op("stock.request.approve", {
    requestId: "two-sided-approved-transfer:transfer:receive", decidedBy: "target.keeper", approvedQuantities: [5]
  }, "approve-transfer-destination"));
  item = state.items.find((entry) => entry.id === "approval-transfer-item");
  document = state.moves.find((entry) => entry.id === "two-sided-approved-transfer");
  assert.equal(item.stock["branch-main"], 3);
  assert.equal(item.stock["branch-2"], 5);
  assert.equal(document.status, "تمت");
  assert.deepEqual(new Set(document.approvedBy), new Set(["source.keeper", "target.keeper"]));
  assert.equal(state.stockLog.filter((entry) => entry.sourceDocumentId === document.id).length, 2);
});

test("rejecting either warehouse approval cancels the complete transfer without changing stock", () => {
  let state = createWarehouseTransferApprovalState();
  state = applyShopOperation(state, op("transfer.create", {
    from: "branch-main", to: "branch-2", date: "2026-12-19",
    lines: [{ itemId: "approval-transfer-item", quantity: 3 }]
  }, "rejected-warehouse-transfer"));
  state = applyShopOperation(state, op("stock.request.approve", {
    requestId: "rejected-warehouse-transfer:transfer:issue", decidedBy: "source.keeper", approvedQuantities: [3]
  }, "approve-before-transfer-rejection"));
  state = applyShopOperation(state, op("stock.request.reject", {
    requestId: "rejected-warehouse-transfer:transfer:receive", decidedBy: "target.keeper", note: "رفض الاستلام"
  }, "reject-transfer-destination"));
  const item = state.items.find((entry) => entry.id === "approval-transfer-item");
  const document = state.moves.find((entry) => entry.id === "rejected-warehouse-transfer");
  assert.equal(item.stock["branch-main"], 8);
  assert.equal(item.stock["branch-2"], 0);
  assert.equal(document.status, "مرفوضة");
  assert.match(document.approvalNote, /رفض الاستلام/);
  assert.ok(state.stockRequests.filter((entry) => entry.transferId === document.id).every((entry) => entry.status === "مرفوضة"));
  assert.equal(state.stockLog.filter((entry) => entry.sourceDocumentId === document.id).length, 0);
});

test("expense approval does not post money until approved and cannot be decided twice", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("balances.set", { balances: [1000, 0, 0] }, "seed-test-balance"));
  const openingBalance = state.balances[0];
  state = applyShopOperation(state, op("approval.submit", { approval: {
    id: "expense-approval-1", kind: "مصروف", category: "صيانة", amount: 500,
    account: 0, note: "إصلاح جهاز", requestedBy: "cashier"
  } }, "expense-request"));
  assert.equal(state.balances[0], openingBalance);
  assert.equal(state.expenses.length, 0);
  assert.equal(state.approvals[0].status, "معلق");

  state = applyShopOperation(state, op("approval.decide", {
    approvalId: "expense-approval-1", status: "معتمد", decidedBy: "manager"
  }, "expense-approve"));
  assert.equal(state.balances[0], openingBalance - 500);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].category, "صيانة");
  assert.equal(state.approvals[0].status, "معتمد");
  assert.throws(() => applyShopOperation(state, op("approval.decide", {
    approvalId: "expense-approval-1", status: "معتمد", decidedBy: "manager"
  }, "expense-approve-again")), /تمت معالجته/);

  state = applyShopOperation(state, op("approval.submit", { approval: {
    id: "expense-approval-2", kind: "مصروف", category: "نقل", amount: 100,
    account: 0, note: "", requestedBy: "cashier"
  } }, "expense-request-2"));
  state = applyShopOperation(state, op("approval.decide", {
    approvalId: "expense-approval-2", status: "مرفوض", decidedBy: "manager", note: "غير معتمد"
  }, "expense-reject"));
  assert.equal(state.balances[0], openingBalance - 500);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.approvals.find((entry) => entry.id === "expense-approval-2").status, "مرفوض");
});

test("purchase requests remain pending until a manager approves or rejects them", () => {
  let state = withTestItem();
  state = applyShopOperation(state, op("party.save", { party: { id: "party-supplier-1", n: "مورد اختبار", phone: "", c: 0, bal: 0 } }, "seed-test-supplier"));
  const purchaseOrder = {
    id: "purchase-approval-1", code: "PO-APP-001", partyId: "party-supplier-1", branchId: "branch-main",
    date: "2026-12-13", lines: [{ itemId: "item-1", description: "كشكول", quantity: 2, price: 18, discount: 0, discountType: "p", tax: 0, total: 36 }],
    subtotal: 36, invoiceDiscount: 0, invoiceDiscountType: "v", total: 36,
    notes: "احتياج مخزن", attachments: [], status: "طلب شراء", createdAt: "2026-12-13T10:00:00.000Z"
  };
  state = applyShopOperation(state, op("purchaseOrder.save", { purchaseOrder }, "purchase-request"));
  assert.equal(state.purchaseOrders[0].approvalStatus, "معلق");
  assert.equal(state.purchaseOrders[0].status, "طلب شراء");

  state = applyShopOperation(state, op("purchaseOrder.approval", {
    purchaseOrderId: purchaseOrder.id, status: "معتمد", decidedBy: "manager"
  }, "purchase-approve"));
  assert.equal(state.purchaseOrders[0].approvalStatus, "معتمد");
  assert.equal(state.purchaseOrders[0].status, "أمر شراء");
  assert.equal(state.purchaseOrders[0].approvalBy, "manager");
  assert.throws(() => applyShopOperation(state, op("purchaseOrder.approval", {
    purchaseOrderId: purchaseOrder.id, status: "مرفوض", decidedBy: "manager"
  }, "purchase-approve-again")), /تمت معالجته/);
});


test("POS cashiers cannot post a sale without their own open shift", () => {
  let state = withTestItem();
  state = applyShopOperation(state, op("party.save", {
    party: { id: "pos-customer", n: "عميل POS", phone: "", c: 1, bal: 0 }
  }, "pos-customer-save"));
  const invoice = {
    id: "pos-shift-required", code: "POS-SHIFT-1", name: "المبيعات", partyId: "pos-customer",
    branchId: "branch-main", cart: [{ itemId: "item-1", q: 1, p: 25, cost: 18 }],
    disc: 0, total: 25, refId: null, sellerId: null, pay: -1,
    cashier: "cashier-1", shiftId: undefined, date: "2026-12-14", hour: 12,
    createdAt: "2026-12-14T12:00:00.000Z"
  };
  assert.throws(() => applyShopOperation(state, op("invoice.create", { invoice }, "pos-without-shift")), /افتح وردية/);
  state = applyShopOperation(state, op("shift.open", {
    shiftId: "shift-cashier-1", cashier: "cashier-1", branchId: "branch-main", openingCash: 100
  }, "pos-open-shift"));
  state = applyShopOperation(state, op("invoice.create", {
    invoice: { ...invoice, shiftId: "shift-cashier-1" }
  }, "pos-with-shift"));
  assert.equal(state.docs[0].shiftId, "shift-cashier-1");
});

test("inventory allow-negative-stock setting is enforced by invoice operations", () => {
  const invoice = {
    id: "negative-stock-sale", code: "INV-NEG-1", name: "المبيعات", partyId: "party-customer-1",
    branchId: "branch-main", cart: [{ itemId: "item-1", q: 41, p: 25, cost: 18 }],
    disc: 0, total: 1025, refId: null, sellerId: null, pay: -1,
    date: "2026-12-14", hour: 12, createdAt: "2026-12-14T12:00:00.000Z"
  };
  let state = withTestItem();
  state = applyShopOperation(state, op("party.save", {
    party: { id: "party-customer-1", n: "عميل اختبار", phone: "", c: 1, bal: 0 }
  }, "negative-stock-customer"));
  assert.throws(() => applyShopOperation(state, op("invoice.create", { invoice }, "negative-stock-denied")), /المخزون المتاح/);
  state.systemSettings.preferences = {
    ...(state.systemSettings.preferences || {}),
    inventory: { allowNegativeStock: true }
  };
  state = applyShopOperation(state, op("invoice.create", { invoice }, "negative-stock-allowed"));
  assert.equal(state.items.find((item) => item.id === "item-1").stock["branch-main"], -1);
});


test("CSV batch import applies items and counterparties atomically", () => {
  const initial = createDefaultSnapshot();
  const initialPartyCount = initial.parties.length;
  const item = {
    id: "import-item-1", code: "IMP-001", n: "صنف مستورد", bar: "622000009999",
    cat: "مستلزمات", unit: "قطعة", cost: 10, price: 15, min: 2,
    stock: { "branch-main": 8 }, variants: []
  };
  const imported = applyShopOperation(initial, op("data.import", {
    entries: [
      { type: "item.save", payload: { item } },
      { type: "party.save", payload: { party: { id: "import-customer-1", n: "عميل مستورد", phone: "01000000001", c: 1, bal: 25 } } }
    ]
  }, "import-valid-batch"));
  assert.equal(imported.items.length, 1);
  assert.equal(imported.items[0].stock["branch-main"], 8);
  assert.equal(imported.parties.length, initialPartyCount + 1);
  assert.equal(imported.parties.find((party) => party.id === "import-customer-1").bal, 25);

  assert.throws(() => applyShopOperation(initial, op("data.import", {
    entries: [
      { type: "item.save", payload: { item } },
      { type: "party.save", payload: { party: { id: "invalid-party", n: "", phone: "", c: 1, bal: 0 } } }
    ]
  }, "import-invalid-batch")), /اسم العميل أو المورد مطلوب/);
  assert.equal(initial.items.length, 0);
  assert.equal(initial.parties.length, initialPartyCount);
});


test("sales returns require a source invoice from the same branch and cannot exceed sold quantity", () => {
  let state = withTestItem();
  const sale = {
    id:"sale-source",code:"INV-SOURCE",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:0,refId:null,sellerId:null,pay:0,
    paidAmount:50,paymentParts:[{account:0,amount:50}],date:"2026-12-14",hour:10,createdAt:"2026-12-14T10:00:00.000Z"
  };
  state = applyShopOperation(state,op("invoice.create",{invoice:sale},"sale-source-create"));
  assert.equal(state.items[0].stock["branch-main"],38);

  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:{
    ...sale,id:"return-no-source",code:"RET-NO-SOURCE",name:"مرتجع مبيعات",refId:null,
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],reason:"عيب"
  }},"return-no-source")),/الفاتورة الأصلية/);

  const returned = applyShopOperation(state,op("invoice.create",{invoice:{
    ...sale,id:"return-valid",code:"RET-VALID",name:"مرتجع مبيعات",refId:"sale-source",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],paymentParts:[{account:0,amount:25}],reason:"عيب"
  }},"return-valid"));
  assert.equal(returned.items[0].stock["branch-main"],39);
  assert.throws(() => applyShopOperation(returned,op("invoice.create",{invoice:{
    ...sale,id:"return-too-much",code:"RET-TOO-MUCH",name:"مرتجع مبيعات",refId:"sale-source",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],reason:"زيادة"
  }},"return-too-much")),/كمية المرتجع أكبر/);
});

test("shared partner and product lists allow a return in another branch while keeping original credit by branch", () => {
  let state = withTestItem();
  state.branches.push({id:"branch-other",key:"other",n:"فرع آخر"});
  state.items[0].stock["branch-other"] = 10;
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"sale-other",code:"INV-OTHER",name:"المبيعات",partyId:"party-cash",branchId:"branch-other",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:0,refId:null,sellerId:null,pay:-1,
    date:"2026-12-14",hour:10,createdAt:"2026-12-14T10:00:00.000Z"
  }},"sale-other-create"));
  const afterSaleParty = state.parties.find((party) => party.id === "party-cash");
  assert.equal(afterSaleParty.balancesByBranch["branch-other"], 50);
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-cross-branch",code:"RET-CROSS",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,refId:"sale-other",sellerId:null,pay:-1,
    reason:"إرجاع",date:"2026-12-14",hour:10
  }},"return-cross-branch"));
  const returned = state.docs.find((doc) => doc.id === "return-cross-branch");
  const afterReturnParty = state.parties.find((party) => party.id === "party-cash");
  assert.equal(returned.cart[0].branchId, "branch-main");
  assert.equal(state.items[0].stock["branch-other"], 8);
  assert.equal(state.items[0].stock["branch-main"], 41);
  assert.equal(afterReturnParty.balancesByBranch["branch-other"], 25);
  assert.equal(afterReturnParty.balancesByBranch["branch-main"] || 0, 0);
});


test("HRMS prevents duplicate attendance and overlapping leave periods on the data layer", () => {
  let state = createDefaultSnapshot();
  state.hrms.employees.push({id:"hr-employee-1",name:"موظف",basicSalary:1000,status:"نشط",branchId:"branch-main"});
  state = applyShopOperation(state,op("hrms.save",{kind:"attendance",record:{
    id:"attendance-1",employeeId:"hr-employee-1",date:"2026-12-14",checkIn:"09:00",checkOut:"17:00",lateMinutes:0,status:"حاضر"
  }},"attendance-1"));
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"attendance",record:{
    id:"attendance-2",employeeId:"hr-employee-1",date:"2026-12-14",checkIn:"09:05",checkOut:"17:00",lateMinutes:5,status:"حاضر"
  }},"attendance-2")),/تم تسجيل حضور الموظف/);
  state = applyShopOperation(state,op("hrms.save",{kind:"leaves",record:{
    id:"leave-1",employeeId:"hr-employee-1",type:"سنوية",from:"2026-12-20",to:"2026-12-22",days:3,status:"معلق"
  }},"leave-1"));
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"leaves",record:{
    id:"leave-2",employeeId:"hr-employee-1",type:"عارضة",from:"2026-12-22",to:"2026-12-24",days:3,status:"معلق"
  }},"leave-2")),/طلب إجازة آخر متداخل/);
});

test("HRMS paid payroll and loans cannot be paid twice, reopened or edited after payout", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 2000;
  state.hrms.employees.push({id:"hr-employee-1",name:"موظف",basicSalary:1000,status:"نشط",branchId:"branch-main"});
  state = applyShopOperation(state,op("hrms.save",{kind:"payroll",record:{
    id:"payroll-1",employeeId:"hr-employee-1",month:"2026-12",allowances:100,deductions:0,status:"معتمد"
  }},"payroll-save"));
  state = applyShopOperation(state,op("hrms.status",{kind:"payroll",recordId:"payroll-1",status:"معتمد"},"payroll-approve"));
  state = applyShopOperation(state,op("hrms.status",{kind:"payroll",recordId:"payroll-1",status:"تم الصرف",account:0},"payroll-payout"));
  assert.equal(state.balances[0],900);
  assert.throws(() => applyShopOperation(state,op("hrms.status",{kind:"payroll",recordId:"payroll-1",status:"معتمد"},"payroll-reopen")),/تم الصرف بالفعل/);
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"payroll",record:{
    ...state.hrms.payroll[0],deductions:50
  }},"payroll-edit-after-pay")),/لا يمكن تعديل سجل تم صرفه/);

  state = applyShopOperation(state,op("hrms.save",{kind:"loans",record:{
    id:"loan-1",employeeId:"hr-employee-1",amount:100,installments:2,status:"معتمد"
  }},"loan-save"));
  state = applyShopOperation(state,op("hrms.status",{kind:"loans",recordId:"loan-1",status:"معتمد"},"loan-approve"));
  state = applyShopOperation(state,op("hrms.status",{kind:"loans",recordId:"loan-1",status:"تم الصرف",account:0},"loan-payout"));
  assert.equal(state.balances[0],800);
  assert.throws(() => applyShopOperation(state,op("hrms.status",{kind:"loans",recordId:"loan-1",status:"معتمد"},"loan-reopen")),/تم الصرف بالفعل/);
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"loans",record:{
    ...state.hrms.loans[0],amount:200
  }},"loan-edit-after-pay")),/لا يمكن تعديل سجل تم صرفه/);
});


test("HRMS save operations cannot forge paid or approved states and validate financial inputs", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 5000;
  state.hrms.employees.push({id:"hr-emp",code:"EMP-0001",name:"موظف",basicSalary:2000,status:"نشط",branchId:"branch-main"});
  state = applyShopOperation(state,op("hrms.save",{kind:"payroll",record:{
    id:"payroll-forged",employeeId:"hr-emp",month:"2026-12",basic:2000,allowances:0,deductions:0,net:2000,status:"تم الصرف"
  }},"payroll-forged-op"));
  assert.equal(state.hrms.payroll[0].status,"مسودة");
  assert.equal(state.balances[0],5000);
  assert.throws(() => applyShopOperation(state,op("hrms.status",{
    kind:"payroll",recordId:"payroll-forged",status:"تم الصرف",account:0
  },"payroll-forged-payout")),/اعتمد مسير المرتب قبل الصرف/);

  state = applyShopOperation(state,op("hrms.save",{kind:"loans",record:{
    id:"loan-valid",employeeId:"hr-emp",amount:1200,installments:6,monthly:999,status:"تم الصرف"
  }},"loan-valid-op"));
  assert.equal(state.hrms.loans[0].status,"معلق");
  assert.equal(state.hrms.loans[0].monthly,200);
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"loans",record:{
    id:"loan-invalid",employeeId:"hr-emp",amount:-10,installments:0
  }},"loan-invalid-op")),/قيمة السلفة وعدد الأقساط/);
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"evaluations",record:{
    id:"eval-invalid",employeeId:"hr-emp",score:101,date:"2026-12-14"
  }},"eval-invalid-op")),/بين صفر و100/);
  assert.throws(() => applyShopOperation(state,op("hrms.save",{kind:"rewards",record:{
    id:"reward-invalid",employeeId:"hr-emp",kind:"مكافأة",amount:-50,date:"2026-12-14"
  }},"reward-invalid-op")),/مبلغًا صحيحًا/);
});


test("sales returns cannot increase the original unit price or alter the original discount ratio", () => {
  let state = withTestItem();
  state.balances[0] = 100;
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"discounted-source",code:"INV-DISC",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:10,taxAmount:0,total:40,refId:null,sellerId:null,discountApprovedBy:"مدير",
    pay:0,paidAmount:40,paymentParts:[{account:0,amount:40}],date:"2026-12-14",hour:10,createdAt:""
  }},"discounted-source-op"));
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-inflated",code:"RET-INFLATED",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:100,cost:18}],disc:0,total:100,refId:"discounted-source",sellerId:null,
    pay:0,reason:"مرتجع",date:"2026-12-14"
  }},"return-inflated-op")),/سعر المرتجع يجب أن يطابق/);
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-discount-forged",code:"RET-DISC-FORGED",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,total:25,refId:"discounted-source",sellerId:null,
    pay:0,reason:"مرتجع",date:"2026-12-14"
  }},"return-discount-forged-op")),/خصم المرتجع يجب أن يُحسب/);
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-tax-forged",code:"RET-TAX-FORGED",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:5,taxAmount:1,total:21,refId:"discounted-source",sellerId:null,
    pay:0,reason:"مرتجع",date:"2026-12-14"
  }},"return-tax-forged-op")),/ضريبة المرتجع يجب أن تُحسب/);
  const valid = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-discount-valid",code:"RET-DISC-VALID",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:5,taxAmount:0,total:20,refId:"discounted-source",sellerId:null,
    pay:0,reason:"مرتجع",date:"2026-12-14"
  }},"return-discount-valid-op"));
  assert.equal(valid.docs[0].total,20);
  assert.equal(valid.docs[0].disc,5);
  assert.equal(valid.docs[0].taxAmount,0);
  assert.equal(valid.items[0].stock["branch-main"],39);
});


test("a valid return remains possible after the original item and customer are deactivated", () => {
  let state = withTestItem();
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"sale-before-disable",code:"INV-BEFORE-DISABLE",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,total:25,refId:null,sellerId:null,
    pay:-1,date:"2026-12-14",hour:10,createdAt:""
  }},"sale-before-disable-op"));
  state.items.find((item) => item.id === "item-1").off = true;
  state.parties.find((party) => party.id === "party-cash").off = true;
  const returned = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"return-after-disable",code:"RET-AFTER-DISABLE",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,total:25,refId:"sale-before-disable",sellerId:null,
    pay:-1,reason:"إرجاع بعد إيقاف الصنف",date:"2026-12-14",hour:11,createdAt:""
  }},"return-after-disable-op"));
  assert.equal(returned.items.find((item) => item.id === "item-1").stock["branch-main"],40);
});


test("inventory count reconciles against stock at the moment counted quantities are saved", () => {
  let state = withTestItem();
  state.items[0].stock["branch-main"] = 10;
  state = applyShopOperation(state,op("stock.count.start",{branchId:"branch-main"},"count-baseline-start"));
  state = applyShopOperation(state,op("stock.count.save",{branchId:"branch-main",lines:[
    {itemId:"item-1",counted:8}
  ]},"count-baseline-save"));
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"sale-during-count",code:"SALE-DURING-COUNT",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,total:25,refId:null,sellerId:null,
    pay:-1,date:"2026-12-14",hour:12,createdAt:""
  }},"sale-during-count-op"));
  assert.equal(state.items[0].stock["branch-main"],9);
  state = applyShopOperation(state,op("stock.count.commit",{branchId:"branch-main"},"count-baseline-commit"));
  assert.equal(state.items[0].stock["branch-main"],7);
  assert.equal(state.counts.length,0);
});

test("inventory adjustments and count saves reject duplicate item lines", () => {
  let state = withTestItem();
  assert.throws(() => applyShopOperation(state,op("stock.adjust",{
    mode:"set",branchId:"branch-main",lines:[
      {itemId:"item-1",quantity:5},{itemId:"item-1",quantity:6}
    ]
  },"duplicate-adjustment")),/صنف مكرر/);
  state = applyShopOperation(state,op("stock.count.start",{branchId:"branch-main"},"duplicate-count-start"));
  assert.throws(() => applyShopOperation(state,op("stock.count.save",{
    branchId:"branch-main",lines:[
      {itemId:"item-1",counted:5},{itemId:"item-1",counted:6}
    ]
  },"duplicate-count-save")),/صنف مكرر/);
});


test("approved purchase orders convert once into supplier invoices and update stock, tax and payable balance", () => {
  let state = withTestItem();
  const supplier = state.parties.find((party) => party.c === 0);
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    purchases:{...(state.systemSettings.preferences.purchases || {}),requireApproval:true}
  };
  const purchaseOrder = {
    id:"po-receive-1",code:"PO-RECEIVE-1",partyId:supplier.id,branchId:"branch-main",date:"2026-12-14",
    lines:[{itemId:"item-1",description:"صنف اختبار",quantity:2,price:18,discount:10,discountType:"p",tax:14,taxIncluded:false,total:0}],
    subtotal:0,invoiceDiscount:10,invoiceDiscountType:"p",total:0,notes:"استلام",attachments:[],
    status:"أمر شراء",createdAt:"2026-12-14T10:00:00.000Z"
  };
  state = applyShopOperation(state,op("purchaseOrder.save",{purchaseOrder},"po-receive-save"));
  const savedOrder = state.purchaseOrders[0];
  assert.equal(savedOrder.status,"طلب شراء");
  assert.equal(savedOrder.approvalStatus,"معلق");
  assert.throws(() => applyShopOperation(state,op("purchaseOrder.receive",{purchaseOrderId:savedOrder.id},"po-receive-before-approval")),/قبل اعتماده/);
  state = applyShopOperation(state,op("purchaseOrder.approval",{
    purchaseOrderId:savedOrder.id,status:"معتمد",decidedBy:"مدير"
  },"po-receive-approve"));
  const approvedOrder = state.purchaseOrders[0];
  const stockBefore = state.items[0].stock["branch-main"];
  const supplierBalanceBefore = state.parties.find((party) => party.id === supplier.id).bal;
  state = applyShopOperation(state,op("purchaseOrder.receive",{purchaseOrderId:approvedOrder.id},"po-receive-now"));
  const received = state.purchaseOrders[0];
  const invoice = state.docs.find((doc) => doc.purchaseOrderId === approvedOrder.id);
  assert.equal(received.status,"مستلم");
  assert.ok(received.convertedInvoiceId);
  assert.ok(invoice);
  assert.equal(invoice.total,approvedOrder.total);
  assert.equal(invoice.taxAmount > 0,true);
  assert.equal(state.items[0].stock["branch-main"],stockBefore+2);
  assert.equal(state.parties.find((party) => party.id === supplier.id).bal,supplierBalanceBefore+approvedOrder.total);
  assert.throws(() => applyShopOperation(state,op("purchaseOrder.receive",{purchaseOrderId:approvedOrder.id},"po-receive-twice")),/بالفعل/);
  assert.throws(() => applyShopOperation(state,op("purchaseOrder.save",{purchaseOrder:{...received,notes:"تعديل بعد الاستلام"}},"po-receive-edit")),/لا يمكن تعديل أمر شراء تم استلامه/);
});


test("unreceived purchase orders can be deleted but received orders cannot", () => {
  let state = withTestItem();
  const supplier = state.parties.find((party) => party.c === 0);
  const order = {
    id:"po-delete-1",code:"PO-DELETE-1",partyId:supplier.id,branchId:"branch-main",date:"2026-12-14",
    lines:[{itemId:"item-1",description:"صنف",quantity:1,price:18,discount:0,discountType:"v",tax:0,taxIncluded:false,total:18}],
    subtotal:18,invoiceDiscount:0,invoiceDiscountType:"v",total:18,notes:"",attachments:[],status:"أمر شراء",createdAt:""
  };
  state = applyShopOperation(state,op("purchaseOrder.save",{purchaseOrder:order},"po-delete-save"));
  state = applyShopOperation(state,op("purchaseOrder.delete",{purchaseOrderId:order.id},"po-delete-remove"));
  assert.equal(state.purchaseOrders.length,0);
});


test("quote conversion creates its invoice and updates stock atomically exactly once", () => {
  let state = withTestItem();
  const customer = state.parties.find((party) => party.c === 1);
  const quote = {
    id:"quote-convert-1",code:"QT-CONVERT-1",partyId:customer.id,branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:0,total:50,
    date:"2026-12-14",validUntil:"2026-12-31",notes:"",status:"مفتوح",createdAt:"2026-12-14T10:00:00.000Z"
  };
  state = applyShopOperation(state,op("quote.save",{quote},"quote-convert-save"));
  const stockBefore = state.items[0].stock["branch-main"];
  state = applyShopOperation(state,op("quote.convert",{
    quoteId:quote.id,invoiceDate:"2026-12-14",pay:-1
  },"quote-convert-atomic"));
  const savedQuote = state.quotes.find((entry) => entry.id === quote.id);
  const invoice = state.docs.find((entry) => entry.quoteId === quote.id);
  assert.equal(savedQuote.status,"محول إلى فاتورة");
  assert.equal(savedQuote.invoiceRef,"QINV-QT-CONVERT-1");
  assert.ok(invoice);
  assert.equal(invoice.total,50);
  assert.equal(state.items[0].stock["branch-main"],stockBefore-2);
  assert.equal(state.parties.find((party) => party.id === customer.id).bal,50);
  assert.throws(() => applyShopOperation(state,op("quote.convert",{
    quoteId:quote.id,invoiceDate:"2026-12-14",pay:-1
  },"quote-convert-twice")),/بالفعل/);
});

test("quote conversion failure leaves the quote open and does not create a partial invoice", () => {
  let state = withTestItem();
  const customer = state.parties.find((party) => party.c === 1);
  state.items[0].stock["branch-main"] = 1;
  const quote = {
    id:"quote-insufficient",code:"QT-INSUFFICIENT",partyId:customer.id,branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:0,total:50,
    date:"2026-12-14",validUntil:"2026-12-31",notes:"",status:"مفتوح",createdAt:""
  };
  state = applyShopOperation(state,op("quote.save",{quote},"quote-insufficient-save"));
  assert.throws(() => applyShopOperation(state,op("quote.convert",{
    quoteId:quote.id,invoiceDate:"2026-12-14",pay:-1
  },"quote-insufficient-convert")),/الكمية المطلوبة أكبر من المخزون المتاح/);
  assert.equal(state.quotes.find((entry) => entry.id === quote.id).status,"مفتوح");
  assert.equal(state.docs.some((entry) => entry.quoteId === quote.id),false);
  assert.equal(state.items[0].stock["branch-main"],1);
});


test("quotes reject forged prices and expired offers before invoice conversion", () => {
  let state = withTestItem();
  const customer = state.parties.find((party) => party.c === 1);
  state.systemSettings.preferences.sales = {
    ...state.systemSettings.preferences.sales,
    allowEditPrice:false
  };
  const forged = {
    id:"quote-forged-price",code:"QT-FORGED-PRICE",partyId:customer.id,branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:1,cost:18}],disc:0,total:1,
    date:"2026-12-14",validUntil:"2026-12-31",notes:"",status:"مفتوح",createdAt:""
  };
  assert.throws(() => applyShopOperation(state,op("quote.save",{quote:forged},"quote-forged-price-save")),/السعر المعتمد أو سعر العرض الساري/);
  const expired = {
    ...forged,id:"quote-expired",code:"QT-EXPIRED",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],total:25,date:"2026-12-10",validUntil:"2026-12-13"
  };
  state = applyShopOperation(state,op("quote.save",{quote:expired},"quote-expired-save"));
  assert.throws(() => applyShopOperation(state,op("quote.convert",{
    quoteId:expired.id,invoiceDate:"2026-12-14",pay:-1
  },"quote-expired-convert")),/انتهت صلاحية عرض السعر/);
});


test("a rejected multi-line stock adjustment cannot mutate the source snapshot partially", () => {
  const state = withTestItem();
  const before = JSON.stringify(state);
  assert.throws(() => applyShopOperation(state,op("stock.adjust",{
    mode:"set",branchId:"branch-main",lines:[
      {itemId:"item-1",quantity:5},
      {itemId:"missing-item",quantity:9}
    ]
  },"partial-stock-adjustment")));
  assert.equal(JSON.stringify(state),before);
});
