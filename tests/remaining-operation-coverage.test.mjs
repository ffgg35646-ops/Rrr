import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const createdAt = "2026-12-14T10:00:00.000Z";
const run = (state, type, payload = {}, id = type + "-coverage") => applyShopOperation(state, {
  id, type, payload, createdAt
});

const itemRecord = (id, code, branchStock = { "branch-main": 0 }, category = "") => ({
  id, code, n: "صنف " + code, bar: "991234" + code.replace(/\D/g, "").padStart(4, "0"),
  cat: category, unit: "قطعة", cost: 10, price: 20, min: 0, stock: branchStock
});

test("categories can be created, renamed with their items, and deleted without orphaned category labels", () => {
  let hierarchy = createDefaultSnapshot();
  hierarchy = run(hierarchy, "category.save", { name: "بنطلون" }, "category-parent-create");
  hierarchy = run(hierarchy, "category.save", { name: "رجالي", parentName: "بنطلون" }, "category-child-create");
  hierarchy = run(hierarchy, "item.save", { item: itemRecord("pants-main", "P-1", { "branch-main": 0 }, "بنطلون") }, "category-parent-product");
  hierarchy = run(hierarchy, "item.save", { item: itemRecord("pants-men", "P-2", { "branch-main": 0 }, "رجالي") }, "category-child-product");
  assert.equal(hierarchy.categoryParents["رجالي"], "بنطلون");
  hierarchy = run(hierarchy, "category.save", { name: "سراويل", previous: "بنطلون" }, "category-parent-rename");
  assert.equal(hierarchy.categoryParents["رجالي"], "سراويل");
  assert.equal(hierarchy.items.find((item) => item.id === "pants-main").cat, "سراويل");
  hierarchy = run(hierarchy, "category.delete", { name: "سراويل" }, "category-parent-delete");
  assert.equal(hierarchy.categories.includes("رجالي"), false);
  assert.equal(hierarchy.items.find((item) => item.id === "pants-men").cat, "");


  let state = createDefaultSnapshot();
  state = run(state, "category.save", { name: "ملابس" }, "category-create");
  state = run(state, "item.save", { item: itemRecord("category-item", "CAT-1", { "branch-main": 0 }, "ملابس") }, "category-item-save");
  state = run(state, "category.save", { name: "أزياء", previous: "ملابس" }, "category-rename");
  assert.deepEqual(state.categories, ["أزياء"]);
  assert.equal(state.items[0].cat, "أزياء");
  state = run(state, "category.delete", { name: "أزياء" }, "category-delete");
  assert.deepEqual(state.categories, []);
  assert.equal(state.items[0].cat, "");
  assert.throws(() => run(state, "category.delete", { name: "غير موجود" }, "category-delete-missing"), /القسم غير موجود/);
});

test("branch, customer, and seller status operations enforce stock and primary-branch protections", () => {
  let state = createDefaultSnapshot();
  state = run(state, "branch.save", { branch: { id: "branch-secondary", key: "secondary", n: "فرع ثانوي" } }, "branch-create");
  state = run(state, "item.save", { item: itemRecord("branch-item", "BR-1", { "branch-main": 0, "branch-secondary": 3 }) }, "branch-item-save");
  assert.throws(() => run(state, "branch.toggle", { branchId: "branch-secondary", off: true }, "branch-disable-with-stock"), /انقل مخزون الفرع/);
  state = run(state, "item.save", { item: itemRecord("branch-item", "BR-1", { "branch-main": 0, "branch-secondary": 0 }) }, "branch-item-zero");
  state = run(state, "branch.toggle", { branchId: "branch-secondary", off: true }, "branch-disable");
  assert.equal(state.branches.find((entry) => entry.id === "branch-secondary").off, true);
  assert.throws(() => run(state, "branch.toggle", { branchId: "branch-main", off: true }, "branch-disable-primary"), /الفرع الرئيسي/);

  state.parties.push({ id: "customer-toggle", n: "عميل", c: 1, bal: 0, off: false });
  state = run(state, "party.toggle", { partyId: "customer-toggle", off: true }, "party-disable");
  assert.equal(state.parties.find((entry) => entry.id === "customer-toggle").off, true);
  state = run(state, "seller.save", { seller: { id: "seller-toggle", n: "بائع", rate: 5 } }, "seller-create");
  state = run(state, "seller.toggle", { sellerId: "seller-toggle", off: true }, "seller-disable");
  assert.equal(state.sellers.find((entry) => entry.id === "seller-toggle").off, true);
});

