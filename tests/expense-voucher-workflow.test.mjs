import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-19T10:00:00.000Z";
const op = (id, type, payload) => ({ id, type, payload, createdAt: at });

function expenseState() {
  const state = createDefaultSnapshot();
  state.balances = [1000, 500, 0];
  state.systemSettings.preferences.accounting = { enableCostCenters: true };
  state.costCenters.push({ id: "cc-admin", code: "CC-01", name: "الإدارة", active: true });
  return state;
}

function balanced(entry) {
  const debit = entry.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = entry.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  assert.equal(debit, credit);
  assert.equal(debit, entry.total);
}

test("expense voucher records the selected expense account, treasury, cost center and attachments", () => {
  const attachment = { name: "receipt.pdf", type: "application/pdf", size: 4, dataUrl: "data:application/pdf;base64,dGVzdA==" };
  const state = applyShopOperation(expenseState(), op("expense-basic", "expense.create", {
    kind: "مصروف", category: "مصروف توصيل", account: 0, accountCode: "5101",
    treasuryId: "treasury-main", amount: 200, taxRate: 0, costCenterId: "cc-admin",
    date: "2026-12-19", payer: "مندوب التوصيل", paymentMethod: "نقدي",
    note: "توصيل شحنة مبيعات", attachments: [attachment], createdBy: "cashier"
  }));
  const expense = state.expenses.find((entry) => entry.id === "expense-basic");
  const journal = state.journalEntries.find((entry) => entry.id === "expense-journal:expense-basic");
  assert.equal(state.balances[0], 800);
  assert.equal(expense.code, "EXP-26-000001");
  assert.equal(expense.accountCode, "5101");
  assert.equal(expense.treasuryId, "treasury-main");
  assert.equal(expense.costCenterId, "cc-admin");
  assert.equal(expense.attachments[0].name, "receipt.pdf");
  assert.equal(expense.total, 200);
  assert.ok(journal.lines.some((line) => line.account === "5101" && line.debit === 200 && line.costCenterId === "cc-admin"));
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.credit === 200));
  balanced(journal);
});

test("taxed expense debits input VAT separately and cancellation restores the cash balance with a reversal journal", () => {
  let state = applyShopOperation(expenseState(), op("expense-taxed", "expense.create", {
    kind: "مصروف", category: "صيانة", account: 0, accountCode: "5101",
    treasuryId: "treasury-main", amount: 200, taxRate: 14, date: "2026-12-19",
    payer: "فني الصيانة", paymentMethod: "نقدي", note: "صيانة جهاز"
  }));
  const original = state.journalEntries.find((entry) => entry.id === "expense-journal:expense-taxed");
  assert.equal(state.balances[0], 772);
  assert.equal(state.expenses[0].taxAmount, 28);
  assert.equal(state.expenses[0].total, 228);
  assert.ok(original.lines.some((line) => line.account === "1180" && line.debit === 28));
  balanced(original);

  state = applyShopOperation(state, op("expense-taxed-cancel", "expense.cancel", {
    expenseId: "expense-taxed", cancelledBy: "manager"
  }));
  const reversal = state.journalEntries.find((entry) => entry.id === "expense-reversal:expense-taxed-cancel");
  assert.equal(state.balances[0], 1000);
  assert.equal(state.exp, 0);
  assert.ok(state.expenses[0].cancelledAt);
  assert.equal(state.expenses[0].cancelledBy, "manager");
  assert.equal(reversal.reversalOf, original.id);
  assert.deepEqual(reversal.lines.map((line) => [line.account, line.debit, line.credit]), original.lines.map((line) => [line.account, line.credit, line.debit]));
  balanced(reversal);
  assert.throws(() => applyShopOperation(state, op("expense-cancel-again", "expense.cancel", {
    expenseId: "expense-taxed"
  })), /تم إلغاؤها بالفعل/);
});

