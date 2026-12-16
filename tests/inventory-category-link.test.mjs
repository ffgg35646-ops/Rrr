// Regression coverage for category persistence, legacy recovery, rename, and deletion.
import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot, normaliseSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload, id) => ({
  id, type, payload, createdAt: "2026-12-16T00:00:00.000Z"
});

function addCheeseItem() {
  return applyShopOperation(createDefaultSnapshot(), operation("item.save", {
    item: {
      id: "category-cheese-item",
      code: "CAT-CHEESE-1",
      n: "جبنة رومي",
      bar: "622000000991",
      cat: "الجبن",
      unit: "كيلو",
      cost: 80,
      price: 100,
      min: 0,
      stock: { "branch-main": 0 }
    }
  }, "save-cheese-item"));
}

test("saving an item registers its category for inventory and invoice selectors", () => {
  const state = addCheeseItem();
  assert.deepEqual(state.categories, ["الجبن"]);
  assert.equal(state.items[0].cat, "الجبن");
});

test("snapshot normalization restores categories from previously categorized items", () => {
  const base = createDefaultSnapshot();
  const restored = normaliseSnapshot({
    ...base,
    categories: [],
    items: [{
      id: "legacy-cheese",
      code: "LEG-CHEESE",
      n: "جبنة قديمة",
      bar: "622000000992",
      cat: "الجبن",
      unit: "كيلو",
      cost: 1,
      price: 2,
      min: 0,
      stock: { "branch-main": 0 }
    }]
  });
  assert.deepEqual(restored.categories, ["الجبن"]);
});

test("renaming a category updates linked items and deleting it clears the link", () => {
  let state = addCheeseItem();
  state = applyShopOperation(state, operation("category.save", {
    name: "الأجبان",
    previous: "الجبن"
  }, "rename-cheese-category"));
  assert.deepEqual(state.categories, ["الأجبان"]);
  assert.equal(state.items[0].cat, "الأجبان");

  state = applyShopOperation(state, operation("category.delete", {
    name: "الأجبان"
  }, "delete-cheese-category"));
  assert.deepEqual(state.categories, []);
  assert.equal(state.items[0].cat, "");
});
