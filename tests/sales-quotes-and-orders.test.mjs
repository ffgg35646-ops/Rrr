import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { canAccessBranchOperation } from "../lib/access-control.ts";

const workspaceSource = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

const at = "2026-12-16T09:00:00.000Z";
const op = (type, payload, id) => ({ id, type, payload, createdAt: at });

function seededState() {
  let state = createDefaultSnapshot();
  state.branches.push({ id: "branch-second", key: "second", n: "الفرع الثاني" });
  state = applyShopOperation(state, op("item.save", {
    item: {
      id: "item-1",
      code: "1001",
      n: "صنف عرض سعر",
      bar: "6220001001",
      cat: "اختبار",
      unit: "قطعة",
      cost: 18,
      price: 25,
      min: 1,
      stock: { "branch-main": 40, "branch-second": 20 }
    }
  }, "quote-seed-item"));
  state.systemSettings.preferences.taxRates = [
    { id: "vat-14", name: "ضريبة 14%", rate: 14, included: false },
    { id: "vat-included-14", name: "ضريبة 14% شاملة", rate: 14, included: true }
  ];
  state.systemSettings.preferences.sales = { itemDiscount: true };
  return state;
}

function quoteRecord(state, overrides = {}) {
  const customer = state.parties.find((party) => party.c === 1);
  return {
    id: "quote-order-1",
    code: "QT-2026-000001",
    partyId: customer.id,
    branchId: "branch-main",
    cart: [{
      itemId: "item-1",
      q: 2,
      p: 25,
      cost: 18,
      description: "وصف البند",
      unit: "قطعة",
      discount: 10,
      discountType: "p",
      taxId: "vat-14",
      taxRate: 14,
      taxIncluded: false,
      branchId: "branch-second"
    }],
    disc: 7.25,
    invoiceDiscountAmount: 2.25,
    taxAmount: 5.99,
    taxIncludedAmount: 0,
    total: 48.74,
    date: "2026-12-16",
    validUntil: "2026-12-31",
    notes: "شروط وملاحظات العرض",
    attachments: [{
      name: "terms.txt",
      type: "text/plain",
      size: 4,
      dataUrl: "data:text/plain;base64,dGVzdA=="
    }],
    warehouseMode: "per-item",
    status: "أمر بيع",
    discountApprovedBy: "manager",
    createdAt: at,
    createdBy: "sales",
    ...overrides
  };
}

test("saving a quote as a sales order persists real line data and attachments without posting stock or money", () => {
  let state = seededState();
  const before = {
    mainStock: state.items[0].stock["branch-main"],
    secondStock: state.items[0].stock["branch-second"],
    balances: state.balances.slice(),
    customerBalance: state.parties.find((party) => party.c === 1).bal,
    docs: state.docs.length,
    stockLog: state.stockLog.length,
    partyLog: state.partyLog.length,
    journals: state.journalEntries.length,
    transactions: state.transactions.length
  };
  const quote = quoteRecord(state);
  state = applyShopOperation(state, op("quote.save", { quote }, "quote-order-save"));

  const saved = state.quotes.find((entry) => entry.id === quote.id);
  assert.ok(saved);
  assert.equal(saved.status, "أمر بيع");
  assert.equal(saved.total, 48.74);
  assert.equal(saved.disc, 7.25);
  assert.equal(saved.invoiceDiscountAmount, 2.25);
  assert.equal(saved.taxAmount, 5.99);
  assert.equal(saved.cart[0].branchId, "branch-second");
  assert.equal(saved.cart[0].description, "وصف البند");
  assert.equal(saved.cart[0].taxId, "vat-14");
  assert.equal(saved.attachments.length, 1);
  assert.equal(saved.attachments[0].name, "terms.txt");

  assert.equal(state.items[0].stock["branch-main"], before.mainStock);
  assert.equal(state.items[0].stock["branch-second"], before.secondStock);
  assert.deepEqual(state.balances, before.balances);
  assert.equal(state.parties.find((party) => party.c === 1).bal, before.customerBalance);
  assert.equal(state.docs.length, before.docs);
  assert.equal(state.stockLog.length, before.stockLog);
  assert.equal(state.partyLog.length, before.partyLog);
  assert.equal(state.journalEntries.length, before.journals);
  assert.equal(state.transactions.length, before.transactions);
});

