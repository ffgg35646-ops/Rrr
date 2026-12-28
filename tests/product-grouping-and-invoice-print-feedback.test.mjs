import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("product register groups rows by the full nested category path", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(workspace, /const categoryGroups = Array\.from\(new Set\(visible\.map/);
  assert.match(workspace, /categoryGroups\.flatMap/);
  assert.match(workspace, /className="erp-category-heading"/);
  assert.match(css, /\.erp-category-heading td/);
});

test("invoice print and PDF failures produce visible feedback", () => {
  const screen = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /catch \(error\)/);
  assert.match(screen, /تعذرت طباعة الفاتورة أو حفظها PDF/);
  assert.match(screen, /getUserFacingError\(error/);
});

test("POS confirmation uses the exact shared sales invoice document for printing and PDF", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const invoice = readFileSync(new URL("../components/invoice-print-document.tsx", import.meta.url), "utf8");
  assert.match(workspace, /setPrintInvoice\(invoice\)/);
  assert.match(workspace, /printDocument\("a4", \{ documentId: printInvoice\.id, silent: false \}\)/);
  assert.match(workspace, /saveDocumentPdf\(\{ purpose: "a4", fileName: "فاتورة-"/);
  assert.match(workspace, /<InvoicePrintDocument doc=\{receipt\}/);
  assert.match(workspace, /<InvoicePrintDocument doc=\{\(printInvoice \|\| receipt\)!\}/);
  assert.match(invoice, /rrr-invoice-paper-table/);
  assert.match(invoice, /rrr-invoice-paper-totals/);
  assert.doesNotMatch(workspace, /posReceiptPdfArea|pos-receipt-sheet|receiptCodeParts/);
});
