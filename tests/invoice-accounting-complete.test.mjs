import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const createdAt = "2026-12-15T10:00:00.000Z";
const run = (state, type, payload, id) => applyShopOperation(state, {
  id, type, payload, createdAt
});

function seededState() {
  let state = createDefaultSnapshot();
  state = run(state, "item.save", {
    item: {
      id: "all-invoice-types-item",
      code: "INV-ALL-1",
      n: "صنف اختبار جميع الفواتير",
      bar: "622000000002",
      cat: "اختبار",
      unit: "قطعة",
      cost: 10,
      price: 20,
      min: 0,
      stock: { "branch-main": 10 }
    }
  }, "seed-all-invoice-types");
  state.balances[0] = 100;
  return state;
}

function makeInvoice(overrides = {}) {
  return {
    id: "all-types-sale",
    code: "ALL-SALE-001",
    name: "المبيعات",
    partyId: "party-cash",
    branchId: "branch-main",
    cart: [{ itemId: "all-invoice-types-item", q: 1, p: 20, cost: 9999 }],
    disc: 0,
    total: 20,
    refId: null,
    sellerId: null,
    pay: 0,
    date: "2026-12-15",
    hour: 12,
    createdAt,
    ...overrides
  };
}

function assertBalanced(entry) {
  assert.ok(entry, "invoice journal must exist");
  const debit = entry.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = entry.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  assert.equal(debit, credit, "invoice journal debits and credits must balance");
  assert.ok(debit > 0);
  assert.equal(entry.status, "تمت");
}

test("sales, purchases and both return types create balanced linked journals", () => {
  let state = seededState();

  state = run(state, "invoice.create", { invoice: makeInvoice() }, "all-types-create-sale");
  const saleJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === "all-types-sale");
  assertBalanced(saleJournal);
  assert.equal(saleJournal.lines.find((line) => line.account === "4101").credit, 20);
  assert.equal(saleJournal.lines.find((line) => line.account === "5201").debit, 10);
  assert.equal(saleJournal.lines.find((line) => line.account === "1201").credit, 10);

  state = run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "all-types-sales-return",
      code: "ALL-RETURN-S-001",
      name: "مرتجع مبيعات",
      refId: "all-types-sale",
      reason: "مرتجع اختبار"
    })
  }, "all-types-create-sales-return");
  const salesReturnJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === "all-types-sales-return");
  assertBalanced(salesReturnJournal);
  assert.equal(salesReturnJournal.lines.find((line) => line.account === "4102").debit, 20);
  assert.equal(salesReturnJournal.lines.find((line) => line.account === "1201").debit, 10);
  assert.equal(salesReturnJournal.lines.find((line) => line.account === "5201").credit, 10);

  state = run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "all-types-purchase",
      code: "ALL-PURCHASE-001",
      name: "المشتريات",
      partyId: "party-supplier-cash"
    })
  }, "all-types-create-purchase");
  const purchaseJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === "all-types-purchase");
  assertBalanced(purchaseJournal);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "1201").debit, 20);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "1101").credit, 20);

  state = run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "all-types-purchase-return",
      code: "ALL-RETURN-P-001",
      name: "مرتجع مشتريات",
      partyId: "party-supplier-cash",
      refId: "all-types-purchase",
      reason: "مرتجع للمورد"
    })
  }, "all-types-create-purchase-return");
  const purchaseReturnJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === "all-types-purchase-return");
  assertBalanced(purchaseReturnJournal);
  assert.equal(purchaseReturnJournal.lines.find((line) => line.account === "1101").debit, 20);
  assert.equal(purchaseReturnJournal.lines.find((line) => line.account === "1201").credit, 20);

  assert.equal(state.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"], 10);
  assert.equal(state.balances[0], 100);
});

