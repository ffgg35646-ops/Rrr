import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot, getAvailableReturnQuantity } from "../lib/shop-data.ts";

const at = "2026-12-16T12:00:00.000Z";
const op = (id, type, payload) => ({ id, type, payload, createdAt: at });
const run = (state, id, type, payload) => applyShopOperation(state, op(id, type, payload));

function addStockItem(state, id, code, stock, cost, barcode) {
  return run(state, "save-" + id, "item.save", { item: {
    id, code, n: "صنف " + id, bar: barcode, cat: "اختبار", unit: "قطعة",
    cost, price: cost * 2, min: 0, stock: { "branch-main": stock }, kind: "stock", variants: []
  }});
}

test("legacy items default to stock products and service products can be saved without a barcode", () => {
  let state = addStockItem(createDefaultSnapshot(), "legacy-stock", "LEGACY-1", 2, 10, "622000000001");
  assert.equal(state.items.find((item) => item.id === "legacy-stock").kind, "stock");
  state = run(state, "save-service", "item.save", { item: {
    id: "service-labour", code: "SERVICE-1", n: "خدمة تركيب", bar: "", cat: "خدمات",
    unit: "خدمة", cost: 0, price: 100, min: 0, stock: {}, kind: "service", variants: []
  }});
  assert.equal(state.items.find((item) => item.id === "service-labour").kind, "service");
  assert.deepEqual(state.items.find((item) => item.id === "service-labour").stock, { "branch-main": 0 });
});

test("stock product receives an internal barcode when the barcode field is left empty", () => {
  const state = addStockItem(createDefaultSnapshot(), "auto-barcode-stock", "AUTO-BAR-1", 0, 5, "");
  const saved = state.items.find((item) => item.id === "auto-barcode-stock");
  assert.ok(saved);
  assert.match(saved.bar, /^\d{13}$/);
});

test("product description, image and tax settings persist on the saved item", () => {
  const state = run(createDefaultSnapshot(), "save-product-metadata", "item.save", { item: {
    id: "product-metadata", code: "PRD-000001", n: "منتج ببيانات إضافية", bar: "622000000099",
    cat: "اختبار", unit: "قطعة", cost: 10, price: 15, min: 0, stock: { "branch-main": 0 },
    kind: "stock", variants: [], description: "وصف واضح للمنتج",
    imageDataUrl: "data:image/png;base64,AA==", taxId: "vat-standard"
  }});
  const saved = state.items.find((item) => item.id === "product-metadata");
  assert.equal(saved.description, "وصف واضح للمنتج");
  assert.equal(saved.imageDataUrl, "data:image/png;base64,AA==");
  assert.equal(saved.taxId, "vat-standard");
});

test("sales quote conversion validates edited quantity price and unit before posting once", () => {
  let state = addStockItem(createDefaultSnapshot(), "quote-edit-item", "QUOTE-ITEM", 10, 5, "622000000098");
  state = run(state, "quote-edit-customer", "party.save", { party: {
    id: "quote-edit-customer", n: "عميل عرض السعر", phone: "", c: 1, bal: 0, branchId: "branch-main"
  }});
  state = run(state, "quote-edit-save", "quote.save", { quote: {
    id: "quote-edit", code: "QT-TEST-001", partyId: "quote-edit-customer", branchId: "branch-main",
    cart: [{ itemId: "quote-edit-item", q: 1, p: 10, cost: 5, unit: "قطعة", branchId: "branch-main" }],
    disc: 0, invoiceDiscountAmount: 0, taxAmount: 0, taxIncludedAmount: 0, total: 10,
    date: "2026-12-16", status: "مفتوح", createdAt: at
  }});
  state = run(state, "quote-edit-convert", "quote.convert", {
    quoteId: "quote-edit", invoiceDate: "2026-12-16", pay: -1,
    quoteUpdates: {
      cart: [{ itemId: "quote-edit-item", q: 2, p: 12, cost: 5, unit: "علبة", branchId: "branch-main" }],
      disc: 0, invoiceDiscountAmount: 0, taxAmount: 0, taxIncludedAmount: 0, total: 24
    }
  });
  const quote = state.quotes.find((entry) => entry.id === "quote-edit");
  const invoice = state.docs.find((entry) => entry.quoteId === "quote-edit");
  assert.equal(quote.status, "محول إلى فاتورة");
  assert.equal(invoice.total, 24);
  assert.equal(invoice.cart[0].q, 2);
  assert.equal(invoice.cart[0].p, 12);
  assert.equal(invoice.cart[0].unit, "علبة");
  assert.equal(state.items.find((entry) => entry.id === "quote-edit-item").stock["branch-main"], 8);
  assert.equal(state.journalEntries.some((entry) => entry.id === "invoice-journal:" + invoice.id), true);
  assert.throws(() => run(state, "quote-edit-convert-again", "quote.convert", {
    quoteId: "quote-edit", invoiceDate: "2026-12-16", pay: -1
  }), /بالفعل/);
});

