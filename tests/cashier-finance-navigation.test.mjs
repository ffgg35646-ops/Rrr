import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [app, workspace, styles, catalogue, shopData] = await Promise.all([
  readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  readFile(new URL("../lib/platform-catalog.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/shop-data.ts", import.meta.url), "utf8")
]);

test("cashier route opens POS and scanner resolves product, variant, unit and scale barcodes", () => {
  assert.ok(workspace.includes('if (page === "نظام الكاشير") return <Stable.PosScreen />'));
  assert.ok(workspace.includes("const scanPosBarcode = (rawValue: string)"));
  assert.ok(workspace.includes("parseScaleBarcode(code, scaleSettings as Parameters<typeof parseScaleBarcode>[1])"));
  assert.ok(workspace.includes("...getPrintProfile()"));
  assert.ok(workspace.includes("entry.unit.barcode"));
  assert.ok(workspace.includes("entry.variant.bar"));
  assert.ok(workspace.includes('String(item.bar || "") === code'));
  assert.ok(workspace.includes("setUnknownBarcode(code)"));
});
test("supplier list is the only supplier navigation page and add opens from within it", () => {
  assert.match(app, /"المشتريات": \[[^\]]*"الموردون"[^\]]*"مدفوعات الموردين"/);\n  assert.doesNotMatch(app, /"المشتريات": \[[^\]]*"السداد"/);
  assert.doesNotMatch(app, /"المشتريات": \[[^\]]*"إضافة مورد"/);
  assert.match(app, /"المبيعات": \["إضافة فاتورة", "إضافة فاتورة بيع"\]/);
  assert.match(app, /"المشتريات": \["إضافة فاتورة شراء"\]/);
  assert.match(app, /"الموردون": \[[^\]]*"المشتريات"/);
  assert.match(app, /"إضافة مورد": \[[^\]]*"الموردون"/);
  assert.match(app, /"الموردون":"المشتريات"/);
  assert.match(workspace, /if \(page === "الموردون"\) return <Stable\.SupplierAddScreen \/>/);
  assert.match(workspace, /if \(page === "إضافة مورد"\) return <Stable\.SupplierAddScreen \/>/);
  assert.match(workspace, /setSupplierFormOpen\(true\)/);
});

test("refresh restores the current page for the signed-in user and business domain", () => {
  assert.match(app, /activePageStorageKey = auth \? "rrr\.activePage\.v1:"/);
  assert.match(app, /sessionStorage\.getItem\(activePageStorageKey\)/);
  assert.match(app, /sessionStorage\.setItem\(activePageStorageKey, activePage\)/);
});
test("each treasury has an individual movement register and shared legacy codes are flagged", () => {
  assert.match(workspace, /selectedTreasuryTransactions = selectedTreasuryLedger/);
  assert.match(workspace, /سجل الحركات/);
  assert.match(workspace, /تنبيه: كود الحساب مشترك/);
  assert.match(shopData, /لا يمكن مشاركة كود الحساب بين أكثر من خزينة/);
  assert.match(shopData, /treasuryId: expense\.treasuryId, treasuryName: expense\.treasuryName/);
});
test("treasury movement register includes journal lines without duplicating source transactions", () => {
  assert.match(workspace, /snapshot\.journalEntries \|\| \[\]/);
  assert.match(workspace, /line\.account === selectedTreasuryLedger\.code/);
  assert.match(workspace, /representedSources\.has\(entry\.sourceDocumentId\)/);
});
test("finance pages render directly after being selected from the main sidebar", () => {
  assert.doesNotMatch(workspace, /FinanceWorkspaceFrame|FINANCE_WORKSPACE_GROUPS/);
  assert.match(workspace, /const contentPage=page==="الخزينة والمالية"\?"المالية والمحاسبة":page/);
  assert.match(workspace, /if \(contentPage === "الخزينة"\) return <Stable\.AccountScreen/);
  assert.ok(shopData.includes('case "finance.period.reopen"'));
  assert.match(workspace, /يمكن إعادة فتح أحدث فترة مغلقة فقط/);
  assert.match(workspace, /إعادة فتح الفترة/);
});

test("supplier list and cashier core pages are protected from global platform hiding", () => {
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS = new Set\(\["page:الموردون", "page:نقاط البيع"\]\)/);
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS\.has\(item\.id\) \? true/);
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS\.has\(pageId\)/);
  assert.doesNotMatch(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS = new Set\([^\n]*page:إضافة مورد/);
});


test("checks follow deposit/delivery and final settlement lifecycle with bank account binding", () => {
  assert.match(shopData, /"تم الإيداع"/);
  assert.match(shopData, /"تم التسليم"/);
  assert.match(shopData, /"تم التحصيل"/);
  assert.match(shopData, /"قيد التجهيز"/);
  assert.match(shopData, /treasuryId, treasuryName: treasury\.name/);
  assert.match(shopData, /check\.statusHistory/);
  assert.match(shopData, /check-reversal:/);
  assert.match(shopData, /عكس تسوية شيك مرتد/);
  assert.match(workspace, /الحساب البنكي/);
  assert.match(workspace, /تم الإيداع/);
  assert.match(workspace, /تم التسليم/);
  assert.match(workspace, /تم التحصيل/);
});