test("converting a saved sales order posts one matching invoice and moves stock in the line's branch", () => {
  let state = seededState();
  const quote = quoteRecord(state);
  state = applyShopOperation(state, op("quote.save", { quote }, "quote-order-save-convert"));
  const mainBefore = state.items[0].stock["branch-main"];
  const secondBefore = state.items[0].stock["branch-second"];
  const balanceBefore = state.parties.find((party) => party.c === 1).bal;

  state = applyShopOperation(state, op("quote.convert", {
    quoteId: quote.id,
    invoiceDate: "2026-12-16",
    pay: -1
  }, "quote-order-convert"));

  const savedQuote = state.quotes.find((entry) => entry.id === quote.id);
  const invoice = state.docs.find((entry) => entry.quoteId === quote.id);
  assert.equal(savedQuote.status, "محول إلى فاتورة");
  assert.equal(savedQuote.invoiceRef, "QINV-" + quote.code);
  assert.ok(invoice);
  assert.equal(invoice.total, 48.74);
  assert.equal(invoice.disc, 7.25);
  assert.equal(invoice.invoiceDiscountAmount, 2.25);
  assert.equal(invoice.taxAmount, 5.99);
  assert.equal(invoice.cart[0].discount, 10);
  assert.equal(invoice.cart[0].taxId, "vat-14");
  assert.equal(invoice.cart[0].branchId, "branch-second");
  assert.equal(invoice.attachments.length, 1);
  assert.equal(invoice.notes, quote.notes);

  assert.equal(state.items[0].stock["branch-main"], mainBefore);
  assert.equal(state.items[0].stock["branch-second"], secondBefore - 2);
  assert.equal(state.parties.find((party) => party.c === 1).bal, balanceBefore + 48.74);
  const linkedMovements = state.stockLog.filter((movement) => movement.sourceDocumentId === invoice.id);
  assert.equal(linkedMovements.length, 1);
  assert.equal(linkedMovements[0].branchId, "branch-second");
  assert.equal(linkedMovements[0].quantity, -2);

  assert.throws(() => applyShopOperation(state, op("quote.convert", {
    quoteId: quote.id,
    invoiceDate: "2026-12-16",
    pay: -1
  }, "quote-order-convert-twice")), /بالفعل/);
  assert.equal(state.items[0].stock["branch-second"], secondBefore - 2);
});

test("quotes reject unconfigured tax rates and edits to cancelled documents", () => {
  let state = seededState();
  const invalidTax = quoteRecord(state, {
    id: "quote-invalid-tax",
    code: "QT-INVALID-TAX",
    cart: [{
      itemId: "item-1",
      q: 1,
      p: 25,
      cost: 18,
      taxId: "unknown-tax",
      taxRate: 14,
      taxIncluded: false,
      branchId: "branch-main"
    }],
    disc: 0,
    invoiceDiscountAmount: 0,
    taxAmount: 3.5,
    total: 28.5
  });
  assert.throws(() => applyShopOperation(state, op("quote.save", { quote: invalidTax }, "quote-invalid-tax-save")), /الضريبة المحددة غير موجودة/);

  const cancelled = quoteRecord(state, {
    id: "quote-cancelled",
    code: "QT-CANCELLED",
    status: "ملغي"
  });
  state.quotes.push(cancelled);
  assert.throws(() => applyShopOperation(state, op("quote.save", {
    quote: { ...cancelled, notes: "تعديل غير مسموح" }
  }, "quote-cancelled-edit")), /ملغي/);
});

test("branch-limited users cannot save quotes with line items assigned to another branch", () => {
  const state = seededState();
  const quote = quoteRecord(state, {
    branchId: "branch-main",
    cart: [{ ...quoteRecord(state).cart[0], branchId: "branch-second" }]
  });
  const access = { privileged: false, roleName: "مبيعات", branchId: "branch-main" };
  assert.equal(canAccessBranchOperation(state, access, op("quote.save", { quote }, "quote-cross-branch")), false);

  const allowedQuote = { ...quote, cart: quote.cart.map((line) => ({ ...line, branchId: "branch-main" })) };
  assert.equal(canAccessBranchOperation(state, access, op("quote.save", { quote: allowedQuote }, "quote-same-branch")), true);
});