test("composite recipes reject self references, services and duplicate component rows", () => {
  let state = addStockItem(createDefaultSnapshot(), "part-one", "PART-1", 10, 5, "622000000002");
  assert.throws(() => run(state, "save-invalid-self", "item.save", { item: {
    id: "composite-self", code: "COMP-SELF", n: "منتج مجمع", bar: "622000000010", cat: "", unit: "قطعة",
    cost: 0, price: 20, min: 0, stock: {}, kind: "composite", components: [{ itemId: "composite-self", quantity: 1 }]
  }}), /لا يمكن إضافة المنتج المجمع/);
  state = run(state, "save-service", "item.save", { item: {
    id: "service", code: "SERVICE-2", n: "خدمة", bar: "", cat: "", unit: "خدمة",
    cost: 0, price: 10, min: 0, stock: {}, kind: "service", variants: []
  }});
  assert.throws(() => run(state, "save-composite-service", "item.save", { item: {
    id: "composite-service", code: "COMP-SERVICE", n: "منتج مجمع", bar: "622000000011", cat: "", unit: "قطعة",
    cost: 0, price: 20, min: 0, stock: {}, kind: "composite", components: [{ itemId: "service", quantity: 1 }]
  }}), /مكونات المنتج المجمع/);
  assert.throws(() => run(state, "save-composite-duplicate", "item.save", { item: {
    id: "composite-duplicate", code: "COMP-DUP", n: "منتج مجمع", bar: "622000000012", cat: "", unit: "قطعة",
    cost: 0, price: 20, min: 0, stock: {}, kind: "composite",
    components: [{ itemId: "part-one", quantity: 1 }, { itemId: "part-one", quantity: 2 }]
  }}), /لا تكرر المكوّن/);
});

test("assembly consumes component quantities and disassembly restores them atomically", () => {
  let state = addStockItem(createDefaultSnapshot(), "part-a", "PART-A", 20, 5, "622000000020");
  state = addStockItem(state, "part-b", "PART-B", 15, 7, "622000000021");
  state = run(state, "save-kit", "item.save", { item: {
    id: "kit", code: "KIT-1", n: "طقم", bar: "622000000022", cat: "مجموعات", unit: "طقم",
    cost: 0, price: 50, min: 0, stock: { "branch-main": 0 }, kind: "composite",
    components: [{ itemId: "part-a", quantity: 2 }, { itemId: "part-b", quantity: 1 }]
  }});
  assert.equal(state.items.find((item) => item.id === "kit").cost, 17);
  state = run(state, "assemble-kit", "item.composition", { itemId: "kit", branchId: "branch-main", quantity: 3, mode: "assemble" });
  assert.equal(state.items.find((item) => item.id === "part-a").stock["branch-main"], 14);
  assert.equal(state.items.find((item) => item.id === "part-b").stock["branch-main"], 12);
  assert.equal(state.items.find((item) => item.id === "kit").stock["branch-main"], 3);
  state = run(state, "disassemble-kit", "item.composition", { itemId: "kit", branchId: "branch-main", quantity: 1, mode: "disassemble" });
  assert.equal(state.items.find((item) => item.id === "part-a").stock["branch-main"], 16);
  assert.equal(state.items.find((item) => item.id === "part-b").stock["branch-main"], 13);
  assert.equal(state.items.find((item) => item.id === "kit").stock["branch-main"], 2);
  assert.equal(state.stockLog.filter((entry) => entry.type === "تجميع منتج").length, 1);
  assert.equal(state.stockLog.filter((entry) => entry.type === "تفكيك منتج").length, 1);
});

