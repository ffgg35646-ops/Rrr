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