test("sales returns refund each original payment method and reverse the same cash and bank balances", () => {
  let state = seededState();
  state.balances[1] = 100;
  const sale = makeInvoice({
    id: "split-refund-sale",
    code: "SPLIT-REFUND-SALE",
    total: 20,
    pay: 0,
    paymentParts: [
      { account: 0, amount: 10, methodName: "نقدي" },
      { account: 1, amount: 10, methodName: "شبكة" }
    ]
  });
  state = run(state, "invoice.create", { invoice: sale }, "split-refund-sale-create");
  assert.equal(state.balances[0], 110);
  assert.equal(state.balances[1], 110);

  const returned = makeInvoice({
    id: "split-refund-return",
    code: "SPLIT-REFUND-RETURN",
    name: "مرتجع مبيعات",
    refId: sale.id,
    total: 20,
    pay: 0,
    paymentParts: [
      { account: 0, amount: 10, methodName: "نقدي" },
      { account: 1, amount: 10, methodName: "شبكة" }
    ],
    returnDueOffset: 0,
    reason: "رد المبلغ إلى وسائل الدفع الأصلية"
  });
  state = run(state, "invoice.create", { invoice: returned }, "split-refund-return-create");
  assert.equal(state.balances[0], 100);
  assert.equal(state.balances[1], 100);
  const journal = state.journalEntries.find((entry) => entry.sourceDocumentId === returned.id);
  assertBalanced(journal);
  assert.equal(journal.lines.find((line) => line.account === "1101").credit, 10);
  assert.equal(journal.lines.find((line) => line.account === "1102").credit, 10);
});

test("invoice stock is held for warehouse approval and cancellation reverses only the approved quantity", () => {
  let state = seededState();
  state.users.push({ id: "invoice-storekeeper", n: "أمين", user: "keeper", branchId: "branch-main", phone: "", email: "", role: "أمين" });
  state = run(state, "branch.save", { branch: { ...state.branches[0], issueApproval: true, storekeeperIds: ["invoice-storekeeper"] } }, "invoice-warehouse-settings");
  state = run(state, "invoice.create", { invoice: makeInvoice({ id: "warehouse-sale", code: "WH-SALE-1", cart: [{ itemId: "all-invoice-types-item", q: 2, p: 20, cost: 10 }] }) }, "warehouse-sale-create");
  assert.equal(state.items.find(item => item.id === "all-invoice-types-item").stock["branch-main"], 10);
  const request = state.stockRequests.find(row => row.sourceDocumentId === "warehouse-sale");
  assert.ok(request);
  assert.equal(request.status, "في انتظار الإذن");
  state = run(state, "stock.request.approve", { requestId: request.id, decidedBy: "keeper", approvedQuantities: [1] }, "warehouse-sale-approve-half");
  assert.equal(state.items.find(item => item.id === "all-invoice-types-item").stock["branch-main"], 9);
  assert.equal(state.stockRequests.find(row => row.id === request.id).status, "تمت الموافقة جزئياً");
  state = run(state, "invoice.cancel", { invoiceId: "warehouse-sale", cancelledBy: "admin", reason: "اختبار عكس الكمية المعتمدة" }, "warehouse-sale-cancel");
  assert.equal(state.items.find(item => item.id === "all-invoice-types-item").stock["branch-main"], 10);
  assert.equal(state.stockRequests.find(row => row.id === request.id).status, "مرفوضة");
});