test("assembly refuses shortages without leaving partial component movements", () => {
  let state = addStockItem(createDefaultSnapshot(), "part-a", "PART-A", 5, 5, "622000000030");
  state = addStockItem(state, "part-b", "PART-B", 1, 7, "622000000031");
  state = run(state, "save-kit-short", "item.save", { item: {
    id: "kit-short", code: "KIT-SHORT", n: "طقم", bar: "622000000032", cat: "", unit: "طقم",
    cost: 0, price: 50, min: 0, stock: { "branch-main": 0 }, kind: "composite",
    components: [{ itemId: "part-a", quantity: 2 }, { itemId: "part-b", quantity: 1 }]
  }});
  const before = structuredClone(state);
  assert.throws(() => run(state, "assemble-short", "item.composition", { itemId: "kit-short", branchId: "branch-main", quantity: 2, mode: "assemble" }), /المكوّن الناقص/);
  assert.deepEqual(state.items, before.items);
  assert.deepEqual(state.stockLog, before.stockLog);
});

test("service invoice and cancellation never change stock or add stock movements", () => {
  let state = createDefaultSnapshot();
  state = run(state, "save-service-for-invoice", "item.save", { item: {
    id: "service-install", code: "SERVICE-INSTALL", n: "تركيب", bar: "", cat: "خدمات",
    unit: "خدمة", cost: 0, price: 100, min: 0, stock: {}, kind: "service", variants: []
  }});
  state = run(state, "save-cash-customer", "party.save", { party: {
    id: "service-customer", n: "عميل خدمة", phone: "", c: 1, branchId: "branch-main"
  }});
  state.balances[0] = 500;
  state = run(state, "service-invoice", "invoice.create", { invoice: {
    id: "service-invoice", code: "SVC-001", name: "المبيعات", partyId: "service-customer", branchId: "branch-main",
    cart: [{ itemId: "service-install", q: 1, p: 100, cost: 0, branchId: "branch-main" }],
    disc: 0, total: 100, refId: null, sellerId: null, pay: 0,
    date: "2026-12-16", hour: 12, createdAt: at
  }});
  assert.equal(state.items.find((item) => item.id === "service-install").stock["branch-main"], 0);
  assert.equal(state.stockLog.some((entry) => entry.itemId === "service-install"), false);
  state = run(state, "cancel-service-invoice", "invoice.cancel", { invoiceId: "service-invoice", reason: "تصحيح تجريبي" });
  assert.equal(state.items.find((item) => item.id === "service-install").stock["branch-main"], 0);
  assert.equal(state.stockLog.some((entry) => entry.itemId === "service-install"), false);
});


