import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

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