test("CRM leads can be deleted before conversion but converted leads remain linked to customer accounts", () => {
  let state = createDefaultSnapshot();
  const lead = (id, stage = "جديدة") => ({
    id, name: "عميل " + id, company: "", phone: "", email: "", source: "اتصال",
    stage, owner: "sales", expectedValue: 0, nextFollowUp: "", notes: "", activities: []
  });
  state = run(state, "crm.lead.save", { lead: lead("lead-delete") }, "lead-delete-save");
  state = run(state, "crm.lead.delete", { leadId: "lead-delete" }, "lead-delete");
  assert.equal(state.crmLeads.some((entry) => entry.id === "lead-delete"), false);

  state = run(state, "crm.lead.save", { lead: lead("lead-converted", "مؤهلة") }, "lead-converted-save");
  state = run(state, "crm.lead.convert", { leadId: "lead-converted" }, "lead-convert");
  assert.throws(() => run(state, "crm.lead.delete", { leadId: "lead-converted" }, "lead-delete-converted"), /لا يمكن حذف صفقة تم تحويلها/);
});

test("project task comments are idempotent and tasks can be removed explicitly", () => {
  let state = createDefaultSnapshot();
  state = run(state, "project.save", { project: {
    id: "project-comments", code: "PC-1", name: "مشروع التعليقات", budget: 0,
    status: "نشط", startDate: "2026-12-01", dueDate: "2026-12-31"
  } }, "project-comments-save");
  state = run(state, "project.task.save", { task: {
    id: "task-comments", projectId: "project-comments", title: "مهمة", status: "جديدة",
    estimateHours: 0, actualHours: 0, comments: []
  } }, "task-comments-save");
  const comment = { id: "comment-1", text: "تم تحديث الحالة", user: "manager" };
  state = run(state, "project.task.comment", { taskId: "task-comments", comment }, "task-comment");
  state = run(state, "project.task.comment", { taskId: "task-comments", comment }, "task-comment-replay");
  assert.equal(state.projectTasks[0].comments.length, 1);
  assert.equal(state.projectTasks[0].comments[0].text, "تم تحديث الحالة");
  state = run(state, "project.task.delete", { taskId: "task-comments" }, "task-delete");
  assert.equal(state.projectTasks.length, 0);
  assert.throws(() => run(state, "project.task.delete", { taskId: "task-comments" }, "task-delete-missing"), /المهمة غير موجودة/);
});

test("expense, account adjustment, and inter-account transfer update balances and ledgers consistently", () => {
  let state = createDefaultSnapshot();
  state = run(state, "balances.set", { balances: [200, 100, 50] }, "coverage-opening-balances");
  state = run(state, "expense.create", { kind: "مصروف", category: "إيجار", amount: 25, account: 0, note: "ديسمبر" }, "coverage-expense");
  assert.equal(state.balances[0], 175);
  assert.equal(state.exp, 25);
  state = run(state, "account.adjust", { account: 0, amount: 10, direction: 1, note: "إيداع يدوي" }, "coverage-adjust-in");
  assert.equal(state.balances[0], 185);
  state = run(state, "account.adjust", { account: 0, amount: 20, direction: -1, note: "سحب يدوي" }, "coverage-adjust-out");
  assert.equal(state.balances[0], 165);
  state = run(state, "money.transfer", { from: 0, to: 1, amount: 30, note: "إيداع البنك" }, "coverage-transfer");
  assert.deepEqual(state.balances, [135, 130, 50]);
  assert.equal(state.ledger.filter((entry) => entry.id.startsWith("coverage-transfer-")).length, 2);
  state = run(state, "expense.create", { kind: "إيراد", category: "دخل آخر", amount: 15, account: 2 }, "coverage-income");
  assert.equal(state.balances[2], 65);
  assert.throws(() => run(state, "money.transfer", { from: 0, to: 0, amount: 1 }, "coverage-transfer-same"), /اختر حسابين مختلفين/);
});

test("incoming cheques settle once and reconcile the related customer balance", () => {
  let state = createDefaultSnapshot();
  state = run(state, "finance.treasury.save", { treasury: {
    id: "coverage-bank", name: "بنك الاختبار", code: "1102", type: "bank",
    branchId: "branch-main", receive: true, issue: true, active: true
  } }, "coverage-bank-save");
  state.parties.push({ id: "cheque-customer", n: "عميل شيك", c: 1, bal: 40, off: false });
  state = run(state, "check.create", { check: {
    id: "check-1", no: "CH-100", due: "2026-12-20", amount: 20,
    direction: "in", partyId: "cheque-customer", treasuryId: "coverage-bank"
  } }, "check-create");
  assert.equal(state.checks[0].status, "منتظر");
  state = run(state, "check.status", { checkId: "check-1", status: "تم التحصيل", account: 1 }, "check-collect");
  assert.equal(state.checks[0].status, "تم التحصيل");
  assert.equal(state.balances[1], 20);
  assert.equal(state.parties.find((entry) => entry.id === "cheque-customer").bal, 20);
  assert.throws(() => run(state, "check.status", { checkId: "check-1", status: "تم التحصيل", account: 1 }, "check-collect-again"), /لا يمكن تسوية الشيك/);
  assert.throws(() => run(state, "check.create", { check: {
    id: "check-duplicate", no: "CH-100", due: "2026-12-21", amount: 10,
    direction: "in", partyId: "cheque-customer", treasuryId: "coverage-bank"
  } }, "check-duplicate"), /رقم الشيك مسجل/);
});