test("stock count posts separate positive and negative stock movements and balanced journals", () => {
  let state = createDefaultSnapshot();
  state = addStockItem(state, "count-increase", "COUNT-ADD", 10, 10, "622000000101");
  state = addStockItem(state, "count-decrease", "COUNT-ISSUE", 5, 4, "622000000102");
  state = run(state, "count-start", "stock.count.start", {
    branchId: "branch-main", date: "2026-12-15", time: "22:28", description: "جرد نهاية اليوم", counterpartAccountCode: "5201"
  });
  state = run(state, "count-save", "stock.count.save", {
    branchId: "branch-main",
    lines: [
      { itemId: "count-increase", counted: 12 },
      { itemId: "count-decrease", counted: 3 }
    ]
  });
  state = run(state, "count-commit", "stock.count.commit", { branchId: "branch-main" });

  assert.equal(state.items.find((item) => item.id === "count-increase").stock["branch-main"], 12);
  assert.equal(state.items.find((item) => item.id === "count-decrease").stock["branch-main"], 3);
  assert.equal(state.stockLog.find((entry) => entry.itemId === "count-increase").type, "زيادة جردية");
  assert.equal(state.stockLog.find((entry) => entry.itemId === "count-decrease").type, "عجز جردي");
  assert.ok(state.stockLog.every((entry) => entry.sourceDocumentId?.startsWith("stock-count:")));
  const increaseJournal = state.journalEntries.find((entry) => entry.id.endsWith(":ADD"));
  const decreaseJournal = state.journalEntries.find((entry) => entry.id.endsWith(":ISSUE"));
  assert.equal(increaseJournal.total, 20);
  assert.equal(decreaseJournal.total, 8);
  assert.deepEqual(increaseJournal.lines.map((line) => [line.account, line.debit, line.credit]), [["1201", 20, 0], ["5201", 0, 20]]);
  assert.deepEqual(decreaseJournal.lines.map((line) => [line.account, line.debit, line.credit]), [["5201", 8, 0], ["1201", 0, 8]]);
  assert.equal(increaseJournal.date, "2026-12-15");
  assert.equal(decreaseJournal.date, "2026-12-15");
  assert.match(increaseJournal.description, /22:28/);
  assert.equal(state.counts.some((entry) => entry.branchId === "branch-main"), false);
  const countIncreaseMove = state.moves.find((entry) => entry.name === "إضافة جردية");
  const countDecreaseMove = state.moves.find((entry) => entry.name === "صرف جردي");
  assert.ok(countIncreaseMove);
  assert.ok(countDecreaseMove);
  assert.match(countIncreaseMove.text, /صنف count-increase — إضافة 2 — الرصيد المتبقي 12/);
  assert.match(countDecreaseMove.text, /صنف count-decrease — خصم 2 — الرصيد المتبقي 3/);
});

test("stock count requires a valid date and an active detailed counterpart account", () => {
  const state = createDefaultSnapshot();
  assert.throws(() => run(state, "count-invalid-date", "stock.count.start", {
    branchId: "branch-main", date: "15/12/2026", counterpartAccountCode: "5201"
  }), /تاريخ الجرد غير صحيح/);
  assert.throws(() => run(state, "count-invalid-account", "stock.count.start", {
    branchId: "branch-main", date: "2026-12-15", counterpartAccountCode: "12"
  }), /حسابًا مقابلًا نشطًا/);
});

test("stock count rejects invalid time values", () => {
  assert.throws(() => run(createDefaultSnapshot(), "count-invalid-time", "stock.count.start", {
    branchId: "branch-main", date: "2026-12-15", time: "25:90", counterpartAccountCode: "5201"
  }), /وقت الجرد غير صحيح/);
});