test("sales invoice creates a linked completed delivery note and cancellation reverses it through the source invoice", () => {
  let state = seededState();
  const invoice = makeInvoice({
    id: "delivery-note-sale",
    code: "INV-DN-000001",
    total: 40,
    pay: 0,
    createdBy: "محمد حسن",
    cart: [{ itemId: "all-invoice-types-item", q: 2, p: 20, cost: 9999 }]
  });
  state = run(state, "invoice.create", { invoice }, "delivery-note-invoice-create");

  const stockNote = state.stockRequests.find((request) => request.sourceDocumentId === invoice.id);
  assert.ok(stockNote, "every invoice-posted stock movement has a separate stock voucher");
  assert.equal(stockNote.type, "صرف");
  assert.equal(stockNote.status, "تمت");
  assert.equal(stockNote.source, "INV-DN-000001 · المبيعات");
  assert.equal(stockNote.journalEntryId, "invoice-journal:" + invoice.id);
  assert.match(stockNote.code, /^26-1-\d{6}$/);
  assert.equal(stockNote.lines[0].quantity, 2);
  assert.equal(stockNote.lines[0].approvedQuantity, 2);
  assert.equal(stockNote.lines[0].unit, "قطعة");
  assert.equal(stockNote.requestedBy, "محمد حسن");
  assert.equal(stockNote.decidedBy, "محمد حسن");
  assert.equal(state.stockLog.find((movement) => movement.sourceDocumentId === invoice.id).quantity, -2);
  assert.throws(
    () => run(state, "stock.request.reject", { requestId: stockNote.id, decidedBy: "admin", note: "محاولة تغيير السند" }, "delivery-note-direct-reject"),
    /الإذن غير موجود أو تمت معالجته/
  );

  state = run(state, "invoice.cancel", {
    invoiceId: invoice.id,
    cancelledBy: "admin",
    reason: "تصحيح الفاتورة المصدر"
  }, "delivery-note-source-cancel");
  const cancelledNote = state.stockRequests.find((request) => request.id === stockNote.id);
  assert.equal(cancelledNote.status, "ملغاة");
  assert.equal(cancelledNote.cancelledBy, "admin");
  assert.equal(state.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"], 10);
  assert.ok(state.stockLog.some((movement) => movement.sourceDocumentId === invoice.id && movement.type.startsWith("إلغاء:")));
});

test("split invoice payment applies the customer credit limit to only the unpaid balance", () => {
  let state = seededState();
  state = run(state, "party.save", {
    party: {
      id: "party-cash",
      n: "عميل نقدي",
      phone: "",
      c: 1,
      branchId: "branch-main",
      creditLimit: 15
    }
  }, "all-types-set-credit-limit");

  const source = state;
  assert.throws(() => run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "split-over-limit",
      code: "ALL-SPLIT-001",
      pay: -1,
      paymentParts: [{ account: 0, amount: 4 }]
    })
  }, "all-types-split-over-limit"), /حد ائتمان العميل/);
  assert.equal(source.balances[0], 100);
  assert.equal(source.parties.find((party) => party.id === "party-cash").bal, 0);
  assert.equal(source.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"], 10);

  state = run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "split-within-limit",
      code: "ALL-SPLIT-002",
      pay: -1,
      paymentParts: [{ account: 0, amount: 5 }]
    })
  }, "all-types-split-within-limit");

  const party = state.parties.find((entry) => entry.id === "party-cash");
  const journal = state.journalEntries.find((entry) => entry.sourceDocumentId === "split-within-limit");
  assert.equal(party.bal, 15);
  assert.equal(state.balances[0], 105);
  assertBalanced(journal);
  assert.equal(journal.lines.find((line) => line.account === "1101").debit, 5);
  assert.equal(journal.lines.find((line) => line.account === "1202").debit, 15);
});


test("credit purchase invoice receives stock once and supplier bank payment settles the linked balance", () => {
  let state = seededState();
  state.balances[1] = 100;
  const beforeStock = state.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"];

  state = run(state, "invoice.create", {
    invoice: makeInvoice({
      id: "all-types-credit-purchase",
      code: "ALL-PURCHASE-CREDIT-001",
      name: "المشتريات",
      partyId: "party-supplier-cash",
      pay: -1
    })
  }, "all-types-create-credit-purchase");

  const supplier = state.parties.find((party) => party.id === "party-supplier-cash");
  const purchase = state.docs.find((doc) => doc.id === "all-types-credit-purchase");
  const purchaseJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === purchase.id);
  assert.equal(state.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"], beforeStock + 1);
  assert.equal(supplier.bal, 20);
  assert.equal(purchase.paidAmount || 0, 0);
  assertBalanced(purchaseJournal);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "1201").debit, 20);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "2101").credit, 20);

  state = run(state, "voucher.create", {
    voucher: {
      id: "all-types-supplier-payment",
      type: "صرف لمورد",
      partyId: "party-supplier-cash",
      parts: [0, 20, 0],
      note: "تحويل بنكي على فاتورة الشراء",
      date: "2026-12-15",
      allocations: [{ invoiceId: purchase.id, amount: 20 }]
    }
  }, "all-types-pay-credit-purchase");

  const paidPurchase = state.docs.find((doc) => doc.id === purchase.id);
  const paymentJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === "all-types-supplier-payment");
  assert.equal(paidPurchase.paidAmount, 20);
  assert.equal(state.parties.find((party) => party.id === "party-supplier-cash").bal, 0);
  assert.equal(state.balances[1], 80);
  assert.equal(state.items.find((item) => item.id === "all-invoice-types-item").stock["branch-main"], beforeStock + 1);
  assertBalanced(paymentJournal);
});