test("bank reconciliation is scoped to a selected bank treasury and its ledger account", () => {
  assert.match(shopData, /payload\.treasuryId/);
  assert.match(shopData, /treasury\.code/);
  assert.match(shopData, /treasuryId: treasury\.id, treasuryName: treasury\.name/);
  assert.match(workspace, /snapshot\.matches\.filter\(\(entry\) => entry\.treasuryId === treasuryId\)/);
  assert.match(workspace, /line\.account === selectedTreasury\.code/);
  assert.match(workspace, /رصيد الدفاتر في التاريخ المحدد/);
});


test("check amount entry accepts whole amounts and formatted decimal amounts", () => {
  assert.match(workspace, /type="text" inputMode="decimal" value=\{amount\}/);
  assert.match(workspace, /مثال: 100 أو 200 أو 1,000\.01/);
  assert.match(workspace, /replace\(\/\[٠-٩\]\/g/);
  assert.match(workspace, /replace\(\/\[٬,\]\/g, ""\)/);
  assert.match(workspace, /checkAmount <= 0/);
  assert.match(workspace, /amount: checkAmount/);
});


test("finance ledger remains a direct sidebar page with its correct label", () => {
  assert.match(app, /"الخزينة والمالية": \[[^\]]*"كشف حساب تفصيلي"/);
  assert.match(catalogue, /"الخزينة والمالية": \[[^\]]*"كشف حساب تفصيلي"/);
  assert.match(workspace, /if \(contentPage === "كشف حساب تفصيلي"\) return <Stable\.CashLedger \/>/);
  assert.doesNotMatch(workspace, /"كشف حساب الأستاذ"|\["كشف حساب تفصيلي", "الأستاذ"\]/);
});

test("customer and supplier payment forms auto-select the only eligible treasury", () => {
  assert.match(workspace, /selectedTreasuryOptions\.length === 1 \? selectedTreasuryOptions\[0\] : undefined/);
  assert.match(workspace, /const selectedSupplierTreasury = supplierTreasuryOptions\.find/);
  assert.match(workspace, /supplierTreasuryOptions\.length === 1 \? supplierTreasuryOptions\[0\] : undefined/);
  assert.match(workspace, /value=\{treasuryId\} onChange=\{\(event\) => setTreasuryId\(event\.target\.value\)\}/);
  assert.match(workspace, /value=\{supplierTreasuryId\} onChange=\{\(event\) => setSupplierTreasuryId\(event\.target\.value\)\}/);
  assert.match(workspace, /اختر الحساب الذي سيستقبل \/ يصرف المبلغ/);
  assert.match(workspace, /اختر الحساب الذي سيخرج منه \/ يستقبل المبلغ/);
  assert.match(workspace, /disabled=\{selectedTreasuryOptions\.length === 1\}/);
  assert.match(workspace, /disabled=\{supplierTreasuryOptions\.length === 1\}/);
  assert.match(workspace, /تم اختيار الحساب تلقائيًا لأنه الحساب الوحيد المتاح/);
});

test("general income and expense operations use matching detailed revenue or expense accounts", () => {
  assert.match(workspace, /entry\.code\.startsWith\(kind === "مصروف" \? "5" : "4"\)/);
  assert.match(workspace, /label=\{kind === "مصروف" \? "حساب المصروف" : "حساب الإيراد"\}/);
  assert.match(workspace, /لن يُسجل تلقائيًا تحت إيرادات أخرى/);
  assert.match(shopData, /const expectedPrefix = kind === "مصروف" \? "5" : "4"/);
  assert.match(shopData, /حساب إيراد تفصيليًا نشطًا من شجرة الإيرادات/);
  assert.match(shopData, /debit: kind === "إيراد" \? total : 0, credit: kind === "مصروف" \? total : 0/);
});
 
test("customer debt WhatsApp reminders are removed from treasury and finance navigation", () => {
  assert.doesNotMatch(app, /تذكير العملاء عبر واتساب/);
  assert.doesNotMatch(catalogue, /تذكير العملاء عبر واتساب/);
  assert.doesNotMatch(workspace, /CustomerDebtWhatsAppScreen/);
});

test("finance and HR groups list their actual pages in the main sidebar", () => {
  assert.match(app, /"الخزينة والمالية": \["المالية والمحاسبة", "الورديات", "الخزينة", "البنوك", "المحافظ"/);
  assert.match(catalogue, /"الخزينة والمالية": \["المالية والمحاسبة", "الورديات", "الخزينة"/);
  assert.match(app, /"الموارد البشرية": HRMS_NAVIGATION_PAGES/);
  assert.match(catalogue, /"الموارد البشرية": \["لوحة HRMS", "الموظفون", "الحضور والانصراف"/);
  assert.match(app, /const hrmsTab = HRMS_NAVIGATION_PAGE_TABS\[page\]/);
  assert.match(workspace, /HrmsScreen key=\{page\} initialTab=\{getHRMSTabForNavigationPage/);
  assert.doesNotMatch(workspace, /FinanceWorkspaceFrame|financeAllowedPages/);
  assert.match(app, /"الخزينة والمالية": "المالية والمحاسبة"/);
  assert.match(app, /"نظام إدارة الموارد البشرية \(HRMS\)": "لوحة HRMS"/);
});