test("purchase invoices support partial supplier payments and later allocated supplier vouchers", () => {
  let state = createDefaultSnapshot();
  state = addStockItem(state, "purchase-partial-item", "PURCHASE-PARTIAL", 0, 60, "622000000201");
  state.balances[0] = 500;
  state = run(state, "purchase-partial-invoice", "invoice.create", { invoice: {
    id: "purchase-partial-invoice", code: "BILL-TEST-001", name: "المشتريات",
    partyId: "party-supplier-cash", branchId: "branch-main",
    cart: [{ itemId: "purchase-partial-item", q: 3, p: 100, cost: 60, branchId: "branch-main" }],
    disc: 0, taxAmount: 0, taxIncludedAmount: 0, total: 300, refId: null, sellerId: null,
    pay: -1, paidAmount: 100, paymentParts: [{ account: 0, amount: 100 }],
    date: "2026-12-18", hour: 12, createdAt: at
  }});

  const invoice = state.docs.find((entry) => entry.id === "purchase-partial-invoice");
  const supplier = state.parties.find((entry) => entry.id === "party-supplier-cash");
  assert.equal(invoice.paidAmount, 100);
  assert.equal(invoice.pay, -1);
  assert.equal(state.items.find((entry) => entry.id === "purchase-partial-item").stock["branch-main"], 3);
  assert.equal(state.balances[0], 400);
  assert.equal(supplier.bal, 200);
  const journal = state.journalEntries.find((entry) => entry.id === "invoice-journal:purchase-partial-invoice");
  assert.equal(journal.total, 300);
  assert.deepEqual(journal.lines.map((line) => [line.account, line.debit, line.credit]), [
    ["1201", 300, 0], ["1101", 0, 100], ["2101", 0, 200]
  ]);

  state = run(state, "purchase-partial-settle", "voucher.create", { voucher: {
    id: "purchase-partial-settle", type: "صرف لمورد", partyId: "party-supplier-cash",
    parts: [200, 0, 0], allocations: [{ invoiceId: "purchase-partial-invoice", amount: 200 }],
    date: "2026-12-19", note: "استكمال سداد فاتورة المشتريات"
  }});
  assert.equal(state.docs.find((entry) => entry.id === "purchase-partial-invoice").paidAmount, 300);
  assert.equal(state.parties.find((entry) => entry.id === "party-supplier-cash").bal, 0);
  assert.equal(state.balances[0], 200);
});


test("invoice reducer enforces below-cost and minimum sale price settings", () => {
  let state = addStockItem(createDefaultSnapshot(), "sale-price-guard", "SALE-GUARD", 10, 5, "622000000150");
  state = run(state, "sale-price-guard-customer", "party.save", { party: {
    id: "sale-price-guard-customer", n: "عميل اختبار", phone: "", c: 1, bal: 0, branchId: "branch-main"
  }});
  const preferences = state.systemSettings.preferences || {};
  state.systemSettings.preferences = {
    ...preferences,
    sales: { allowBelowCostSale: false, enableMinimumSalePrice: false }
  };
  const sale = (id, price) => ({
    id, code: id, name: "المبيعات", partyId: "sale-price-guard-customer", branchId: "branch-main",
    cart: [{ itemId: "sale-price-guard", q: 1, p: price, cost: 5, branchId: "branch-main" }],
    disc: 0, taxAmount: 0, taxIncludedAmount: 0, total: price,
    refId: null, sellerId: null, pay: -1, date: "2026-12-19", hour: 12, createdAt: at
  });
  assert.throws(() => run(state, "sale-below-cost-rejected", "invoice.create", { invoice: sale("sale-below-cost-rejected", 4) }), /أقل من التكلفة/);
  const discountedSale = sale("sale-item-discount-rejected", 10);
  discountedSale.cart[0].discount = 1;
  discountedSale.disc = 1;
  discountedSale.total = 9;
  assert.throws(() => run(state, "sale-item-discount-rejected", "invoice.create", { invoice: discountedSale }), /خصم بنود الفاتورة معطل/);

  state.systemSettings.preferences.sales.allowBelowCostSale = true;
  state = run(state, "sale-below-cost-allowed", "invoice.create", { invoice: sale("sale-below-cost-allowed", 4) });
  assert.equal(state.docs.some((entry) => entry.id === "sale-below-cost-allowed"), true);

  state.items.find((entry) => entry.id === "sale-price-guard").minimumSalePrice = 7;
  state.systemSettings.preferences.sales.enableMinimumSalePrice = true;
  assert.throws(() => run(state, "sale-under-minimum-rejected", "invoice.create", { invoice: sale("sale-under-minimum-rejected", 6) }), /الحد الأدنى/);
  state = run(state, "sale-at-minimum-allowed", "invoice.create", { invoice: sale("sale-at-minimum-allowed", 7) });
  assert.equal(state.docs.some((entry) => entry.id === "sale-at-minimum-allowed"), true);
});