test("commercial supplier purchase cycle starts with zero stock, receives once, and settles in installments", () => {
  let state = seededState();
  state.balances[1] = 100;
  const itemId = "commercial-purchase-flow-item";
  const supplierId = "commercial-purchase-flow-supplier";

  state = run(state, "party.save", {
    party: {
      id: supplierId,
      n: "مؤسسة البدر التجارية",
      phone: "",
      c: 0,
      kind: "تجاري",
      bal: 0,
      branchId: "branch-main"
    }
  }, "commercial-purchase-create-supplier");

  state = run(state, "item.save", {
    item: {
      id: itemId,
      code: "PUR-FLOW-001",
      n: "إكسسوار لابتوب",
      bar: "622000000099",
      cat: "إكسسوارات",
      unit: "قطعة",
      cost: 20,
      price: 40,
      min: 0,
      stock: { "branch-main": 0 },
      kind: "stock"
    }
  }, "commercial-purchase-create-item");

  assert.equal(state.parties.find((party) => party.id === supplierId).kind, "تجاري");
  assert.equal(state.items.find((item) => item.id === itemId).stock["branch-main"], 0);

  const invoice = makeInvoice({
    id: "commercial-credit-purchase",
    code: "PUR-FLOW-INV-001",
    name: "المشتريات",
    partyId: supplierId,
    branchId: "branch-main",
    cart: [{ itemId, q: 2, p: 20, cost: 20, unit: "قطعة" }],
    total: 40,
    pay: -1,
    paidAmount: 0,
    dueDate: "2026-12-25"
  });
  state = run(state, "invoice.create", { invoice }, "commercial-purchase-issue-credit-invoice");

  const savedInvoice = state.docs.find((doc) => doc.id === invoice.id);
  const receiptNote = state.stockRequests.find((request) => request.sourceDocumentId === invoice.id);
  const purchaseJournal = state.journalEntries.find((entry) => entry.sourceDocumentId === invoice.id);
  assert.ok(savedInvoice);
  assert.equal(savedInvoice.pay, -1);
  assert.equal(savedInvoice.paidAmount, 0);
  assert.equal(state.parties.find((party) => party.id === supplierId).bal, 40);
  assert.equal(state.items.find((item) => item.id === itemId).stock["branch-main"], 2);
  assert.ok(receiptNote, "purchase invoice must create a linked receipt voucher");
  assert.equal(receiptNote.type, "استلام");
  assert.equal(receiptNote.status, "تمت");
  assert.equal(receiptNote.lines[0].quantity, 2);
  assert.equal(state.stockLog.filter((movement) => movement.sourceDocumentId === invoice.id).reduce((sum, movement) => sum + movement.quantity, 0), 2);
  assertBalanced(purchaseJournal);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "1201").debit, 40);
  assert.equal(purchaseJournal.lines.find((line) => line.account === "2101").credit, 40);

  state = run(state, "voucher.create", {
    voucher: {
      id: "commercial-purchase-payment-1",
      type: "صرف لمورد",
      partyId: supplierId,
      parts: [15, 0, 0],
      note: "دفعة أولى من فاتورة الشراء",
      date: "2026-12-15",
      allocations: [{ invoiceId: invoice.id, amount: 15 }]
    }
  }, "commercial-purchase-pay-part-1");

  assert.equal(state.docs.find((doc) => doc.id === invoice.id).paidAmount, 15);
  assert.equal(state.parties.find((party) => party.id === supplierId).bal, 25);
  assert.equal(state.balances[0], 85);
  assert.equal(state.items.find((item) => item.id === itemId).stock["branch-main"], 2);

  state = run(state, "voucher.create", {
    voucher: {
      id: "commercial-purchase-payment-2",
      type: "صرف لمورد",
      partyId: supplierId,
      parts: [0, 25, 0],
      note: "تسوية باقي فاتورة الشراء",
      date: "2026-12-15",
      allocations: [{ invoiceId: invoice.id, amount: 25 }]
    }
  }, "commercial-purchase-pay-part-2");

  const settledInvoice = state.docs.find((doc) => doc.id === invoice.id);
  assert.equal(settledInvoice.paidAmount, 40);
  assert.equal(state.parties.find((party) => party.id === supplierId).bal, 0);
  assert.equal(state.balances[0], 85);
  assert.equal(state.balances[1], 75);
  assert.equal(state.items.find((item) => item.id === itemId).stock["branch-main"], 2);
  assert.equal(state.stockLog.filter((movement) => movement.sourceDocumentId === invoice.id).length, 1);
  assertBalanced(state.journalEntries.find((entry) => entry.sourceDocumentId === "commercial-purchase-payment-1"));
  assertBalanced(state.journalEntries.find((entry) => entry.sourceDocumentId === "commercial-purchase-payment-2"));
});