test("finance chart, treasury, cost center, journal approval and closing periods are connected", () => {
  let state = createDefaultSnapshot();
  state = run(state, "finance.account.save", { account: { code: "9900", name: "حساب اختبار", parent: "", active: true } }, "finance-account-parent");
  state = run(state, "finance.account.save", { account: { code: "9901", name: "حساب فرعي", parent: "9900", active: true } }, "finance-account-child");
  assert.throws(() => run(state, "finance.account.delete", { code: "9900" }, "finance-account-delete-parent"), /حسابات فرعية/);
  state = run(state, "finance.account.delete", { code: "9901" }, "finance-account-delete-child");
  state = run(state, "finance.account.delete", { code: "9900" }, "finance-account-delete-parent-now");

  state = run(state, "finance.center.save", { center: { id: "cc-1", code: "CC-1", name: "مركز تكلفة", active: true } }, "finance-center-save");
  state = run(state, "finance.treasury.save", { treasury: {
    id: "treasury-coverage", name: "حساب بنك اختبار", code: "1102", type: "bank",
    branchId: "branch-main", receive: true, issue: true, active: true
  } }, "finance-treasury-save");
  assert.equal(state.treasuries.some((entry) => entry.id === "treasury-coverage"), true);

  state.systemSettings.preferences = { ...state.systemSettings.preferences, accounting: { enableCostCenters: true } };
  const journal = {
    id: "journal-pending", no: "JE-COV-1", date: "2026-12-14", description: "قيد اختبار",
    status: "معلق",
    lines: [
      { account: "1101", note: "نقدية", debit: 100, credit: 0, costCenterId: "cc-1" },
      { account: "4101", note: "إيراد", debit: 0, credit: 100, costCenterId: "cc-1" }
    ]
  };
  const before = state.balances[0];
  state = run(state, "finance.entry.save", { entry: journal }, "finance-journal-save");
  assert.equal(state.balances[0], before);
  assert.equal(state.journalEntries.find((entry) => entry.id === journal.id).status, "معلق");
  state = run(state, "finance.entry.status", { entryId: journal.id, status: "تمت", decidedBy: "مراجع" }, "finance-journal-approve");
  assert.equal(state.balances[0], before + 100);
  assert.throws(() => run(state, "finance.entry.status", { entryId: journal.id, status: "مرفوض" }, "finance-journal-decide-twice"), /تمت معالجته/);

  const rejectedJournal = { ...journal, id: "journal-rejected", no: "JE-COV-2", date: "2026-12-15", status: "معلق", lines: journal.lines.map((line) => ({ ...line })) };
  state = run(state, "finance.entry.save", { entry: rejectedJournal }, "finance-journal-save-rejected");
  const balanceBeforeReject = state.balances[0];
  state = run(state, "finance.entry.status", { entryId: rejectedJournal.id, status: "مرفوض", decidedBy: "مراجع", note: "رفض تجريبي لاختبار عدم ترحيل القيد" }, "finance-journal-reject");
  assert.equal(state.balances[0], balanceBeforeReject);

  state = run(state, "finance.period.close", { name: "ديسمبر", date: "2026-12-14" }, "finance-close-period");
  assert.equal(state.accountingPeriods[0].date, "2026-12-14");
  assert.throws(() => run(state, "finance.entry.save", { entry: {
    ...journal, id: "journal-closed", no: "JE-COV-CLOSED", date: "2026-12-14", status: "تمت"
  } }, "finance-journal-in-closed-period"), /فترة محاسبية مغلقة/);
});

test("system settings persistence retains validated role, template, and preference data", () => {
  let state = createDefaultSnapshot();
  const settings = {
    ...state.systemSettings,
    roles: [...state.systemSettings.roles, { id: "role-audit", name: "مراجع", permissions: { reports: ["view"] } }],
    preferences: { ...state.systemSettings.preferences, cashierDiscountLimitPercent: 12, allowNegativeStock: false }
  };
  state = run(state, "system.settings.save", { settings }, "settings-save");
  assert.equal(state.systemSettings.roles.some((role) => role.name === "مراجع"), true);
  assert.equal(state.systemSettings.preferences.cashierDiscountLimitPercent, 12);
  assert.equal(state.systemSettings.preferences.allowNegativeStock, false);
  assert.throws(() => run(state, "system.settings.save", { settings: {
    ...state.systemSettings,
    roles: [...state.systemSettings.roles, { id: "role-duplicate", name: "مراجع", permissions: {} }]
  } }, "settings-save-duplicate"), /أسماء الأدوار/);
});