test("quote conversion carries changed prices and an edited line set into the linked invoice", () => {
  let state = seededState();
  state = applyShopOperation(state, op("item.save", {
    item: {
      id: "item-2",
      code: "1002",
      n: "صنف إضافي للفاتورة",
      bar: "6220001002",
      cat: "اختبار",
      unit: "قطعة",
      cost: 6,
      price: 10,
      min: 0,
      stock: { "branch-main": 30, "branch-second": 0 }
    }
  }, "quote-seed-second-item"));

  const quote = quoteRecord(state);
  state = applyShopOperation(state, op("quote.save", { quote }, "quote-save-before-edited-conversion"));

  const changedCart = [
    { ...quote.cart[0], q: 1, p: 30, discount: 0, discountType: "v" },
    {
      itemId: "item-2",
      q: 2,
      p: 10,
      cost: 6,
      description: "بند تمت إضافته عند إصدار الفاتورة",
      unit: "قطعة",
      discount: 0,
      discountType: "v",
      taxId: "",
      taxRate: 0,
      taxIncluded: false,
      branchId: "branch-main"
    }
  ];
  state = applyShopOperation(state, op("quote.convert", {
    quoteId: quote.id,
    invoiceDate: "2026-12-16",
    pay: -1,
    quoteUpdates: {
      cart: changedCart,
      disc: 0,
      invoiceDiscountAmount: 0,
      taxAmount: 4.2,
      taxIncludedAmount: 0,
      total: 54.2
    }
  }, "quote-convert-with-edited-price-and-items"));

  const converted = state.docs.find((entry) => entry.quoteId === quote.id);
  assert.ok(converted);
  assert.equal(converted.cart.length, 2);
  assert.equal(converted.cart[0].p, 30);
  assert.equal(converted.cart[0].q, 1);
  assert.equal(converted.cart[1].itemId, "item-2");
  assert.equal(converted.cart[1].q, 2);
  assert.equal(converted.total, 54.2);
  assert.equal(state.quotes.find((entry) => entry.id === quote.id).status, "محول إلى فاتورة");
});

test("an existing quote-linked invoice is reconciled by identity even when its editable price and lines differ", () => {
  let state = seededState();
  const quote = quoteRecord(state);
  state = applyShopOperation(state, op("quote.save", { quote }, "quote-save-existing-edited-invoice"));

  const existingInvoice = {
    id: "quote-invoice:" + quote.id,
    code: "QINV-" + quote.code,
    quoteId: quote.id,
    name: "المبيعات",
    partyId: quote.partyId,
    branchId: quote.branchId,
    cart: [
      { ...quote.cart[0], q: 1, p: 42 },
      { ...quote.cart[0], itemId: "item-1", q: 3, p: 11, description: "بند أضيف بعد إنشاء الفاتورة" }
    ],
    disc: 0,
    taxAmount: 0,
    taxIncludedAmount: 0,
    total: 75,
    date: "2026-12-16",
    pay: -1
  };
  state.docs.push(existingInvoice);
  const countBefore = state.docs.length;

  state = applyShopOperation(state, op("quote.convert", {
    quoteId: quote.id,
    invoiceDate: "2026-12-16",
    pay: -1
  }, "quote-reconcile-existing-edited-invoice"));

  const convertedQuote = state.quotes.find((entry) => entry.id === quote.id);
  const linkedInvoice = state.docs.find((entry) => entry.id === existingInvoice.id);
  assert.equal(convertedQuote.status, "محول إلى فاتورة");
  assert.equal(convertedQuote.invoiceRef, existingInvoice.code);
  assert.equal(linkedInvoice.cart[0].p, 42);
  assert.equal(linkedInvoice.cart.length, 2);
  assert.equal(state.docs.length, countBefore);
});


test("quote conversion screen supports editing, adding, and removing invoice lines", () => {
  assert.match(workspaceSource, /const addConversionLine = \(\) =>/);
  assert.match(workspaceSource, /onClick=\{addConversionLine\}/);
  assert.match(workspaceSource, /aria-label="كمية البند"/);
  assert.match(workspaceSource, /aria-label="سعر البند"/);
  assert.match(workspaceSource, /aria-label="حذف بند الفاتورة"/);
  assert.match(workspaceSource, /مراجعة وتعديل بنود الفاتورة قبل الإصدار/);
});