test("invoice issue records distinct configured bank treasuries and charges the final tax-inclusive total", () => {
  let state = seededState();
  state.financeAccounts.push({ code: "110201", name: "الحساب البنكي الرئيسي", parent: "1102", active: true });
  state.financeAccounts.push({ code: "110202", name: "بنك الراجحي", parent: "1102", active: true });
  state.treasuries.push({
    id: "invoice-bank-main",
    name: "الحساب البنكي الرئيسي",
    code: "110201",
    type: "bank",
    branchId: "branch-main",
    receive: true,
    issue: true,
    active: true
  });
  state.treasuries.push({
    id: "invoice-bank-rajhi",
    name: "بنك الراجحي",
    code: "110202",
    type: "bank",
    branchId: "branch-main",
    receive: true,
    issue: true,
    active: true
  });
  state.systemSettings.preferences.taxRates = [
    { id: "invoice-vat-15", name: "ضريبة القيمة المضافة 15%", rate: 15, included: false }
  ];
  state.systemSettings.preferences.paymentMethods = [
    { id: "invoice-main-bank", name: "تحويل بنكي رئيسي", accountType: "الحسابات البنكية", treasuryId: "invoice-bank-main" },
    { id: "invoice-rajhi-bank", name: "بنك الراجحي", accountType: "الحسابات البنكية", treasuryId: "invoice-bank-rajhi" }
  ];

  const invoice = makeInvoice({
    id: "two-bank-methods-taxed-sale",
    code: "ALL-TAXED-BANK-001",
    total: 23,
    pay: 1,
    cart: [{
      itemId: "all-invoice-types-item",
      q: 1,
      p: 20,
      cost: 10,
      taxId: "invoice-vat-15",
      taxRate: 15,
      taxIncluded: false
    }],
    taxAmount: 3,
    taxIncludedAmount: 0,
    invoiceDiscountAmount: 0,
    paidAmount: 23,
    paymentParts: [
      {
        account: 1,
        amount: 11.5,
        paymentMethodId: "invoice-main-bank",
        methodName: "تحويل بنكي رئيسي",
        treasuryId: "invoice-bank-main",
        treasuryName: "الحساب البنكي الرئيسي"
      },
      {
        account: 1,
        amount: 11.5,
        paymentMethodId: "invoice-rajhi-bank",
        methodName: "بنك الراجحي",
        treasuryId: "invoice-bank-rajhi",
        treasuryName: "بنك الراجحي"
      }
    ]
  });

  state = run(state, "invoice.create", { invoice }, "two-bank-taxed-invoice-create");
  const saved = state.docs.find((doc) => doc.id === invoice.id);
  const journal = state.journalEntries.find((entry) => entry.sourceDocumentId === invoice.id);
  assert.equal(saved.total, 23);
  assert.equal(saved.taxAmount, 3);
  assert.equal(saved.paymentParts[0].treasuryId, "invoice-bank-main");
  assert.equal(saved.paymentParts[1].treasuryId, "invoice-bank-rajhi");
  assert.equal(state.balances[1], 23);
  assert.equal(journal.lines.find((line) => line.account === "110201").debit, 11.5);
  assert.equal(journal.lines.find((line) => line.account === "110202").debit, 11.5);
  assert.equal(journal.lines.find((line) => line.account === "2201").credit, 3);
  assertBalanced(journal);
});