test("bank reconciliation stores the statement balance against the book balance at the selected date", () => {
  let state = createDefaultSnapshot();
  state = run(state, "finance.treasury.save", { treasury: {
    id: "bank-match-treasury", name: "بنك المطابقة", code: "1102", type: "bank",
    branchId: "branch-main", receive: true, issue: true, active: true
  } }, "bank-match-treasury-save");
  state = run(state, "finance.entry.save", { entry: {
    id: "bank-before-entry", no: "JE-BANK-BEFORE", date: "2026-12-10", description: "رصيد قبل المطابقة", status: "تمت",
    lines: [{ account: "1102", debit: 50, credit: 0 }, { account: "4101", debit: 0, credit: 50 }]
  } }, "bank-before-entry-save");
  state = run(state, "finance.entry.save", { entry: {
    id: "bank-after-entry", no: "JE-BANK-AFTER", date: "2026-12-20", description: "حركة بعد المطابقة", status: "تمت",
    lines: [{ account: "4101", debit: 20, credit: 0 }, { account: "1102", debit: 0, credit: 20 }]
  } }, "bank-after-entry-save");
  state = run(state, "bank.match", { treasuryId: "bank-match-treasury", date: "2026-12-13", statement: 80 }, "bank-match");
  assert.equal(state.matches[0].book, 50);
  assert.equal(state.matches[0].statement, 80);
  assert.throws(() => run(state, "bank.match", { treasuryId: "bank-match-treasury", date: "", statement: 80 }, "bank-match-invalid"), /أدخل تاريخ المطابقة/);
});

test("stock issue and receipt requests are only applied after approval and cannot be approved twice", () => {
  let state = createDefaultSnapshot();
  state = run(state, "item.save", { item: itemRecord("stock-request-item", "ST-1", { "branch-main": 4 }) }, "stock-request-item-save");
  state = run(state, "stock.request", {
    id: "stock-request-1", branchId: "branch-main", type: "استلام",
    source: "استلام مورد", requestedBy: "المخزن",
    lines: [{ itemId: "stock-request-item", quantity: 6 }]
  }, "stock-request-create");
  assert.equal(state.items[0].stock["branch-main"], 4);
  assert.equal(state.stockRequests[0].status, "في انتظار الإذن");
  state = run(state, "stock.request.approve", { requestId: "stock-request-1", decidedBy: "مدير" }, "stock-request-approve");
  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.stockRequests[0].status, "تمت");
  assert.throws(() => run(state, "stock.request.approve", { requestId: "stock-request-1" }, "stock-request-approve-again"), /تمت معالجته/);
});

test("warehouse receipt permissions require assigned storekeepers and support partial approval without premature stock posting", () => {
  let state = createDefaultSnapshot();
  state = run(state, "item.save", { item: itemRecord("warehouse-approval-item", "WH-1", { "branch-main": 5 }) }, "warehouse-approval-item-save");
  state.users.push({ id: "storekeeper-1", n: "أمين المخزن", user: "keeper", branchId: "branch-main", phone: "", email: "", role: "أمين مخزن" });
  state = run(state, "branch.save", { branch: { ...state.branches[0], receiveApproval: true, issueApproval: true, storekeeperIds: ["storekeeper-1"] } }, "warehouse-approval-settings");
  state = run(state, "stock.request", {
    id: "warehouse-partial-1", branchId: "branch-main", type: "استلام",
    source: "فاتورة مشتريات WH-1", requestedBy: "محاسب",
    lines: [{ itemId: "warehouse-approval-item", quantity: 2000 }]
  }, "warehouse-partial-create");
  assert.equal(state.items.find(row => row.id === "warehouse-approval-item").stock["branch-main"], 5);
  assert.throws(() => run(state, "stock.request.approve", { requestId: "warehouse-partial-1", decidedBy: "cashier", approvedQuantities: [1000] }, "warehouse-partial-wrong-approver"), /أمناء المستودع المعينين/);
  state = run(state, "stock.request.approve", { requestId: "warehouse-partial-1", decidedBy: "keeper", approvedQuantities: [1000] }, "warehouse-partial-approve-half");
  assert.equal(state.items.find(row => row.id === "warehouse-approval-item").stock["branch-main"], 1005);
  assert.equal(state.stockRequests[0].status, "تمت الموافقة جزئياً");
  assert.equal(state.stockRequests[0].lines[0].approvedQuantity, 1000);
  state = run(state, "stock.request.approve", { requestId: "warehouse-partial-1", decidedBy: "keeper", approvedQuantities: [1000] }, "warehouse-partial-approve-rest");
  assert.equal(state.items.find(row => row.id === "warehouse-approval-item").stock["branch-main"], 2005);
  assert.equal(state.stockRequests[0].status, "تمت");
  assert.throws(() => run(state, "stock.request.approve", { requestId: "warehouse-partial-1", decidedBy: "keeper" }, "warehouse-partial-duplicate"), /تمت معالجته/);
});

