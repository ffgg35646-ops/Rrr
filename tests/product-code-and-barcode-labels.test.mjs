import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("product code field keeps its generated default but allows manual editing", () => {
  assert.match(
    workspace,
    /<Field label="كود المنتج \\(تلقائي ويمكن تعديله\\)"><TextInput value={form\.code} onChange=\{\(e\) => set\("code", e\.target\.value\)\} required \/>/
  );
  assert.doesNotMatch(workspace, /<Field label="كود المنتج \\(تلقائي\\)"><TextInput value=\{form\.code\} readOnly/);
});

test("barcode label screen creates and saves a missing barcode from the selected product", () => {
  const start = workspace.indexOf("function BarcodeScreen()");
  const end = workspace.indexOf("function FinanceAccountingScreen()", start);
  assert.ok(start >= 0 && end > start, "BarcodeScreen should exist as its own screen");
  const screen = workspace.slice(start, end);
  assert.match(screen, /const createBarcode = async/);
  assert.match(screen, /run\("item\\.save", \\{ item: itemToSave \\}\\)/);
  assert.match(screen, /إنشاء باركود للمنتج/);
  assert.match(screen, /طباعة الملصقات/);
  assert.match(screen, /variantId \\? \\(variant\\?\\.bar \\|\\| ""\\) : \\(item\\?\\.bar \\|\\| ""\\)/);
  assert.match(screen, /الخدمات لا تحتاج إلى باركود مخزني/);
});
