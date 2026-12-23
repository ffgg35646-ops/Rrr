import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("product code field keeps its generated default but allows manual editing", () => {
  assert.ok(workspace.includes('<Field label="كود المنتج (تلقائي ويمكن تعديله)"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required />'));
  assert.ok(!workspace.includes('<Field label="كود المنتج (تلقائي)"><TextInput value={form.code} readOnly'));
});

test("each product, variant and unit barcode has its own print and PDF actions", () => {
  const start = workspace.indexOf("function BarcodeScreen()");
  const end = workspace.indexOf("function FinanceAccountingScreen()", start);
  assert.ok(start >= 0 && end > start, "BarcodeScreen should exist as its own screen");
  const screen = workspace.slice(start, end);
  assert.ok(screen.includes('const [barcodeTarget, setBarcodeTarget] = useState("item")'));
  assert.ok(screen.includes('const barcode = unitId ? (unit?.barcode || "") : variantId ? (variant?.bar || "") : (item?.bar || "")'));
  assert.ok(screen.includes('value={"variant:" + entry.id}'));
  assert.ok(screen.includes('value={"unit:" + entry.id}'));
  assert.ok(screen.includes('run("item.save", { item: itemToSave })'));
  assert.ok(screen.includes("إنشاء باركود لهذا الاختيار"));
  assert.ok(screen.includes('printDocument("label")'));
  assert.ok(screen.includes('saveDocumentPdf({ purpose: "label", fileName: pdfFileName })'));
  assert.ok(screen.includes("طباعة هذا الباركود"));
  assert.ok(screen.includes("حفظ PDF لهذا الباركود"));
  assert.ok(screen.includes("الخدمات لا تحتاج إلى باركود مخزني"));
});
