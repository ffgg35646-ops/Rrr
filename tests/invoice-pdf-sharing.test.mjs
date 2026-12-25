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

test("invoice sharing creates and shares a direct PDF URL, not invoice text", () => {
  assert.match(invoiceUi, /import \{ createInvoicePdf \} from "@\/lib\/invoice-pdf";/);
  assert.match(invoiceUi, /navigator\.share\(\{ title: "فاتورة " \+ \(sharePdfDoc\.code \|\| sharePdfDoc\.id\), url: result\.url \}\)/);
  assert.match(invoiceUi, /navigator\.clipboard\.writeText\(result\.url\)/);
  assert.match(invoiceUi, /"مشاركة PDF"/);
  assert.doesNotMatch(invoiceUi.slice(invoiceUi.indexOf("const shareInvoice"), invoiceUi.indexOf("const recordReceipt")), /navigator\.share\(\{[^}]*text:/);
  assert.match(workspace, /accessToken=\{authSession\?\.localUser[\s\S]*?deviceToken/);
});

test("browser PDF generator emits a paginated PDF using the invoice print template", () => {
  assert.match(pdfBuilder, /export async function createInvoicePdf\(element: HTMLElement\): Promise<Blob>/);
  assert.match(pdfBuilder, /return new Blob\(blobParts, \{ type: "application\/pdf" \}\)/);
  assert.match(pdfBuilder, /\/Subtype \/Image[\s\S]*?\/Filter \/DCTDecode/);
});

test("share API authenticates the user, checks the saved invoice and creates a 30-day random token", () => {
  assert.match(createShareRoute, /verifySession\(bearerToken\(request\)\)/);
  assert.match(createShareRoute, /getActiveDevice\(request\)/);
  assert.match(createShareRoute, /collection(?:<[^>]+>)?\("shop_state"\)/);
  assert.match(createShareRoute, /randomBytes\(24\)\.toString\("hex"\)/);
  assert.match(createShareRoute, /SHARE_TTL_DAYS = 30/);
  assert.match(createShareRoute, /new Binary\(pdfBytes\)/);
  assert.match(createShareRoute, /MAX_PDF_BYTES = 3 \* 1024 \* 1024/);
  assert.match(createShareRoute, /userBranchId !== branchId/);
  assert.match(createShareRoute, /const suppliedInvoice = body\?\.invoice/);
  assert.match(createShareRoute, /const invoice = savedInvoice \|\| suppliedInvoice/);
  assert.match(invoiceUi, /invoice: \{ id: sharePdfDoc\.id, name: sharePdfDoc\.name/);
});

test("shared invoice URL serves the stored bytes as a PDF and hides them from the JSON route", () => {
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

test("invoice sharing captures the exact selected invoice instead of the first mounted invoice screen", () => {
  assert.match(invoiceUi, /querySelectorAll<HTMLElement>\("\.rrr-invoice-pdf-capture"\)/);
  assert.match(invoiceUi, /node\.dataset\.invoiceId === sharePdfDoc\.id && node\.dataset\.invoiceName === sharePdfDoc\.name/);
  assert.match(invoiceUi, /data-invoice-id=\{sharePdfDoc\.id\} data-invoice-name=\{sharePdfDoc\.name\}/);
  assert.doesNotMatch(invoiceUi, /document\.querySelector\("\.rrr-invoice-pdf-capture \.rrr-invoice-print-document"\)/);
});

test("sales invoices always use the generic customer label regardless of business specialization overrides", () => {
  assert.match(invoiceUi, /const counterpartyLabel = isSale \? "العميل" : \(textOverrides\["المورد"\] \|\| "المورد"\);/);
  assert.match(invoiceUi, /<div><b>\{counterpartyLabel\}<\/b><span>\{party\?\.n \|\| "—"\}<\/span>/);
});