test("manual stock receipts wait for warehouse approval and post only approved quantity and value", () => {
  let state = createDefaultSnapshot();
  state = run(state, "item.save", { item: itemRecord("manual-warehouse-item", "MW-1", { "branch-main": 0 }) }, "manual-warehouse-item-save");
  state.users.push({ id: "storekeeper-1", n: "أمين", user: "keeper", branchId: "branch-main", phone: "", email: "", role: "أمين" });
  state = run(state, "branch.save", { branch: { ...state.branches[0], receiveApproval: true, storekeeperIds: ["storekeeper-1"] } }, "manual-warehouse-settings");
  state = run(state, "stock.manual.create", {
    id: "manual-warehouse-request", code: "26-1-000001", branchId: "branch-main",
    type: "استلام", date: "2026-12-14", counterpartAccountCode: "5201",
    lines: [{ itemId: "manual-warehouse-item", quantity: 200, unitCost: 10 }]
  }, "manual-warehouse-create");
  assert.equal(state.items.find(row => row.id === "manual-warehouse-item").stock["branch-main"], 0);
  assert.equal(state.stockRequests[0].status, "في انتظار الإذن");
  state = run(state, "stock.request.approve", { requestId: "manual-warehouse-request", decidedBy: "keeper", approvedQuantities: [100] }, "manual-warehouse-half");
  assert.equal(state.items.find(row => row.id === "manual-warehouse-item").stock["branch-main"], 100);
  assert.equal(state.stockRequests[0].status, "تمت الموافقة جزئياً");
  assert.equal(state.journalEntries[0].total, 1000);
  state = run(state, "stock.request.approve", { requestId: "manual-warehouse-request", decidedBy: "keeper", approvedQuantities: [100] }, "manual-warehouse-rest");
  assert.equal(state.items.find(row => row.id === "manual-warehouse-item").stock["branch-main"], 200);
  assert.equal(state.stockRequests[0].status, "تمت");
  assert.equal(state.journalEntries[0].total, 1000);
  assert.equal(state.journalEntries.filter(entry => entry.source === "اعتماد سند مخزني يدوي").length, 2);
});

test("quote conversion completion links one invoice and refuses mismatched or duplicate completion", () => {
  let state = createDefaultSnapshot();
  state.quotes = [{ id: "quote-1", status: "مرسل", invoiceRef: "" }];
  state.docs = [{ id: "invoice-1", code: "INV-Q-1", quoteId: "quote-1" }];
  state = run(state, "quote.converted", { quoteId: "quote-1", invoiceId: "invoice-1" }, "quote-converted");
  assert.equal(state.quotes[0].status, "محول إلى فاتورة");
  assert.equal(state.quotes[0].invoiceRef, "INV-Q-1");
  assert.throws(() => run(state, "quote.converted", { quoteId: "quote-1", invoiceId: "invoice-1" }, "quote-converted-again"), /بالفعل/);
  assert.throws(() => run(state, "quote.converted", { quoteId: "quote-1", invoiceId: "wrong-invoice" }, "quote-converted-wrong"), /تعذر ربط الفاتورة/);
});

test("cashier shifts enforce one open shift per cashier and reconcile cash sales and returns exactly once", () => {
  let state = createDefaultSnapshot();
  state = run(state, "shift.open", {
    shiftId: "shift-cashier-a", cashier: "كاشير 1", branchId: "branch-main", openingCash: 100
  }, "shift-open-coverage");
  assert.equal(state.cashierShifts[0].status, "مفتوحة");
  assert.throws(() => run(state, "shift.open", {
    shiftId: "shift-cashier-a-duplicate", cashier: "كاشير 1", branchId: "branch-main", openingCash: 0
  }, "shift-open-duplicate"), /وردية مفتوحة بالفعل/);
  assert.throws(() => run(state, "shift.open", {
    shiftId: "shift-invalid-branch", cashier: "كاشير 2", branchId: "missing-branch", openingCash: 0
  }, "shift-open-invalid-branch"), /فرعًا نشطًا/);

  state.docs.push(
    { id: "shift-sale-cash", name: "المبيعات", shiftId: "shift-cashier-a", paymentParts: [{ account: 0, amount: 70 }, { account: 1, amount: 30 }] },
    { id: "shift-return-cash", name: "مرتجع مبيعات", shiftId: "shift-cashier-a", paymentParts: [{ account: 0, amount: 15 }] },
    { id: "shift-sale-card", name: "المبيعات", shiftId: "shift-cashier-a", paymentParts: [{ account: 1, amount: 50 }] }
  );
  state = run(state, "shift.close", {
    shiftId: "shift-cashier-a", closingCash: 150, notes: "فرق المراجعة"
  }, "shift-close-coverage");
  const closed = state.cashierShifts.find((shift) => shift.id === "shift-cashier-a");
  assert.equal(closed.status, "مغلقة");
  assert.equal(closed.expectedCash, 155);
  assert.equal(closed.variance, -5);
  assert.equal(closed.notes, "فرق المراجعة");
  assert.throws(() => run(state, "shift.close", {
    shiftId: "shift-cashier-a", closingCash: 150
  }, "shift-close-again"), /مغلقة بالفعل/);
});