test("configured unit barcodes convert quote quantities into base stock units and support mixed-unit returns", () => {
  let state = addStockItem(createDefaultSnapshot(), "unit-pack-item", "UNIT-PACK", 24, 5, "622000000097");
  state = run(state, "unit-pack-save", "item.save", { item: {
    ...state.items.find((item) => item.id === "unit-pack-item"),
    units: [{ id: "unit-carton", name: "كرتونة", conversionFactor: 12, barcode: "622000000096", price: 120 }]
  }});
  state = run(state, "unit-pack-customer", "party.save", { party: {
    id: "unit-pack-customer", n: "عميل الوحدات", phone: "", c: 1, bal: 0, branchId: "branch-main"
  }});
  state = run(state, "unit-pack-quote", "quote.save", { quote: {
    id: "unit-pack-quote", code: "QT-UNIT-001", partyId: "unit-pack-customer", branchId: "branch-main",
    cart: [{
      itemId: "unit-pack-item", q: 1, p: 120, cost: 60, unit: "كرتونة",
      unitId: "unit-carton", unitFactor: 12, unitBarcode: "622000000096", branchId: "branch-main"
    }],
    disc: 0, invoiceDiscountAmount: 0, taxAmount: 0, taxIncludedAmount: 0, total: 120,
    date: "2026-12-16", status: "مفتوح", createdAt: at
  }});
  state = run(state, "unit-pack-convert", "quote.convert", {
    quoteId: "unit-pack-quote", invoiceDate: "2026-12-16", pay: -1
  });
  const invoice = state.docs.find((doc) => doc.quoteId === "unit-pack-quote");
  assert.equal(invoice.cart[0].unitId, "unit-carton");
  assert.equal(invoice.cart[0].unitFactor, 12);
  assert.equal(invoice.cart[0].unitBarcode, "622000000096");
  assert.equal(invoice.cart[0].cost, 60);
  assert.equal(state.items.find((item) => item.id === "unit-pack-item").stock["branch-main"], 12);
  assert.equal(state.stockLog.find((entry) => entry.sourceDocumentId === invoice.id).quantity, -12);
  assert.equal(getAvailableReturnQuantity(state, invoice.id, "unit-pack-item"), 12);

  state = run(state, "unit-pack-return", "invoice.create", { invoice: {
    id: "unit-pack-return", code: "RET-UNIT-001", name: "مرتجع مبيعات",
    partyId: "unit-pack-customer", branchId: "branch-main",
    cart: [{
      itemId: "unit-pack-item", q: 6, p: 10, cost: 5, unit: "قطعة",
      unitId: "base", unitFactor: 1, unitBarcode: "622000000097", branchId: "branch-main"
    }],
    disc: 0, taxAmount: 0, taxIncludedAmount: 0, total: 60, refId: invoice.id,
    sellerId: null, pay: -1, reason: "إرجاع ست قطع", date: "2026-12-16", hour: 12, createdAt: at
  }});
  assert.equal(state.items.find((item) => item.id === "unit-pack-item").stock["branch-main"], 18);
  assert.equal(getAvailableReturnQuantity(state, invoice.id, "unit-pack-item"), 6);
});

test("product unit conversion factor and barcode must be valid and unique", () => {
  const state = addStockItem(createDefaultSnapshot(), "unit-validation", "UNIT-VALID", 10, 2, "622000000095");
  const item = state.items.find((entry) => entry.id === "unit-validation");
  assert.throws(() => run(state, "unit-zero-factor", "item.save", {
    item: { ...item, units: [{ id: "bad-unit", name: "كرتونة", conversionFactor: 0, barcode: "622000000094" }] }
  }), /معامل تحويل كل وحدة.*أكبر من صفر/);
  assert.throws(() => run(state, "unit-duplicate-barcode", "item.save", {
    item: { ...item, units: [{ id: "bad-unit", name: "كرتونة", conversionFactor: 12, barcode: "622000000095" }] }
  }), /باركوداتها يجب أن تكون فريدة/);
});


