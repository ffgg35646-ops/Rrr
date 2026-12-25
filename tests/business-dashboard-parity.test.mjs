import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");

test("every specialized business dashboard exposes sales, returns, purchases and receivables KPIs", () => {
  for (const label of [
    "فواتير المبيعات",
    "مرتجعات المبيعات",
    "فواتير المشتريات",
    "مرتجعات المشتريات",
    "مستحقات العملاء الآجلة",
    "مستحقات الموردين الآجلة",
    "طلبات الشحن المفتوحة",
    "طلبات الموافقة المعلقة"
  ]) assert.ok(dashboard.includes(label), "missing dashboard KPI: " + label);
});

test("specialized dashboard financial figures use the active domain source key", () => {
  assert.match(dashboard, /const activityScopeKey = getBusinessDomainSourceKey/);
  assert.match(dashboard, /financeEntries = useMemo\(\(\) => selected \? snapshot\.expenses\.filter\(\(entry\) => matchesActivityScope/);
  assert.match(dashboard, /domainSales = selected \? snapshot\.docs\.filter\(\(doc\) => doc\.name === "المبيعات" && matchesActivityScope\(doc\.sourceSystem\) && doc\.status !== "cancelled"/);
});

test("dashboard outstanding balances use paid amounts and treat deferred invoices as unpaid", () => {
  assert.match(dashboard, /const documentPaidAmount = \(doc: \(typeof snapshot\.docs\)\[number\]\)/);
  assert.match(dashboard, /doc\.paymentParts\.reduce\(\(sum, part\) => sum \+ Number\(part\.amount \|\| 0\), 0\)/);
  assert.match(dashboard, /return Number\(doc\.pay\) === -1 \? 0 : Number\(doc\.total \|\| 0\)/);
});

test("specialized dashboard includes period, collection, tax, product ranking and recent invoice analytics", () => {
  for (const label of [
    "مبيعات الشهر الحالي",
    "متوسط فاتورة البيع",
    "المبالغ المحصلة من المبيعات",
    "ضريبة المبيعات المسجلة",
    "الأصناف الأكثر مبيعاً",
    "آخر حركة فواتير"
  ]) assert.ok(dashboard.includes(label), "missing dashboard analytics: " + label);
  assert.match(dashboard, /domainMonthSales = domainSales\.filter/);
  assert.match(dashboard, /domainReturns\.forEach\(\(doc\) => doc\.cart\.forEach/);
  assert.match(dashboard, /recentDomainDocuments = \[\.\.\.domainSales, \.\.\.domainReturns, \.\.\.domainPurchases, \.\.\.domainPurchaseReturns\]/);
});


const homePage = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const ownerAdminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const globalStyles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("home dashboard removes the duplicate system label and local-save instruction from the top-level UI", () => {
  assert.doesNotMatch(homePage, /تشغيل السيستم/);
  assert.doesNotMatch(homePage, /البيانات الرئيسية/);
  assert.doesNotMatch(ownerAdminPage, /التحكم في كروت الصفحة الرئيسية لكل نظام/);
  assert.doesNotMatch(homePage, /تم الحفظ محليًا\. اضغط زر تحديث الطرف الآخر/);
  assert.doesNotMatch(homePage, /تغيير اسم المحل/);
});

test("home business identity shows the configured name with a domain-specific SVG icon", () => {
  assert.match(homePage, /className="business-identity-home-card" data-domain-key=\{auth\.user\.businessDomainKey \|\| "custom"\} aria-label="اسم المنشأة">/);
  assert.match(homePage, /business-domain-home-icon"><BusinessDomainIcon domainKey=\{auth\.user\.businessDomainKey/);
  assert.match(homePage, /restaurant: "M7 3v7/);
  assert.match(homePage, /supermarket: "M3 4h2l2\.2 11\.2/);
  assert.match(homePage, /restaurant: \{ background: "#fff0df", stroke: "#b85f28"/);
  assert.doesNotMatch(homePage, /businessSpecialization\) && <div/);
});

test("home KPI cards include readable typography and a data-derived comparison bar", () => {
  assert.match(homePage, /className="metric-visual"/);
  assert.match(homePage, /metricRatio/);
  assert.match(globalStyles, /dashboard-top-metrics \.metric-label[\s\S]*font-size:16px/);
  assert.match(globalStyles, /dashboard-top-metrics \.metric-value[\s\S]*font-size:clamp\(21px/);
});

test("home activity KPI cards use a consistent sky-blue accent", () => {
  assert.ok(globalStyles.includes(".app-shell .dashboard-top-metrics .metric-card {"));
  assert.ok(globalStyles.includes("rgba(56,189,248,.16)"));
  assert.ok(globalStyles.includes("#f0f9ff 58%,#e0f2fe 100%"));
  assert.ok(globalStyles.includes("linear-gradient(90deg,#7dd3fc 0%,#38bdf8 52%,#0284c7 100%)"));
  assert.doesNotMatch(globalStyles, /#a7f3d0|#fdba74|#d1fae5/);
});

test("home topbar hides connection and manual-update labels while preserving an accessible sync icon", () => {
  const topbarStart = homePage.indexOf('<header className="topbar">');
  const topbarEnd = homePage.indexOf("</header>", topbarStart);
  assert.ok(topbarStart >= 0 && topbarEnd > topbarStart, "home topbar should exist");
  const topbar = homePage.slice(topbarStart, topbarEnd);
  assert.doesNotMatch(topbar, /connection-chip|متصل|تحديث يدوي|التلقائي مفعل/);
  assert.match(topbar, /aria-label="مزامنة البيانات"/);
  assert.match(topbar, /className="sync-button"[\s\S]*?disabled=\{manualSyncBusy\}>↻<\/button>/);
});

test("home removes the redundant dashboard status caption and gives the business identity a centered glass treatment", () => {
  assert.doesNotMatch(homePage, /لوحة التحكم الرئيسية|كل بياناتك متزامنة|أنت تعمل دون اتصال/);
  assert.match(globalStyles, /business-identity-home-card[\s\S]*width:min\(52%,680px\)/);
  assert.match(globalStyles, /justify-content:center/);
  assert.match(globalStyles, /backdrop-filter:blur\(16px\) saturate\(140%\)/);
  assert.match(globalStyles, /business-domain-name-float 4\.2s ease-in-out infinite/);
  assert.match(globalStyles, /translateY\(-5px\)/);
  assert.match(globalStyles, /@media\(max-width:760px\)[\s\S]*business-identity-home-card \{ width:100%; min-width:0/);
});

test("product description stays compact despite shared multiline textarea rules", () => {
  const productForm = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const layoutFixes = readFileSync(new URL("../app/layout-fixes.css", import.meta.url), "utf8");
  assert.match(productForm, /className="erp-product-description"[^>]*rows=\{1\}/);
  assert.match(layoutFixes, /\.erp-workspace \.erp-product-primary-fields \.erp-product-description[\s\S]*min-height:42px !important/);
});


test("sidebar and primary action buttons use the requested sky-blue theme", () => {
  assert.match(globalStyles, /\.app-shell \.sidebar \{[\s\S]*?background: #38BDF8 !important/);
  assert.match(globalStyles, /\.app-shell \.erp-action--primary,[\s\S]*?background: #38BDF8 !important/);
  assert.match(globalStyles, /\.app-shell \.sidebar \.nav-home\.active[\s\S]*?background: #0EA5E9 !important/);
});