test("POS device sessions transfer opening float and settle cash across bank and employee custody with variance journals", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push(
    { code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true },
    { code: "1105", name: "عهدة موظف", parent: "11", active: true }
  );
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-pos", name: "صندوق جهاز البيع", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true },
    { id: "treasury-bank", name: "البنك الرئيسي", code: "1102", type: "bank", category: "bank", branchId: "branch-main", receive: true, issue: true, active: true },
    { id: "treasury-employee", name: "عهدة محمد", code: "1105", type: "cash", category: "employee", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.balances[0] = 20;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { devices: [{ id: "pos-device-1", name: "جهاز الكاشير الرئيسي", branchId: "branch-main", treasuryId: "treasury-pos", active: true }] }
  };
  state = run(state, "shift.open", {
    shiftId: "pos-shift-1", code: "POS-20261219-0001", cashier: "كاشير 1", branchId: "branch-main",
    openingCash: 20, deviceId: "pos-device-1", deviceName: "جهاز الكاشير الرئيسي",
    posTreasuryId: "treasury-pos", openingTreasuryId: "treasury-main"
  }, "pos-shift-open");
  assert.equal(state.cashierShifts[0].deviceName, "جهاز الكاشير الرئيسي");
  assert.equal(state.journalEntries.find((entry) => entry.id === "shift-opening:pos-shift-1").total, 20);

  state.balances[0] = 110;
  state.docs.push(
    { id: "pos-sale-1", name: "المبيعات", shiftId: "pos-shift-1", pay: 0, total: 100, paymentParts: [{ account: 0, amount: 100, treasuryId: "treasury-pos" }] },
    { id: "pos-return-1", name: "مرتجع مبيعات", shiftId: "pos-shift-1", pay: 0, total: 10, returnDueOffset: 0, paymentParts: [{ account: 0, amount: 10, treasuryId: "treasury-pos" }] }
  );
  state = run(state, "shift.close", {
    shiftId: "pos-shift-1", closingCash: 105, notes: "عجز خمسة جنيهات",
    settlements: [
      { treasuryId: "treasury-bank", amount: 55 },
      { treasuryId: "treasury-employee", amount: 50 }
    ]
  }, "pos-shift-close");
  const closed = state.cashierShifts.find((shift) => shift.id === "pos-shift-1");
  assert.equal(closed.status, "مغلقة");
  assert.equal(closed.expectedCash, 110);
  assert.equal(closed.variance, -5);
  assert.deepEqual(closed.settlements.map((line) => [line.treasuryId, line.amount]), [
    ["treasury-bank", 55], ["treasury-employee", 50]
  ]);
  assert.equal(state.balances[0], 50);
  assert.equal(state.balances[1], 55);
  const opening = state.journalEntries.find((entry) => entry.id === "shift-opening:pos-shift-1");
  const variance = state.journalEntries.find((entry) => entry.id === "shift-variance:pos-shift-1");
  const settlement = state.journalEntries.find((entry) => entry.id === "shift-settlement:pos-shift-1");
  assert.ok(opening && variance && settlement);
  for (const entry of [opening, variance, settlement]) {
    const debit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = entry.lines.reduce((sum, line) => sum + line.credit, 0);
    assert.equal(debit, credit);
  }
  assert.equal(variance.lines.find((line) => line.account === "5104").debit, 5);
  assert.equal(settlement.lines.find((line) => line.account === "1104").credit, 105);
  assert.throws(() => run(state, "shift.close", {
    shiftId: "pos-shift-1", closingCash: 105, settlements: []
  }, "pos-shift-close-again"), /مغلقة بالفعل/);

  state.balances[0] = 100;
  state = run(state, "shift.open", {
    shiftId: "pos-shift-2", code: "POS-20261219-0002", cashier: "كاشير 1", branchId: "branch-main",
    openingCash: 0, deviceId: "pos-device-1", deviceName: "جهاز الكاشير الرئيسي", posTreasuryId: "treasury-pos"
  }, "pos-shift-open-overage");
  state.docs.push({ id: "pos-sale-overage", name: "المبيعات", shiftId: "pos-shift-2", pay: 0, total: 100,
    paymentParts: [{ account: 0, amount: 100, treasuryId: "treasury-pos" }] });
  state = run(state, "shift.close", {
    shiftId: "pos-shift-2", closingCash: 105, settlements: [{ treasuryId: "treasury-main", amount: 105 }]
  }, "pos-shift-close-overage");
  const overage = state.journalEntries.find((entry) => entry.id === "shift-variance:pos-shift-2");
  assert.equal(state.cashierShifts.find((shift) => shift.id === "pos-shift-2").variance, 5);
  assert.equal(overage.lines.find((line) => line.account === "4104").credit, 5);
  assert.equal(state.balances[0], 105);
});

