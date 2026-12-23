import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const barcodeWorkspace = readFileSync(new URL("../components/barcode-label-workspace.tsx", import.meta.url), "utf8");

test("product code field keeps its generated default but allows manual editing", () => {
  assert.ok(workspace.includes('<Field label="كود المنتج (تلقائي ويمكن تعديله)"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required />'));
  assert.ok(!workspace.includes('<Field label="كود المنتج (تلقائي)"><TextInput value={form.code} readOnly'));
});

test("barcode workspace supports independent item, variant and unit labels with print and PDF actions", () => {
  assert.ok(workspace.includes("<BarcodeLabelWorkspace"));
  assert.ok(barcodeWorkspace.includes('target: "item"'));
  assert.ok(barcodeWorkspace.includes('target: "variant:" + variant.id'));
  assert.ok(barcodeWorkspace.includes('target: "unit:" + unit.id'));
  assert.ok(barcodeWorkspace.includes("إضافة للسلة"));
  assert.ok(barcodeWorkspace.includes("طباعة هذا الباركود"));
  assert.ok(barcodeWorkspace.includes("حفظ PDF مستقل"));
  assert.ok(barcodeWorkspace.includes('saveDocumentPdf({ purpose: "label", fileName: "Barcode-" + target.barcode + ".pdf" })'));
  assert.ok(barcodeWorkspace.includes('printWebDocument("label", getPrintProfile())'));
  assert.ok(barcodeWorkspace.includes("onCreateBarcode(selectedItem)"));
});

test("barcode designer provides searchable stock, categories, live preview, basket quantities and field controls", () => {
  assert.ok(barcodeWorkspace.includes("بحث أو مسح باركود"));
  assert.ok(barcodeWorkspace.includes('onKeyDown={(event) => { if (event.key === "Enter")'));
  assert.ok(barcodeWorkspace.includes("كل التصنيفات"));
  assert.ok(barcodeWorkspace.includes("سلة الطباعة"));
  assert.ok(barcodeWorkspace.includes("إجمالي الملصقات"));
  assert.ok(barcodeWorkspace.includes("معاينة حية"));
  assert.ok(barcodeWorkspace.includes("مصمم الملصق"));
  assert.ok(barcodeWorkspace.includes("FIELD_ROWS.map"));
  assert.ok(barcodeWorkspace.includes("barcodeHeight"));
  assert.ok(barcodeWorkspace.includes('labelDesign: next'));
  assert.ok(barcodeWorkspace.includes("استعادة الافتراضي"));
});
