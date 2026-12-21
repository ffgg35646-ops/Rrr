import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("new invoice automatically starts with the first available product line", () => {
  assert.match(source, /if \(!editorOpen \|\| editorView !== "create" \|\| editingInvoiceId \|\| draftId \|\| isReturn \|\| cart\.length > 0 \|\| autoAddedFirstLineRef\.current\) return/);
  assert.match(source, /const firstItem = selectableItems\.find/);
  assert.match(source, /autoAddedFirstLineRef\.current = true/);\n  assert.match(source, /setCart\(\[firstLine\]\)/);
});

test("adding a product appends another invoice line, including the same product when selected", () => {
  assert.match(source, /setCart\(\(old\) => \[\.\.\.old, newLine\]\)/);
  assert.doesNotMatch(source, /هذا المنتج موجود بالفعل في الفاتورة؛ عدّل كميته من الجدول/);
});

test("issuing an invoice opens its saved invoice preview immediately", () => {
  assert.match(source, /if \(saved\) \{\s*setViewDocId\(invoice\.id\);\s*setViewTab\("invoice"\);\s*setEditorOpen\(false\);/);
});
