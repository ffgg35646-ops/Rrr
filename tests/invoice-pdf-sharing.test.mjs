import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const invoiceUi = read("components/invoice-management-screen.tsx");
const workspace = read("components/erp-workspace.tsx");
const pdfBuilder = read("lib/invoice-pdf.ts");
const createShareRoute = read("app/api/invoice/share/route.ts");
const pdfRoute = read("app/api/invoice/[token]/pdf/route.ts");
const publicJsonRoute = read("app/api/invoice/[token]/route.ts");

test("invoice sharing creates a public invoice page without rasterizing a canvas", () => {
  assert.doesNotMatch(invoiceUi, /createInvoicePdf|pdfBase64|rrr-invoice-share-pdf-host/);
  assert.match(createShareRoute, /new URL\("\/invoice\/" \+ token, request\.url\)/);
  assert.doesNotMatch(createShareRoute, /pdfBase64|new Binary/);
  assert.ok(invoiceUi.includes("partyName: party?.n || String("));
  assert.match(invoiceUi, /navigator\.share\(\{ title: "فاتورة " \+ \(sharePdfDoc\.code \|\| sharePdfDoc\.id\), url: result\.url \}\)/);
  assert.match(invoiceUi, /"مشاركة الفاتورة"/);
  assert.match(workspace, /accessToken=\{authSession\?\.localUser[\s\S]*?deviceToken/);
});

test("browser PDF generator emits a paginated PDF using the invoice print template", () => {
  assert.match(pdfBuilder, /export async function createInvoicePdf\(element: HTMLElement\): Promise<Blob>/);
  assert.match(pdfBuilder, /return new Blob\(blobParts, \{ type: "application\/pdf" \}\)/);
  assert.match(pdfBuilder, /\/Subtype \/Image[\s\S]*?\/Filter \/DCTDecode/);
});

test("share API authenticates, validates branch access, and stores customer name with invoice data", () => {
  assert.match(createShareRoute, /verifySession\(bearerToken\(request\)\)/);
  assert.match(createShareRoute, /getActiveDevice\(request\)/);
  assert.match(createShareRoute, /collection(?:<[^>]+>)?\("shop_state"\)/);
  assert.match(createShareRoute, /randomBytes\(24\)\.toString\("hex"\)/);
  assert.match(createShareRoute, /SHARE_TTL_DAYS = 30/);
  assert.match(createShareRoute, /userBranchId !== branchId/);
  assert.match(createShareRoute, /body\.invoice\.partyName/);
  assert.match(createShareRoute, /customer: String/);
  assert.match(createShareRoute, /new URL\("\/invoice\/" \+ token, request\.url\)/);
  assert.doesNotMatch(createShareRoute, /pdfBase64|new Binary/);
  assert.match(invoiceUi, /invoice: \{[\s\S]*?partyName: party\?\.n/);
});

test("shared invoice URL serves invoice data without exposing storage internals", () => {
  assert.match(pdfRoute, /Content-Type": "application\/pdf"/);
  assert.match(pdfRoute, /Content-Disposition": "inline; filename=/);
  assert.match(pdfRoute, /expiresAt: \{ \$gt: new Date\(\) \}/);
  assert.match(publicJsonRoute, /storeId: 1, storeName: 1, code: 1, date: 1, total: 1, discount: 1, customer: 1, currencyCode: 1, lines: 1/);
  assert.match(publicJsonRoute, /snapshot\?\.systemSettings\?\.preferences\?\.baseCurrency/);
  assert.doesNotMatch(publicJsonRoute, /pdf: 1/);
});

test("PDF export inlines CORS-readable remote images and excludes blocked remote resources", () => {
  assert.match(pdfBuilder, /inlineOrRemoveExternalImages/);
  assert.match(pdfBuilder, /fetch\(url\.href, \{ mode: sameOrigin \?/);
  assert.match(pdfBuilder, /image\.removeAttribute\("src"\)/);
  assert.match(pdfBuilder, /await inlineOrRemoveExternalImages\(clone\)/);
  assert.match(pdfBuilder, /safeStyle = safeStyle\.replace\(match\[0\], "none"\)/);
  assert.match(pdfBuilder, /element\.querySelectorAll\("iframe, object, embed, video, audio"\)/);
});

test("PDF export retries a tainted canvas without unsafe image resources", () => {
  assert.match(pdfBuilder, /function isCanvasSecurityError/);
  assert.match(pdfBuilder, /name === "SecurityError"/);
  assert.match(pdfBuilder, /tainted|origin-clean|insecure canvas|cross-origin.*canvas|canvas.*cross-origin|toBlob.*security/i);
  assert.match(pdfBuilder, /function removeUnsafeImageResources/);
  assert.match(pdfBuilder, /querySelectorAll\("canvas, img/);
  assert.match(pdfBuilder, /removeUnsafeImageResources\(clone\)/);
  assert.match(pdfBuilder, /replace\(\/url/);
  assert.match(pdfBuilder, /exportSafetyStyle/);
  assert.match(pdfBuilder, /\[element, \.\.\.Array\.from\(element\.querySelectorAll\("\*"\)\)\]/);
  assert.match(pdfBuilder, /renderElementToCanvas\(element, true\)/);
  assert.match(pdfBuilder, /if \(!isCanvasSecurityError\(error\)\) throw error/);
});

test("primary interface accent uses sky blue rather than the previous green accent", () => {
  const css = read("app/globals.css");
  assert.match(css, /--pri:\s*#38bdf8/i);
  assert.doesNotMatch(css, /--pri:\s*#17b99a/i);
  const kpiTheme = css.slice(css.indexOf("/* Unified sky-blue accents for the home activity KPI cards. */"), css.indexOf("/* Product category grouping in the current nested category register. */"));
  assert.match(kpiTheme, /#38bdf8/i);
  assert.doesNotMatch(kpiTheme, /#34d399|#fb923c|#a7f3d0|#dcfce7/i);
});

test("shared invoice PDF print layout wraps Arabic content and fixes item table columns", () => {
  const css = read("app/globals.css");
  const sharedPdfLayout = css.slice(css.indexOf("/* Shared invoice PDF: isolate the printable document"));
  assert.match(sharedPdfLayout, /\.rrr-invoice-pdf-capture \.rrr-invoice-paper-table\s*\{[^}]*table-layout:\s*fixed/s);
  assert.match(sharedPdfLayout, /white-space:\s*normal\s*!important/);
  assert.match(sharedPdfLayout, /overflow-wrap:\s*anywhere\s*!important/);
  assert.match(sharedPdfLayout, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(sharedPdfLayout, /font-family:\s*Tahoma, Arial, sans-serif\s*!important/);
});

test("sidebar rail itself stays sky blue instead of petrol, with a separate selected state", () => {
  const css = read("app/globals.css");
  const sidebarOverride = css.slice(css.lastIndexOf("/* Final sidebar color override:"));
  assert.match(sidebarOverride, /\.sidebar\s*\{[^}]*background:\s*#38BDF8\s*!important/s);
  assert.match(sidebarOverride, /background-image:\s*none\s*!important/);
  assert.match(sidebarOverride, /\.sidebar \.nav-home\.active[\s\S]*?background:\s*#0EA5E9\s*!important/);
});


test("login page uses the sky-blue palette instead of petrol backgrounds", () => {
  const css = read("app/globals.css");
  const loginTheme = css.slice(css.lastIndexOf("/* Final login palette:"));
  assert.match(loginTheme, /\.system-login-page,[\s\S]*?background: linear-gradient\(135deg, #effaff 0%, #dff5ff 52%, #f7fcff 100%\) !important/);
  assert.match(loginTheme, /\.system-login-card,[\s\S]*?background: #ffffff !important/);
  assert.match(loginTheme, /\.system-login-submit,[\s\S]*?background: #38BDF8 !important/);
  assert.doesNotMatch(loginTheme, /#071d26|#173846|#102c38|#0c242e/i);
});


test("final loaded stylesheet keeps the complete sidebar rail sky blue", () => {
  const layout = read("app/layout.tsx");
  const finalCss = read("app/layout-fixes.css");
  assert.match(layout, /import "\.\/layout-fixes\.css"/);
  const finalSidebar = finalCss.slice(finalCss.lastIndexOf("/* Final sidebar palette override."));
  assert.match(finalSidebar, /\.app-shell \.sidebar\s*\{[^}]*background:\s*#38BDF8\s*!important/s);
  assert.match(finalSidebar, /background-image:\s*none\s*!important/);
  assert.match(finalSidebar, /\.app-shell \.sidebar \.nav-item\.active[\s\S]*?background:\s*#0EA5E9\s*!important/);
  assert.doesNotMatch(finalSidebar, /#173441|#112832|#1b4354/i);
});

test("shared invoice PDF totals keep Arabic labels and currency values aligned without wrapping", () => {
  const css = read("app/globals.css");
  const totalsLayout = css.slice(css.lastIndexOf("/* Shared invoice PDF totals:"));
  assert.match(totalsLayout, /\.rrr-invoice-pdf-capture \.rrr-invoice-paper-totals > div\s*\{[^}]*display: grid !important/s);
  assert.match(totalsLayout, /grid-template-columns: minmax\(0, 1fr\) auto !important/);
  assert.match(totalsLayout, /white-space: nowrap !important/);
  assert.match(totalsLayout, /direction: ltr !important/);
  assert.match(totalsLayout, /font-variant-numeric: tabular-nums !important/);
  assert.match(totalsLayout, /unicode-bidi: isolate !important/);
});

test("invoice sharing posts invoice data directly and opens the printable public invoice page", () => {
  const shareFlow = invoiceUi.slice(invoiceUi.indexOf("const shareInvoice"), invoiceUi.indexOf("const recordReceipt"));
  assert.match(shareFlow, /const apiPath = "\/api\/invoice\/share"/);
  assert.match(shareFlow, /invoiceId: sharePdfDoc\.id/);
  assert.doesNotMatch(shareFlow, /canvas|pdfBase64|toBlob/);
  assert.match(read("app/invoice/[token]/page.tsx"), /window\.print\(\)/);
});

test("sales invoices always use the generic customer label regardless of business specialization overrides", () => {
  const invoicePrint = read("components/invoice-print-document.tsx");
  assert.match(invoiceUi, /const counterpartyLabel = isSale \? "العميل" : \(textOverrides\["المورد"\] \|\| "المورد"\);/);
  assert.ok(invoiceUi.includes("counterpartyLabel={counterpartyLabel}"));
  assert.ok(invoicePrint.includes("<div><b>{counterpartyLabel}</b><span>{partyName}</span>"));
  assert.ok(invoicePrint.includes("حالة الفاتورة: {invoiceStatusLabel}"));
});

test("invoice Print button opens the native print dialog while PDF button saves a file", () => {
  assert.match(invoiceUi, /import \{ getPrintProfile, printDocument, saveDocumentPdf \}/);
  assert.match(invoiceUi, /if \(printAction === "print"\)\s*\{\s*await printDocument\("a4", \{ documentId: printDocId \}\);\s*\}\s*else\s*\{\s*await saveDocumentPdf\(/);
  assert.match(invoiceUi, /onClick=\{\(\) => printCurrent\(viewingDoc\)\}>طباعة/);
  assert.match(invoiceUi, /onClick=\{\(\) => savePdf\(viewingDoc\)\}>PDF/);
});

test("invoice PDF button saves a real PDF file on Windows while browser PDF keeps its native dialog", () => {
  assert.ok(invoiceUi.includes('await saveDocumentPdf({ purpose: "a4", fileName: "فاتورة-" + printDocId + ".pdf" })'));
  const printModule = read("lib/desktop-print.ts");
  assert.match(printModule, /if \(bridge\?\.saveCurrentPagePdf\)/);
  assert.match(printModule, /bridge\.saveCurrentPagePdf\(\{[\s\S]*?fileName: options\.fileName/);
  assert.match(printModule, /تم حفظ ملف PDF بنجاح/);
  assert.match(printModule, /if \(!bridge\?\.printCurrentPage\)/);
  assert.match(printModule, /window\.print\(\)/);
  assert.match(invoiceUi, /if \(printAction === "print"\)\s*\{\s*await printDocument\("a4", \{ documentId: printDocId \}\);\s*\}\s*else\s*\{\s*await saveDocumentPdf\(/);
});

test("Windows PDF export uses the Electron save dialog handler and preserves print-to-printer separately", () => {
  const printer = read("desktop/printer.cjs");
  const preload = read("desktop/preload.cjs");
  assert.match(preload, /saveCurrentPagePdf: \(options\) => ipcRenderer\.invoke\("rrr:print:pdf", options \|\| \{\}\)/);
  assert.match(printer, /ipcMain\.handle\("rrr:print:pdf", async \(event, options = \{\}\)/);
  assert.match(printer, /dialog\.showSaveDialog/);
  assert.match(printer, /event\.sender\.printToPDF\(/);
  assert.match(printer, /fs\.writeFileSync\(choice\.filePath, data\)/);
  assert.match(printer, /ipcMain\.handle\("rrr:print:page"/);
});

test("invoice PDF export replaces unsafe cloned canvases and blocks pseudo-element image resources", () => {
  assert.ok(pdfBuilder.includes('element.querySelectorAll("canvas").forEach((canvas) => canvas.remove())'));
  assert.ok(pdfBuilder.includes("pseudoSafetyStyle"));
  assert.ok(pdfBuilder.includes("*::before,*::after{background-image:none!important"));
});;

;

test("shared invoice page prints cleanly and keeps invoice number, date, and customer in separate fields", () => {
  const page = read("app/invoice/[token]/page.tsx");
  assert.match(page, /className="shared-invoice-page"/);
  assert.match(page, /<b>رقم الفاتورة<\/b>/);
  assert.match(page, /<b>التاريخ<\/b>/);
  assert.match(page, /<b>العميل<\/b>/);
  assert.match(page, /\.shared-invoice-page,\.shared-invoice-page \* \{ visibility:visible/);
  assert.match(page, /window\.print\(\)/);
});


test("cashier invoice PDF uses centered A4-width RTL layout instead of left-aligned overflow", () => {
  const invoicePrint = read("components/invoice-print-document.tsx");
  assert.match(invoicePrint, /<article dir="rtl" className=\{"rrr-invoice-print-document"/);
  const styles = read("app/globals.css");
  assert.match(styles, /\.rrr-invoice-print-host[\s\S]*?justify-content:center/);
  assert.match(styles, /\.rrr-invoice-print-document[\s\S]*?direction:rtl !important/);
  assert.match(styles, /width:210mm !important; max-width:210mm !important/);
  assert.match(styles, /\.rrr-invoice-paper-table \{ width:100% !important; table-layout:fixed !important; direction:rtl !important/);
});

 
test("cashier PDF print keeps totals and title on the RTL right side and declares A4 page size", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.rrr-invoice-paper-totals \{[^}]*margin-right:0; margin-left:auto;[^}]*direction:rtl/);
  assert.match(styles, /\.rrr-invoice-paper-title \{[^}]*text-align:right; direction:rtl/);
  assert.match(styles, /@page \{ size:A4 portrait; margin:0; \}/);
  assert.match(styles, /position:fixed !important; inset:0 !important/);
});