test("POS device setup requires a matching active device and full cash settlement allocation", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-pos", name: "صندوق الجهاز", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { devices: [{ id: "pos-device-1", name: "جهاز 1", branchId: "branch-main", treasuryId: "treasury-pos", active: true }] }
  };
  assert.throws(() => run(state, "shift.open", {
    shiftId: "missing-device", cashier: "كاشير", branchId: "branch-main", openingCash: 0
  }, "shift-open-no-device"), /اختر جهاز نقاط بيع/);
  state = run(state, "shift.open", {
    shiftId: "pos-shift-allocation", cashier: "كاشير", branchId: "branch-main", openingCash: 0,
    deviceId: "pos-device-1", deviceName: "جهاز 1", posTreasuryId: "treasury-pos"
  }, "shift-open-device");
  assert.throws(() => run(state, "shift.close", {
    shiftId: "pos-shift-allocation", closingCash: 10, settlements: [{ treasuryId: "treasury-main", amount: 9 }]
  }, "shift-close-incomplete-allocation"), /توزيع كامل النقدية/);
  assert.equal(state.cashierShifts.find((shift) => shift.id === "pos-shift-allocation").status, "مفتوحة");
});

test("system settings cannot create new owner/admin role aliases but preserve legacy reserved entries", () => {
  const initial = createDefaultSnapshot();
  const invalid = {
    ...initial.systemSettings,
    roles: [...initial.systemSettings.roles, { id: "role-escalation", name: "ADMIN", permissions: {} }]
  };
  assert.throws(() => run(initial, "system.settings.save", { settings: invalid }, "reserved-admin-role"), /أدوار owner وadmin محجوزة/);

  const legacy = createDefaultSnapshot();
  legacy.systemSettings.roles.push({ id: "legacy-admin", name: "admin", permissions: {} });
  const retained = {
    ...legacy.systemSettings,
    partnerLists: [...legacy.systemSettings.partnerLists, "قائمة محفوظة"]
  };
  const saved = run(legacy, "system.settings.save", { settings: retained }, "retain-legacy-admin-role");
  assert.ok(saved.systemSettings.roles.some((role) => role.name === "admin"));
});
test("POS session enforces configured maximum shortage before closing", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-pos-limit", name: "صندوق الكاشير", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.balances[0] = 30;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { maxShortagePerSession: 2, devices: [{ id: "pos-limit-device", name: "كاشير", branchId: "branch-main", treasuryId: "treasury-pos-limit", active: true }] }
  };
  state = run(state, "shift.open", {
    shiftId: "pos-limit-shift", cashier: "كاشير", branchId: "branch-main", openingCash: 20,
    deviceId: "pos-limit-device", posTreasuryId: "treasury-pos-limit", openingTreasuryId: "treasury-main"
  }, "pos-limit-open");
  state.docs.push({ id: "pos-limit-sale", name: "المبيعات", shiftId: "pos-limit-shift", pay: 0, total: 10,
    paymentParts: [{ account: 0, amount: 10, treasuryId: "treasury-pos-limit" }] });
  assert.throws(() => run(state, "shift.close", {
    shiftId: "pos-limit-shift", closingCash: 27, settlements: [{ treasuryId: "treasury-main", amount: 27 }]
  }, "pos-limit-close"), /يتجاوز الحد الأقصى المسموح/);
  assert.equal(state.cashierShifts[0].status, "مفتوحة");
});

