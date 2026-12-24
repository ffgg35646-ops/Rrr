import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("product code field keeps its generated default but allows manual editing", () => {
  assert.ok(workspace.includes('<Field label="كود المنتج (تلقائي ويمكن تعديله)"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required />'));
  assert.ok(!workspace.includes('<Field label="كود المنتج (تلقائي)"><TextInput value={form.code} readOnly'));
});

test("barcode label screen creates and saves a missing barcode from the selected product", () => {
  const start = workspace.indexOf("function BarcodeScreen()");
  const end = workspace.indexOf("function FinanceAccountingScreen()", start);
  assert.ok(start >= 0 && end > start, "BarcodeScreen should exist as its own screen");
  const screen = workspace.slice(start, end);
  assert.ok(screen.includes("const createBarcode = async"));
  assert.ok(screen.includes('run("item.save", { item: itemToSave })'));
  assert.ok(screen.includes("إنشاء باركود للمنتج"));
  assert.ok(screen.includes("طباعة الملصقات"));
  assert.ok(screen.includes('const barcode = variantId ? (variant?.bar || "") : (item?.bar || "")'));
  assert.ok(screen.includes("الخدمات لا تحتاج إلى باركود مخزني"));
});


test("product form starts with equally sized name, description, categories and image fields", () => {
  const start = workspace.indexOf('<form className="erp-form-grid erp-product-form"');
  const end = workspace.indexOf('      </ErpModal>', start);
  assert.ok(start >= 0 && end > start, "product form should exist");
  const form = workspace.slice(start, end);
  const labels = ["اسم المنتج", "الوصف", "قسم المنتج", "صورة المنتج"];
  const positions = labels.map(label => form.indexOf('label="' + label + '"'));
  assert.ok(positions.every(position => position >= 0), "all four requested fields should exist");
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "requested fields should appear in the requested order");
  assert.match(form, /className="erp-product-primary-fields"/);
  assert.match(form, /className="erp-product-description"/);
  assert.match(form, /className="erp-product-image-input"/);
});

test("product form no longer exposes the sizes, colors and models editor and leaves barcode optional", () => {
  assert.doesNotMatch(workspace, /المقاسات والألوان والموديلات/);
  assert.doesNotMatch(workspace, /const addVariant =/);
  assert.ok(workspace.includes("باركود المصنع (اختياري)"));
  assert.ok(!workspace.includes("أدخل اسم المنتج والكود، وأدخل باركودًا رقميًا"));
});

test("product categories support unlimited nested levels and reject ancestry cycles", () => {
  const workspaceSource = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const shopSource = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  assert.ok(workspaceSource.includes("function categoryAncestors"));
  assert.ok(workspaceSource.includes("function categoryDescendants"));
  assert.ok(workspaceSource.includes('return categoryAncestors(snapshot, name).join(" / ");'));
  assert.ok(workspaceSource.includes("category !== editingCategory && !categoryDescendants(snapshot, editingCategory).includes(category)"));
  assert.ok(shopSource.includes("while (ancestor && !seen.has(ancestor))"));
  assert.ok(shopSource.includes("ancestor === previous"));
  assert.ok(shopSource.includes("const removed = new Set<string>([name])"));
  assert.ok(shopSource.includes("queue.push(entry)"));
});