test("expense creation rejects missing treasury, non-expense accounts, insufficient balance and closed periods", () => {
  const base = expenseState();
  const valid = {
    kind: "مصروف", category: "اختبار", account: 0, accountCode: "5101",
    treasuryId: "treasury-main", amount: 50, taxRate: 0, date: "2026-12-19"
  };
  assert.throws(() => applyShopOperation(base, op("expense-no-treasury", "expense.create", { ...valid, treasuryId: "" })), /تحديد خزينة/);
  assert.throws(() => applyShopOperation(base, op("expense-bad-account", "expense.create", { ...valid, accountCode: "1101" })), /حساب مصروف فرعي/);
  assert.throws(() => applyShopOperation(base, op("expense-no-balance", "expense.create", { ...valid, amount: 2000 })), /الرصيد لا يكفي/);
  const closed = expenseState();
  closed.accountingPeriods.push({ id: "period-closed", name: "ديسمبر", date: "2026-12-19", closedAt: at });
  assert.throws(() => applyShopOperation(closed, op("expense-closed-period", "expense.create", valid)), /فترة محاسبية مغلقة/);
});


test("expense cancellation records the cash ledger reversal on the cancellation date", () => {
  let state = applyShopOperation(expenseState(), op("expense-date-check", "expense.create", {
    kind: "مصروف", category: "اختبار تاريخ العكس", account: 0, accountCode: "5101",
    treasuryId: "treasury-main", amount: 20, taxRate: 0, date: "2026-12-18"
  }));
  state = applyShopOperation(state, op("expense-date-check-cancel", "expense.cancel", {
    expenseId: "expense-date-check", cancelledBy: "manager"
  }));
  assert.equal(state.ledger.find((entry) => entry.id === "expense-date-check-ledger-0").date, "2026-12-18");
  assert.equal(state.ledger.find((entry) => entry.id === "expense-date-check-cancel-ledger-0").date, "2026-12-19");
});


test("general financial receipts can post to any active leaf account and use a receiving treasury", () => {
  let state = expenseState();
  state = applyShopOperation(state, op("general-receipt", "expense.create", {
    kind: "إيراد", category: "تحصيل عام", account: 0, accountCode: "5101",
    generalAccountSelection: true, treasuryId: "treasury-main",
    amount: 75, date: "2026-12-19", paymentMethod: "نقدي", note: "تحصيل على حساب مصروفات"
  }));
  const receipt = state.expenses.find((entry) => entry.id === "general-receipt");
  const journal = state.journalEntries.find((entry) => entry.id === "expense-journal:general-receipt");
  assert.equal(state.balances[0], 1075);
  assert.equal(receipt.accountCode, "5101");
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.debit === 75));
  assert.ok(journal.lines.some((line) => line.account === "5101" && line.credit === 75));
  balanced(journal);
  state = applyShopOperation(state, op("general-receipt-cancel", "expense.cancel", {
    expenseId: "general-receipt", cancelledBy: "manager"
  }));
  assert.equal(state.balances[0], 1000);
  const reversal = state.journalEntries.find((entry) => entry.id === "expense-reversal:general-receipt-cancel");
  balanced(reversal);
});

test("supplier payment preserves the selected payment method and linked treasury in its journal", () => {
  const state = expenseState();
  state.parties.push({ id: "supplier-voucher-1", n: "مورد اختبار", c: 0, bal: 0, phone: "", address: "", branchId: "branch-main" });
  state.systemSettings.preferences.paymentMethods = [
    { id: "supplier-cash-method", name: "نقدي الخزنة الرئيسية", accountType: "الخزائن النقدية", treasuryId: "treasury-main" }
  ];
  const saved = applyShopOperation(state, op("supplier-voucher", "voucher.create", {
    voucher: {
      id: "supplier-voucher", code: "26-2-000001", type: "صرف لمورد",
      partyId: "supplier-voucher-1", branchId: "branch-main", parts: [125, 0, 0],
      paymentLines: [{
        account: 0, amount: 125, paymentMethodId: "supplier-cash-method",
        methodName: "نقدي الخزنة الرئيسية", treasuryId: "treasury-main",
        treasuryName: "الخزنة الرئيسية"
      }],
      paymentMethodId: "supplier-cash-method", methodName: "نقدي الخزنة الرئيسية",
      treasuryId: "treasury-main", treasuryName: "الخزنة الرئيسية",
      date: "2026-12-19", note: "سداد مورد"
    }
  }));
  const voucher = saved.vouchers.find((entry) => entry.id === "supplier-voucher");
  const journal = saved.journalEntries.find((entry) => entry.id === "voucher-journal:supplier-voucher");
  assert.equal(voucher.code, "26-2-000001");
  assert.equal(voucher.paymentLines[0].treasuryId, "treasury-main");
  assert.equal(voucher.methodName, "نقدي الخزنة الرئيسية");
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.credit === 125));
  balanced(journal);
});