test("manual stock receipt posts unit-converted quantity, unit cost and balanced inventory journal", () => {
  let state = addStockItem(createDefaultSnapshot(), "manual-receipt-item", "MANUAL-RECEIPT", 2, 10, "622000000901");
  state = run(state, "manual-receipt-unit-save", "item.save", { item: {
    ...state.items.find((item) => item.id === "manual-receipt-item"),
    units: [{ id: "carton", name: "كرتون", conversionFactor: 12, barcode: "622000000902", price: 240 }]
  }});
  state = run(state, "manual-receipt", "stock.manual.create", {
    id: "ST-MANUAL-ADD-001", branchId: "branch-main", type: "استلام", date: "2026-12-16",
    counterpartAccountCode: "5201", note: "إضافة يدوية",
    lines: [{ itemId: "manual-receipt-item", unitId: "carton", quantity: 3, unitCost: 120 }]
  });
  assert.equal(state.items.find((item) => item.id === "manual-receipt-item").stock["branch-main"], 38);
  const movement = state.stockLog.find((entry) => entry.sourceDocumentId === "ST-MANUAL-ADD-001");
  assert.equal(movement.quantity, 36);
  assert.equal(movement.unitCost, 10);
  const journal = state.journalEntries.find((entry) => entry.id === "stock-manual-journal:ST-MANUAL-ADD-001");
  assert.equal(journal.total, 360);
  assert.deepEqual(journal.lines.map((line) => [line.account, line.debit, line.credit]), [["1201", 360, 0], ["5201", 0, 360]]);
  assert.equal(state.stockRequests[0].manual, true);
  assert.equal(state.stockRequests[0].status, "تمت");
});

test("manual stock issue rejects shortages without changing stock and posts counterpart journal on success", () => {
  let state = addStockItem(createDefaultSnapshot(), "manual-issue-item", "MANUAL-ISSUE", 5, 8, "622000000903");
  const before = structuredClone(state);
  assert.throws(() => run(state, "manual-issue-short", "stock.manual.create", {
    id: "ST-MANUAL-ISSUE-FAIL", branchId: "branch-main", type: "صرف", date: "2026-12-16",
    counterpartAccountCode: "5201", lines: [{ itemId: "manual-issue-item", quantity: 6 }]
  }), /الرصيد لا يكفي/);
  assert.deepEqual(state.items, before.items);
  state = run(state, "manual-issue-ok", "stock.manual.create", {
    id: "ST-MANUAL-ISSUE-001", branchId: "branch-main", type: "صرف", date: "2026-12-16",
    counterpartAccountCode: "5201", note: "صرف تالف",
    lines: [{ itemId: "manual-issue-item", quantity: 2 }]
  });
  assert.equal(state.items.find((item) => item.id === "manual-issue-item").stock["branch-main"], 3);
  const journal = state.journalEntries.find((entry) => entry.id === "stock-manual-journal:ST-MANUAL-ISSUE-001");
  assert.equal(journal.total, 16);
  assert.deepEqual(journal.lines.map((line) => [line.account, line.debit, line.credit]), [["5201", 16, 0], ["1201", 0, 16]]);
});

test("quick stock adjustment history names every item and records quantity plus remaining balance", () => {
  let state = addStockItem(createDefaultSnapshot(), "quick-adjust-history", "QUICK-ADJ-1", 12, 5, "622000000950");
  state = run(state, "quick-adjust-history-save", "stock.adjust", {
    mode: "waste",
    branchId: "branch-main",
    note: "تالف",
    lines: [{ itemId: "quick-adjust-history", quantity: 3 }]
  });
  const movement = state.moves.find((entry) => entry.id === "quick-adjust-history-save");
  assert.ok(movement);
  assert.match(movement.text, /صنف quick-adjust-history/);
  assert.match(movement.text, /خصم 3/);
  assert.match(movement.text, /الرصيد المتبقي 9/);
  assert.equal(state.items.find((item) => item.id === "quick-adjust-history").stock["branch-main"], 9);
});
