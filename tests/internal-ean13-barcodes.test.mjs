import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-21T12:00:00.000Z";
function save(state, id, item) {
  return applyShopOperation(state, { id, type: "item.save", payload: { item }, createdAt: at });
}
function validEan13(value) {
  if (!/^2[0-9]\d{11}$/.test(value)) return false;
  const body = value.slice(0, 12);
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return Number(value[12]) === (10 - sum % 10) % 10;
}

test("stock items, additional units and variants receive unique internal EAN-13 barcodes when missing", () => {
  let state = createDefaultSnapshot();
  state = save(state, "auto-barcode-one", {
    id: "auto-barcode-one", code: "AUTO-1", n: "صنف بباركود تلقائي", bar: "", cat: "اختبار",
    unit: "قطعة", cost: 10, price: 20, min: 1, stock: { "branch-main": 5 }, kind: "stock",
    units: [{ id: "carton", name: "كرتونة", conversionFactor: 12, barcode: "" }],
    variants: [{ id: "red-large", code: "AUTO-1-RL", color: "أحمر", size: "كبير", model: "", season: "", bar: "", cost: 10, price: 20, min: 0, stock: { "branch-main": 0 } }]
  });
  const saved = state.items.find(item => item.id === "auto-barcode-one");
  const codes = [saved.bar, saved.units[0].barcode, saved.variants[0].bar];
  assert.equal(codes.length, 3);
  assert.equal(new Set(codes).size, 3);
  codes.forEach(code => assert.equal(validEan13(code), true, code));
});

test("internal EAN-13 generation does not reuse a barcode already stored on another item", () => {
  let state = createDefaultSnapshot();
  state = save(state, "auto-first", { id: "auto-first", code: "AUTO-A", n: "الأول", bar: "", cat: "", unit: "قطعة", cost: 1, price: 2, min: 0, stock: {}, kind: "stock", variants: [] });
  state = save(state, "auto-second", { id: "auto-second", code: "AUTO-B", n: "الثاني", bar: "", cat: "", unit: "قطعة", cost: 1, price: 2, min: 0, stock: {}, kind: "stock", variants: [] });
  const first = state.items.find(item => item.id === "auto-first").bar;
  const second = state.items.find(item => item.id === "auto-second").bar;
  assert.notEqual(first, second);
  assert.equal(validEan13(first), true);
  assert.equal(validEan13(second), true);
});

test("composite products receive an internal EAN-13 barcode when created without one", () => {
  let state = createDefaultSnapshot();
  state = save(state, "composite-barcode-component", {
    id: "composite-barcode-component", code: "COMP-PART", n: "مكوّن المنتج المجمع",
    bar: "622000000901", cat: "اختبار", unit: "قطعة", cost: 5, price: 10,
    min: 0, stock: { "branch-main": 4 }, kind: "stock", variants: []
  });
  state = save(state, "composite-barcode-product", {
    id: "composite-barcode-product", code: "COMP-PRODUCT", n: "منتج مجمع بدون باركود",
    bar: "", cat: "اختبار", unit: "طقم", cost: 0, price: 20,
    min: 0, stock: { "branch-main": 0 }, kind: "composite",
    components: [{ itemId: "composite-barcode-component", quantity: 1 }]
  });
  const saved = state.items.find(item => item.id === "composite-barcode-product");
  assert.equal(validEan13(saved.bar), true, saved.bar);
});

test("product codes can be edited manually while duplicate codes remain rejected", () => {
  let state = createDefaultSnapshot();
  state = save(state, "editable-product-code", {
    id: "editable-product-code", code: "PRD-000001", n: "منتج قابل لتعديل الكود",
    bar: "622000000902", cat: "اختبار", unit: "قطعة", cost: 5, price: 10,
    min: 0, stock: { "branch-main": 1 }, kind: "stock", variants: []
  });
  const saved = state.items.find(item => item.id === "editable-product-code");
  state = save(state, "editable-product-code-update", { ...saved, code: "MY-CUSTOM-CODE" });
  assert.equal(state.items.find(item => item.id === "editable-product-code").code, "MY-CUSTOM-CODE");
  assert.throws(() => save(state, "duplicate-product-code", {
    id: "duplicate-product-code", code: "MY-CUSTOM-CODE", n: "منتج بكود مكرر",
    bar: "622000000903", cat: "اختبار", unit: "قطعة", cost: 5, price: 10,
    min: 0, stock: { "branch-main": 1 }, kind: "stock", variants: []
  }), /الكود أو الباركود مسجل من قبل/);
});

