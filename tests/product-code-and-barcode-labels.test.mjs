import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("product code field keeps its generated default but allows manual editing", () => {
  assert.ok(workspace.includes('<Field label="كود المنتج (تلقائي ويمكن تعديله)"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required />'));
  assert.ok(!workspace.includes('<Field label="كود المنتج (تلقائي)"><TextInput value={form.code} readOnly'));
});

test("barcode workspace supports item, variant and unit labels with print and PDF actions", () => {
  const barcodeWorkspace = readFileSync(new URL("../components/barcode-label-workspace.tsx", import.meta.url), "utf8");
  assert.ok(workspace.includes("import BarcodeLabelWorkspace"));
  assert.ok(workspace.includes("<BarcodeLabelWorkspace"));
  assert.ok(barcodeWorkspace.includes('target: "item"'));
  assert.ok(barcodeWorkspace.includes('target: "variant:" + variant.id'));
  assert.ok(barcodeWorkspace.includes('target: "unit:" + unit.id'));
  assert.ok(barcodeWorkspace.includes("إضافة للسلة"));
  assert.ok(barcodeWorkspace.includes("طباعة هذا الباركود"));
  assert.ok(barcodeWorkspace.includes("حفظ PDF مستقل"));
  assert.ok(barcodeWorkspace.includes('saveDocumentPdf({ purpose: "label", fileName: "Barcode-" + target.barcode + ".pdf" })'));
  assert.ok(barcodeWorkspace.includes('const dispatchPrint = useCallback(async (fileName?: string) => {'));
  assert.ok(barcodeWorkspace.includes('await saveDocumentPdf({ purpose: "label", fileName });'));
  assert.ok(!barcodeWorkspace.includes("printWebDocument"));
  assert.ok(barcodeWorkspace.includes("page-break-after:always"));
  assert.ok(barcodeWorkspace.includes("page-break-after:auto"));
  assert.ok(barcodeWorkspace.includes("html,body{height:0"));
  assert.ok(barcodeWorkspace.includes("rrr-barcode-print-output"));
  assert.ok(barcodeWorkspace.includes("onCreateBarcode(selectedItem)"));
});

test("barcode designer provides searchable stock, live preview, basket quantities and field controls", () => {
  const barcodeWorkspace = readFileSync(new URL("../components/barcode-label-workspace.tsx", import.meta.url), "utf8");
  assert.ok(barcodeWorkspace.includes("بحث أو مسح باركود"));
  assert.ok(barcodeWorkspace.includes('onKeyDown={(event) => { if (event.key === "Enter")'));
  assert.ok(barcodeWorkspace.includes("سلة الطباعة"));
  assert.ok(barcodeWorkspace.includes("إجمالي الملصقات"));
  assert.ok(barcodeWorkspace.includes("معاينة"));
  assert.ok(barcodeWorkspace.includes("مصمم الملصق"));
  assert.ok(barcodeWorkspace.includes("FIELD_ROWS.map"));
  assert.ok(barcodeWorkspace.includes("barcodeHeight"));
  assert.ok(barcodeWorkspace.includes('labelDesign: next'));
  assert.ok(barcodeWorkspace.includes("استعادة الافتراضي"));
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