test("complete credit-purchase, cash-sale and supplier-settlement cycle reconciles to a 400 profit", () => {
  let state = createDefaultSnapshot();
  state = run(state, "item.save", {
    item: {
      id: "accounting-cycle-item",
      code: "ACCT-CYCLE-001",
      n: "صنف دورة محاسبية",
      bar: "622000000077",
      cat: "اختبار محاسبي",
      unit: "قطعة",
      cost: 600,
      price: 1000,
      min: 0,
      stock: { "branch-main": 0 },
      kind: "stock"
    }
  }, "accounting-cycle-item-create");

  const purchase = makeInvoice({
    id: "accounting-cycle-purchase",
    code: "ACCT-CYCLE-PUR-001",
    name: "المشتريات",
    partyId: "party-supplier-cash",
    total: 600,
    pay: -1,
    paidAmount: 0,
    cart: [{ itemId: "accounting-cycle-item", q: 1, p: 600, cost: 600 }]
  });
  state = run(state, "invoice.create", { invoice: purchase }, "accounting-cycle-purchase-create");

  const sale = makeInvoice({
    id: "accounting-cycle-sale",
    code: "ACCT-CYCLE-SALE-001",
    total: 1000,
    pay: 0,
    cart: [{ itemId: "accounting-cycle-item", q: 1, p: 1000, cost: 600 }]
  });
  state = run(state, "invoice.create", { invoice: sale }, "accounting-cycle-sale-create");

  state = run(state, "voucher.create", {
    voucher: {
      id: "accounting-cycle-supplier-payment",
      type: "صرف لمورد",
      partyId: "party-supplier-cash",
      parts: [600, 0, 0],
      note: "سداد كامل فاتورة الشراء",
      date: "2026-12-15",
      allocations: [{ invoiceId: purchase.id, amount: 600 }]
    }
  }, "accounting-cycle-supplier-payment-create");

  const posted = state.journalEntries.filter(entry => entry.status === "تمت");
  const balanceByAccount = new Map();
  for (const entry of posted) for (const line of entry.lines) {
    balanceByAccount.set(line.account, (balanceByAccount.get(line.account) || 0) + line.debit - line.credit);
  }
  const cashMovement = state.balances[0];
  const profit = (balanceByAccount.get("4101") || 0) * -1 - (balanceByAccount.get("5201") || 0);
  const supplierBalance = state.parties.find(party => party.id === "party-supplier-cash").bal;

  assert.equal(state.items.find(item => item.id === "accounting-cycle-item").stock["branch-main"], 0);
  assert.equal(state.balances[0], 400);
  assert.equal(cashMovement, 400);
  assert.equal(supplierBalance, 0);
  assert.equal(balanceByAccount.get("1201"), 0);
  assert.equal(balanceByAccount.get("2101"), 0);
  assert.equal(balanceByAccount.get("4101"), -1000);
  assert.equal(balanceByAccount.get("5201"), 600);
  assert.equal(profit, 400);

  const cashLedgerMovement = state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
  const nonCashDebit = posted.reduce((sum, entry) => sum + entry.lines.filter(line => line.account !== "1101" && line.account !== "1102" && line.account !== "1103").reduce((value, line) => value + line.debit, 0), 0);
  const nonCashCredit = posted.reduce((sum, entry) => sum + entry.lines.filter(line => line.account !== "1101" && line.account !== "1102" && line.account !== "1103").reduce((value, line) => value + line.credit, 0), 0);
  const cashDebits = state.ledger.filter(entry => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0);
  const cashCredits = state.ledger.filter(entry => entry.amount < 0).reduce((sum, entry) => sum - entry.amount, 0);
  assert.equal(cashDebits + nonCashDebit, cashCredits + nonCashCredit);
  assert.equal(cashLedgerMovement, 400);
});


test("subscription-only invoice accepts an empty product cart and posts the package amount", () => {
  const state = createDefaultSnapshot();
  const invoice = makeInvoice({
    id: "subscription-only-invoice",
    code: "SUB-ONLY-001",
    cart: [],
    subscriptionOnly: true,
    serviceAmount: 1250,
    disc: 150,
    invoiceDiscountAmount: 150,
    total: 1100,
    pay: -1,
    paidAmount: 0
  });
  const saved = run(state, "invoice.create", { invoice }, "create-subscription-only-invoice");
  const doc = saved.docs.find((entry) => entry.id === "subscription-only-invoice");
  assert.ok(doc);
  assert.equal(doc.cart.length, 0);
  assert.equal(doc.total, 1100);
  assert.equal(doc.subscriptionOnly, true);
});
