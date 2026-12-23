import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-19T10:00:00.000Z";
const op = (id, type, payload) => ({ id, type, payload, createdAt: at });

function seededState() {
  let state = createDefaultSnapshot();
  state.balances = [1000, 500, 0];
  state.systemSettings.preferences.accounting = { enableCostCenters: true };
  state.costCenters.push(
    { id: "cc-projects", code: "CC-01", name: "مشاريع الرياض", active: true },
    { id: "cc-villa", code: "CC-02", name: "فيلا الشفاء", parentId: "cc-projects", active: true },
    { id: "cc-admin", code: "CC-03", name: "الإدارة", active: true }
  );
  return state;
}

function seedItem(state) {
  return applyShopOperation(state, op("cc-item-seed", "item.save", {
    item: {
      id: "cc-test-item", code: "CC-ITEM-1", n: "صنف اختبار مراكز التكلفة",
      bar: "622000000111", cat: "اختبار", unit: "قطعة",
      cost: 10, price: 20, min: 0, stock: { "branch-main": 20 }
    }
  }));
}

function split() {
  return [
    { costCenterId: "cc-villa", percentage: 50 },
    { costCenterId: "cc-admin", percentage: 50 }
  ];
}

test("cost centers support main and sub centers, reject cycles, and protect parents", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences.accounting = { enableCostCenters: true };
  state = applyShopOperation(state, op("cc-create-main", "finance.center.save", {
    center: { id: "cc-main", name: "مشاريع الرياض", active: true }
  }));
  state = applyShopOperation(state, op("cc-create-sub", "finance.center.save", {
    center: { id: "cc-sub", name: "فيلا الشفاء", parentId: "cc-main", active: true }
  }));
  assert.equal(state.costCenters.find((center) => center.id === "cc-main")?.code, "CC-0001");
  assert.equal(state.costCenters.find((center) => center.id === "cc-sub")?.code, "CC-0002");
  assert.equal(state.costCenters.find((center) => center.id === "cc-sub")?.parentId, "cc-main");
  assert.throws(() => applyShopOperation(state, op("cc-parent-cycle", "finance.center.save", {
    center: { ...state.costCenters.find((center) => center.id === "cc-main"), parentId: "cc-sub" }
  })), /لا يمكن وضع مركز التكلفة داخل أحد مراكزه التابعة/);
  assert.throws(() => applyShopOperation(state, op("cc-delete-main", "finance.center.delete", {
    centerId: "cc-main"
  })), /له مراكز فرعية/);
  assert.throws(() => applyShopOperation(state, op("cc-disable-main", "finance.center.save", {
    center: { ...state.costCenters.find((center) => center.id === "cc-main"), active: false }
  })), /أوقف جميع مراكز التكلفة الفرعية/);
});

test("invoice journals preserve percentage allocations on sales and linked returns", () => {
  let state = seedItem(seededState());
  const invoice = {
    id: "cc-sale", code: "CC-SALE-001", name: "المبيعات",
    partyId: "party-cash", branchId: "branch-main",
    cart: [{ itemId: "cc-test-item", q: 1, p: 20, cost: 10 }],
    disc: 0, total: 20, refId: null, sellerId: null, pay: 0,
    costCenterAllocations: split(),
    date: "2026-12-19", hour: 12, createdAt: at
  };
  state = applyShopOperation(state, op("cc-sale-create", "invoice.create", { invoice }));
  const saleJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === invoice.id);
  assert.ok(saleJournal);
  assert.equal(saleJournal.branchId, "branch-main");
  assert.ok(saleJournal.lines.length >= 2);
  for (const line of saleJournal.lines) {
    assert.deepEqual(line.costCenterAllocations, split());
  }

  const returned = {
    ...invoice, id: "cc-sale-return", code: "CC-RETURN-001",
    name: "مرتجع مبيعات", refId: invoice.id, reason: "اختبار ربط المرتجع",
    costCenterAllocations: undefined
  };
  state = applyShopOperation(state, op("cc-return-create", "invoice.create", { invoice: returned }));
  const returnJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === returned.id);
  assert.ok(returnJournal);
  for (const line of returnJournal.lines) {
    assert.deepEqual(line.costCenterAllocations, split());
  }
});

test("invoices reject allocations that do not total 100 percent", () => {
  const state = seedItem(seededState());
  const invoice = {
    id: "cc-invalid-sale", code: "CC-SALE-INVALID", name: "المبيعات",
    partyId: "party-cash", branchId: "branch-main",
    cart: [{ itemId: "cc-test-item", q: 1, p: 20, cost: 10 }],
    disc: 0, total: 20, refId: null, sellerId: null, pay: 0,
    costCenterAllocations: [
      { costCenterId: "cc-villa", percentage: 50 },
      { costCenterId: "cc-admin", percentage: 30 }
    ],
    date: "2026-12-19", hour: 12, createdAt: at
  };
  assert.throws(() => applyShopOperation(state, op("cc-invalid-sale-create", "invoice.create", { invoice })), /إجمالي نسب تحميل مراكز التكلفة 100%/);
});

test("expenses retain split cost center percentages in saved expense and every journal line", () => {
  const state = seededState();
  const saved = applyShopOperation(state, op("cc-expense-create", "expense.create", {
    kind: "مصروف", category: "مصروف مشروع", account: 0, accountCode: "5101",
    treasuryId: "treasury-main", amount: 100, taxRate: 0,
    costCenterAllocations: split(),
    date: "2026-12-19", payer: "الإدارة", paymentMethod: "نقدي", note: "تكلفة مشروع"
  }));
  const expense = saved.expenses.find((entry) => entry.id === "cc-expense-create");
  const journal = saved.journalEntries.find((entry) => entry.id === "expense-journal:cc-expense-create");
  assert.equal(expense?.branchId, "branch-main");
  assert.deepEqual(expense?.costCenterAllocations, split());
  assert.ok(journal);
  for (const line of journal.lines) assert.deepEqual(line.costCenterAllocations, split());
  const debit = journal.lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = journal.lines.reduce((sum, line) => sum + line.credit, 0);
  assert.equal(debit, credit);
});

test("manual journals keep branch and validate percentage allocations per line", () => {
  const state = seededState();
  const lines = [
    { account: "5101", note: "مصروف مشروع", debit: 100, credit: 0, costCenterAllocations: split() },
    { account: "1101", note: "الخزنة", debit: 0, credit: 100, costCenterAllocations: split() }
  ];
  const saved = applyShopOperation(state, op("cc-manual-journal", "finance.entry.save", {
    entry: { id: "cc-manual-entry", no: "CC-JE-001", date: "2026-12-19", branchId: "branch-main", description: "قيد مشروع", source: "يدوي", lines, total: 100, status: "تمت", createdAt: at }
  }));
  const journal = saved.journalEntries.find((entry) => entry.id === "cc-manual-entry");
  assert.equal(journal?.branchId, "branch-main");
  assert.deepEqual(journal?.lines[0].costCenterAllocations, split());

  assert.throws(() => applyShopOperation(state, op("cc-manual-invalid", "finance.entry.save", {
    entry: { id: "cc-manual-invalid-entry", no: "CC-JE-002", date: "2026-12-19", branchId: "branch-main", description: "قيد غير صحيح", source: "يدوي", lines: [
      { account: "5101", note: "مصروف", debit: 100, credit: 0, costCenterAllocations: [{ costCenterId: "cc-villa", percentage: 70 }] },
      { account: "1101", note: "خزنة", debit: 0, credit: 100 }
    ], total: 100, status: "تمت", createdAt: at }
  })), /إجمالي نسب تحميل مراكز التكلفة 100%/);
});