test("POS Drawer device carries the prior closing cash into the next session without a new float transfer", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-drawer", name: "درج الكاشير", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.balances[0] = 30;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { devices: [{ id: "pos-drawer-device", name: "درج 1", branchId: "branch-main", treasuryId: "treasury-drawer", sessionMode: "drawer", active: true }] }
  };
  state = run(state, "shift.open", {
    shiftId: "pos-drawer-shift-1", cashier: "كاشير", branchId: "branch-main", openingCash: 20,
    deviceId: "pos-drawer-device", posTreasuryId: "treasury-drawer", openingTreasuryId: "treasury-main"
  }, "pos-drawer-open-1");
  assert.equal(state.cashierShifts[0].deviceMode, "drawer");
  state = run(state, "shift.close", {
    shiftId: "pos-drawer-shift-1", closingCash: 20, settlements: [{ treasuryId: "treasury-main", amount: 5 }]
  }, "pos-drawer-close-1");
  assert.equal(state.cashierShifts[0].status, "مغلقة");
  assert.equal(state.cashierShifts[0].closingCash, 20);
  assert.equal(state.cashierShifts[0].settlements.length, 1);
  assert.equal(state.cashierShifts[0].drawerCarryForward, 15);
  assert.equal(state.journalEntries.find((entry) => entry.id === "shift-settlement:pos-drawer-shift-1").total, 5);
  const openingEntriesBefore = state.journalEntries.filter((entry) => entry.id.startsWith("shift-opening:")).length;
  assert.throws(() => run(state, "shift.open", {
    shiftId: "pos-drawer-shift-2-bad", cashier: "كاشير", branchId: "branch-main", openingCash: 14,
    deviceId: "pos-drawer-device", posTreasuryId: "treasury-drawer"
  }, "pos-drawer-open-2-bad"), /يتطلب ترحيل رصيد الجلسة السابقة/);
  state = run(state, "shift.open", {
    shiftId: "pos-drawer-shift-2", cashier: "كاشير", branchId: "branch-main", openingCash: 15,
    deviceId: "pos-drawer-device", posTreasuryId: "treasury-drawer"
  }, "pos-drawer-open-2");
  assert.equal(state.cashierShifts[0].deviceMode, "drawer");
  assert.equal(state.cashierShifts[0].openingCash, 15);
  assert.equal(state.journalEntries.filter((entry) => entry.id.startsWith("shift-opening:")).length, openingEntriesBefore);
});
test("POS cash handover and cash receipt are journalled and included in session expected cash", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-pos-move", name: "درج الكاشير", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.balances[0] = 50;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { devices: [{ id: "pos-move-device", name: "درج 1", branchId: "branch-main", treasuryId: "treasury-pos-move", active: true }] }
  };
  state = run(state, "shift.open", {
    shiftId: "pos-move-shift", cashier: "كاشير", branchId: "branch-main", openingCash: 20,
    deviceId: "pos-move-device", posTreasuryId: "treasury-pos-move", openingTreasuryId: "treasury-main"
  }, "pos-move-open");
  state = run(state, "shift.cash.transfer", {
    shiftId: "pos-move-shift", branchId: "branch-main", kind: "تسليم نقدي", treasuryId: "treasury-main", amount: 5, note: "تسليم جزئي"
  }, "pos-move-handover");
  state = run(state, "shift.cash.transfer", {
    shiftId: "pos-move-shift", branchId: "branch-main", kind: "استلام نقدي", treasuryId: "treasury-main", amount: 3, note: "استلام نقدي"
  }, "pos-move-receipt");
  assert.deepEqual(state.cashierShifts[0].cashMovements.map((movement) => [movement.kind, movement.amount]), [
    ["تسليم نقدي", 5], ["استلام نقدي", 3]
  ]);
  const movementJournals = state.journalEntries.filter((entry) => entry.id.startsWith("shift-cash-movement:"));
  assert.equal(movementJournals.length, 2);
  for (const entry of movementJournals) {
    assert.equal(entry.lines.reduce((sum,line)=>sum+line.debit,0), entry.lines.reduce((sum,line)=>sum+line.credit,0));
  }
  state = run(state, "shift.close", {
    shiftId: "pos-move-shift", closingCash: 18, settlements: [{ treasuryId: "treasury-main", amount: 18 }]
  }, "pos-move-close");
  assert.equal(state.cashierShifts.find((shift)=>shift.id==="pos-move-shift").expectedCash, 18);
  assert.equal(state.cashierShifts.find((shift)=>shift.id==="pos-move-shift").variance, 0);
});
test("Drawer does not revive an old carried balance after a later Custody session", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries = [
    { ...state.treasuries[0], category: "cash" },
    { id: "treasury-mode-switch", name: "درج الكاشير", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  ];
  state.balances[0] = 30;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    pos: { devices: [{ id: "pos-mode-switch", name: "الجهاز", branchId: "branch-main", treasuryId: "treasury-mode-switch", sessionMode: "drawer", active: true }] }
  };
  state = run(state, "shift.open", {
    shiftId: "mode-drawer-1", cashier: "كاشير", branchId: "branch-main", openingCash: 10,
    deviceId: "pos-mode-switch", posTreasuryId: "treasury-mode-switch", openingTreasuryId: "treasury-main"
  }, "mode-drawer-open-1");
  state = run(state, "shift.close", {
    shiftId: "mode-drawer-1", closingCash: 10, settlements: [{ treasuryId: "treasury-main", amount: 4 }]
  }, "mode-drawer-close-1");
  assert.equal(state.cashierShifts[0].drawerCarryForward, 6);

  state.systemSettings.preferences.pos.devices[0].sessionMode = "custody";
  state = run(state, "shift.open", {
    shiftId: "mode-custody-1", cashier: "كاشير", branchId: "branch-main", openingCash: 5,
    deviceId: "pos-mode-switch", posTreasuryId: "treasury-mode-switch", openingTreasuryId: "treasury-main"
  }, "mode-custody-open-1");
  assert.equal(state.cashierShifts[0].deviceMode, "custody");
  state = run(state, "shift.close", {
    shiftId: "mode-custody-1", closingCash: 5, settlements: [{ treasuryId: "treasury-main", amount: 5 }]
  }, "mode-custody-close-1");
  assert.equal(state.cashierShifts[0].drawerCarryForward, undefined);

  state.systemSettings.preferences.pos.devices[0].sessionMode = "drawer";
  state = run(state, "shift.open", {
    shiftId: "mode-drawer-2", cashier: "كاشير", branchId: "branch-main", openingCash: 3,
    deviceId: "pos-mode-switch", posTreasuryId: "treasury-mode-switch", openingTreasuryId: "treasury-main"
  }, "mode-drawer-open-2");
  assert.equal(state.cashierShifts[0].deviceMode, "drawer");
  assert.equal(state.cashierShifts[0].openingCash, 3);
  assert.ok(state.journalEntries.some((entry) => entry.id === "shift-opening:mode-drawer-2"));
});

