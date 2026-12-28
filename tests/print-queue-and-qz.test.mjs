import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const printer = readFileSync(new URL("../desktop/printer.cjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
const preload = readFileSync(new URL("../desktop/preload.cjs", import.meta.url), "utf8");
const printClient = readFileSync(new URL("../lib/desktop-print.ts", import.meta.url), "utf8");
const qzClient = readFileSync(new URL("../lib/qz-web-print.ts", import.meta.url), "utf8");
const qzSign = readFileSync(new URL("../app/api/printing/qz/sign/route.ts", import.meta.url), "utf8");
const printSettings = readFileSync(new URL("../components/desktop-printer-settings.tsx", import.meta.url), "utf8");
const erpWorkspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const invoiceScreen = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("Electron printing stores queued files in user data and retries only the named printer", () => {
  assert.match(printer, /path\.join\(app\.getPath\("userData"\), "print-spool"\)/);
  assert.match(printer, /function enqueuePrintJob/);
  assert.match(printer, /function processPrintQueue/);
  assert.match(printer, /nextAttemptAt = Date\.now\(\) \+/);
  assert.match(printer, /دون تحويلها لطابعة أخرى/);
  assert.match(printer, /find\(\(item\) => item\.name === printerName\)/);
  assert.doesNotMatch(printer, /getQueuePrinter[\s\S]{0,700}printers\[0\]/);
});

test("visible print buttons export PDF while automatic receipt printing remains unchanged", () => {
  assert.doesNotMatch(erpWorkspace, /onClick=\{\(\) => void printDocument/);
  assert.match(erpWorkspace, /onClick=\{\(\) => void saveDocumentPdf\(\)\}>طباعة/);
  assert.match(erpWorkspace, /printDocument\("receipt", \{ documentId: receipt\.id \}\)/);
  assert.match(invoiceScreen, /await saveDocumentPdf\(\{ purpose: "a4", fileName: "فاتورة-" \+ printDocId \+ "\.pdf" \}\)/);
});

test("Web POS mounts the confirmed receipt and prints only the selected document", () => {
  assert.match(erpWorkspace, /const hasDesktopBridge = Boolean\(\(window as Window & \{ rrrDesktop\?: unknown \}\)\.rrrDesktop\)/);
  assert.match(erpWorkspace, /const shouldShowReceipt = !hasDesktopBridge \|\| posSettings\.showInvoiceAfterCreate === true \|\| previewBeforePrint/);
  assert.match(erpWorkspace, /setReceiptId\(shouldShowReceipt \? invoice\.id : ""\)/);
  assert.match(printClient, /receipt: "#posReceiptPdfArea"/);
  assert.match(printClient, /\.rrr-invoice-print-host \.rrr-invoice-print-document/);
  assert.match(printClient, /const source = browserPrintTarget\(purpose\)/);
  assert.match(printClient, /printWindow\.print\(\)/);
  assert.match(printClient, /frame\.style\.cssText = "position:fixed;left:-100000px;top:0;width:100vw;height:100vh/);
  const pdfExport = printClient.slice(printClient.indexOf("export async function saveDocumentPdf"));
  assert.match(pdfExport, /await printBrowserDocument\(options\.purpose \|\| "a4", options\.fileName\)/);
  assert.doesNotMatch(pdfExport, /window\.print\(\)/);
});

test("Electron queue starts with the app and exposes list, retry and remove controls", () => {
  assert.match(main, /printerService\.startQueueProcessor\?\.\(\)/);
  assert.match(main, /printerService\.stopQueueProcessor\?\.\(\)/);
  assert.match(preload, /getPrintQueue: \(\) => ipcRenderer\.invoke\("rrr:print:queue:list"\)/);
  assert.match(preload, /retryPrintJob:/);
  assert.match(preload, /removePrintJob:/);
  assert.match(printer, /rrr:print:queue:list/);
  assert.match(printer, /rrr:print:queue:retry/);
  assert.match(printer, /rrr:print:queue:remove/);
});

test("A4 printing stays separate, Windows PDF saves a file, and thermal receipts stay queued", () => {
  assert.match(printClient, /getSavedPrinterName\(purpose\)/);
  assert.match(printClient, /bridge\.printCurrentPage\(/);
  assert.match(printClient, /silent: options\.silent \?\? purpose === "receipt"/);
  assert.match(printClient, /export async function saveDocumentPdf/);
  assert.match(printClient, /await printBrowserDocument\(purpose\)/);
  const pdfExport = printClient.slice(printClient.indexOf("export async function saveDocumentPdf"));
  assert.match(pdfExport, /bridge\?\.saveCurrentPagePdf/);
  assert.match(pdfExport, /purpose: options\.purpose \|\| "a4"/);
  assert.match(pdfExport, /fileName: options\.fileName/);
  assert.match(pdfExport, /if \(result\.canceled\) return/);
  assert.match(pdfExport, /تم حفظ ملف PDF بنجاح/);
  assert.doesNotMatch(pdfExport, /bridge\?\.printCurrentPage/);
  assert.doesNotMatch(pdfExport, /silent: false/);
  assert.match(printer, /if \(options\.silent === false\)/);
  assert.match(printer, /silent: false/);
  assert.match(printClient, /PRINTED_DOCUMENTS_KEY/);
  assert.match(printClient, /isCopy = previousPrintCount > 0/);
  assert.match(printer, /settings\.isCopy \? "نسخة"/);
  assert.match(qzClient, /rrr-qz-copy/);
  assert.match(printSettings, /receiptPrinter/);
  assert.match(printSettings, /a4Printer/);
  assert.match(printSettings, /labelPrinter/);
  assert.match(printSettings, /kitchenPrinter/);
  assert.match(printClient, /const previousTitle = document\.title/);
  assert.match(preload, /saveCurrentPagePdf: \(options\) => ipcRenderer\.invoke\("rrr:print:pdf", options \|\| \{\}\)/);
  assert.match(printer, /purpose: options\.purpose \|\| options\.settings\?\.purpose \|\| "a4"/);
  assert.match(printer, /if \(hasPrintPurpose\) await preparePageForPrinting\(event\.sender, settings\)/);
  assert.match(printer, /if \(hasPrintPurpose\) await removePrintProfile\(event\.sender\)/);
  assert.match(printer, /safeFileName \+ "\.pdf"/);
  assert.match(qzClient, /content\.classList\.remove\("barcode-print-output"\)/);
  assert.match(qzClient, /min-height:" \+ labelHeight \+ "mm/);
});
test("QZ web queue is persistent, does not switch printers, and protects signing", () => {
  assert.match(qzClient, /rrr\.qz-print-queue\.v1/);
  assert.match(qzClient, /localStorage\.setItem\(WEB_QUEUE_KEY/);
  assert.match(qzClient, /if \(String\(printerName \|\| ""\) !== job\.printerName\)/);
  assert.match(qzSign, /verifySession/);
  assert.match(qzSign, /getActiveDevice/);
  assert.match(qzSign, /RSA-SHA512/);
  assert.match(qzSign, /rateLimitExceeded/);
});

test("print queues are bounded and preserve user-selected copies, margins and labels", () => {
  assert.match(printer, /state\.pending\.length >= 100/);
  assert.match(printer, /200 \* 1024 \* 1024/);
  assert.match(printer, /copies: settings\.purpose === "label" \? 1 : settings\.copies/);
  assert.doesNotMatch(printer, /page-break-after:/);
  assert.doesNotMatch(qzClient, /page-break-after:/);
  assert.match(printer, /settings\.marginTop/);
  assert.match(printSettings, /scaleBarcodeEnabled/);
});