test("general financial disbursements may select any active leaf account outside expense groups", () => {
  const state = expenseState();
  const saved = applyShopOperation(state, op("general-disbursement", "expense.create", {
    kind: "مصروف", category: "تسوية حساب", account: 0, accountCode: "1202",
    generalAccountSelection: true, treasuryId: "treasury-main",
    amount: 40, taxRate: 0, date: "2026-12-19",
    payer: "الإدارة", paymentMethod: "نقدي", note: "تسوية على حساب العملاء"
  }));
  const journal = saved.journalEntries.find((entry) => entry.id === "expense-journal:general-disbursement");
  assert.equal(saved.balances[0], 960);
  assert.equal(saved.expenses[0].accountCode, "1202");
  assert.ok(journal.lines.some((line) => line.account === "1202" && line.debit === 40));
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.credit === 40));
  balanced(journal);
});


test("supplier receipt voucher increases the treasury and supplier balance with a balanced journal", () => {
  let state = expenseState();
  state.parties.push({ id: "supplier-receipt-1", n: "مورد مرتجع", c: 0, bal: 0, phone: "", branchId: "branch-main" });
  state.systemSettings.preferences.paymentMethods = [
    { id: "supplier-receipt-method", name: "نقدي الخزنة الرئيسية", accountType: "الخزائن النقدية", treasuryId: "treasury-main" }
  ];
  state = applyShopOperation(state, op("supplier-receipt", "voucher.create", {
    voucher: {
      id: "supplier-receipt", code: "26-2-000002", type: "قبض من مورد",
      partyId: "supplier-receipt-1", branchId: "branch-main", parts: [50, 0, 0],
      paymentLines: [{
        account: 0, amount: 50, paymentMethodId: "supplier-receipt-method",
        methodName: "نقدي الخزنة الرئيسية", treasuryId: "treasury-main",
        treasuryName: "الخزنة الرئيسية"
      }],
      paymentMethodId: "supplier-receipt-method", methodName: "نقدي الخزنة الرئيسية",
      treasuryId: "treasury-main", treasuryName: "الخزنة الرئيسية",
      date: "2026-12-19", note: "مبلغ مسترد من المورد"
    }
  }));
  const journal = state.journalEntries.find((entry) => entry.id === "voucher-journal:supplier-receipt");
  assert.equal(state.balances[0], 1050);
  assert.equal(state.parties.find((entry) => entry.id === "supplier-receipt-1").bal, 50);
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.debit === 50));
  assert.ok(journal.lines.some((line) => line.account === "2101" && line.credit === 50));
  balanced(journal);
  state = applyShopOperation(state, op("supplier-receipt-cancel", "voucher.cancel", {
    voucherId: "supplier-receipt", cancelledBy: "manager"
  }));
  assert.equal(state.balances[0], 1000);
  assert.equal(state.parties.find((entry) => entry.id === "supplier-receipt-1").bal, 0);
  balanced(state.journalEntries.find((entry) => entry.id === "voucher-reversal:supplier-receipt-cancel"));
});


test("wallet treasury posts expenses to the wallet balance and its dedicated ledger account", () => {
  let state = expenseState();
  state.balances[2] = 200;
  state = applyShopOperation(state, op("wallet-treasury-create", "finance.treasury.save", {
    treasury: {
      id: "wallet-main", name: "المحفظة الإلكترونية", code: "1103",
      type: "wallet", category: "wallet", branchId: "branch-main",
      receive: true, issue: true, active: true
    }
  }));
  state = applyShopOperation(state, op("wallet-expense", "expense.create", {
    kind: "مصروف", category: "رسوم محفظة", account: 2, accountCode: "5101",
    treasuryId: "wallet-main", amount: 35, taxRate: 0,
    date: "2026-12-19", payer: "الإدارة", paymentMethod: "محفظة إلكترونية"
  }));
  const journal = state.journalEntries.find((entry) => entry.id === "expense-journal:wallet-expense");
  assert.equal(state.balances[2], 165);
  assert.equal(state.expenses[0].treasuryId, "wallet-main");
  assert.ok(journal.lines.some((line) => line.account === "1103" && line.credit === 35));
  assert.ok(journal.lines.some((line) => line.account === "5101" && line.debit === 35));
  balanced(journal);
});
