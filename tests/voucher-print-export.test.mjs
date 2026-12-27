import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("voucher PDF export targets only the requested voucher and forces the prepared A4 print flow", () => {
  const printLib = readFileSync(new URL("../lib/desktop-print.ts", import.meta.url), "utf8");
  assert.match(printLib, /export type VoucherPrintTarget = "payment-voucher" \| "supplier-voucher" \| "expense-voucher"/);
  assert.match(printLib, /"payment-voucher": "\.payment-print-sheet"/);
  assert.match(printLib, /"supplier-voucher": "\.supplier-voucher-document"/);
  assert.match(printLib, /"expense-voucher": "#expenseVoucherPrintArea"/);
  assert.match(printLib, /body \* \{ visibility: hidden !important; \}/);
  assert.match(printLib, /\$\{selector\}, \$\{selector\} \* \{ visibility: visible !important; \}/);
  assert.match(printLib, /saveDocumentPdf\(\{ purpose: "a4", fileName: options\.fileName \}\)/);
  assert.match(printLib, /export async function printVoucherDocument\(target: VoucherPrintTarget\)/);
  assert.match(printLib, /await printDocument\("a4"\)/);
  assert.match(printLib, /silent: options\.silent \?\? purpose === "receipt"/);
  assert.match(printLib, /finally \{\s*style\.remove\(\);\s*\}/);
});

test("customer, supplier, and general expense vouchers use the isolated print target", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /printVoucherDocument\("payment-voucher"\)/);
  assert.match(workspace, /printDocument\("receipt", \{ documentId: invoice\.id, silent: false \}\)/);
  assert.match(workspace, /saveVoucherDocumentPdf\("payment-voucher"\)/);
  assert.match(workspace, /saveVoucherDocumentPdf\("supplier-voucher"\)/);
  assert.match(workspace, /saveVoucherDocumentPdf\("expense-voucher"\)/);
});


test("POS confirmation mounts the receipt before opening the native print dialog", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /setReceiptId\(invoice\.id\)/);
  assert.match(workspace, /receiptPreviewOpen \|\| pendingPrint/);
  assert.match(workspace, /await printDocument\("receipt", \{ documentId: receipt\.id, silent: false \}\)/);
  assert.match(workspace, /setPendingPrint\(shouldPrintReceipt\)/);
});
