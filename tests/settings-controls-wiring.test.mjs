import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatMoney } from "../lib/shop-data.ts";

const [settings, workspace, invoice] = await Promise.all([
  readFile(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8"),
]);

test("POS allowed payment methods are selected in settings and enforced in every POS payment selector", () => {
  assert.match(settings, /selectedPosMethods\.includes\(method\.id\)/);
  assert.match(settings, /يجب إبقاء طريقة دفع واحدة على الأقل مفعّلة/);
  assert.match(workspace, /posPaymentMethodsForUI = filteredPosPaymentMethods\.length \? filteredPosPaymentMethods : paymentMethodsForUI/);
  const start = workspace.indexOf("function PosScreen()");
  const end = workspace.indexOf("\n  function ", start + 10);
  const pos = workspace.slice(start, end);
  assert.ok(pos.length > 0);
  assert.match(pos, /posPaymentMethodsForUI\.map\(\(method\)/);
  assert.doesNotMatch(pos, /paymentMethodsForUI\.map\(\(method\)/);
});

test("POS keypad and after-sale print or preview options control real actions", () => {
  assert.match(workspace, /posSettings\\.showOnScreenKeypad/);
  assert.match(workspace, /const shouldShowReceipt = posSettings\\.showInvoiceAfterCreate === true \\|\\| posSettings\\.printAfterCreate !== false \\|\\| previewBeforePrint \\|\\| savedPrintProfile\\.autoPrint === false/);
  assert.match(workspace, /setPendingPrint\\(posSettings\\.printAfterCreate !== false && savedPrintProfile\\.autoPrint !== false && !previewBeforePrint\\)/);
  assert.match(workspace, /if \\(!pendingPrint \\|\\| !receipt\\) return/);
  assert.match(workspace, /printDocument\\("receipt", \\{ documentId: receipt\\.id \\}\\)/);
  assert.match(workspace, /posInvoiceTemplate\\?\\.showJournal/);
  assert.match(workspace, /posInvoiceTemplate\\?\\.orientation/);
});
test("expense categories configured in settings populate expense form account and tax defaults", () => {
  assert.match(settings, /newExpenseTaxId/);
  assert.match(settings, /taxId:newExpenseTaxId/);
  assert.match(workspace, /configuredExpenseCategories = Array\.isArray\(preferences\.expenseCategories\)/);
  assert.match(workspace, /setExpenseAccountCode\(selected\.account\)/);
  assert.match(workspace, /configuredExpenseTaxes\.find\(\(tax\) => tax\.id === selected\?\.taxId\)/);
});

test("invoice number setting controls one editable field, without a duplicate input", () => {
  const fields = invoice.match(/<Field label="رقم الفاتورة"><input value=\{invoiceCode\}/g) || [];
  assert.equal(fields.length, 1);
  assert.match(invoice, /readOnly=\{!canEditInvoiceNo\}/);
});

test("branch product and partner lists are assigned to records and filter branch transaction choices", async () => {
  const [model, hrms] = await Promise.all([
    readFile(new URL("../lib/shop-data.ts", import.meta.url), "utf8"),
    readFile(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(model, /productList\?: string/);
  assert.match(model, /partnerList\?: string/);
  assert.match(workspace, /value=\{String\(form\.productList \|\| ""\)\}/);
  assert.match(workspace, /value=\{partnerList\}/);
  assert.match(workspace, /selectablePosProducts = products\.filter/);
  assert.match(workspace, /selectablePosParties = activeParties\.filter/);
  assert.match(invoice, /selectableItems = useMemo\(\(\) => items\.filter/);
  assert.match(invoice, /selectableParties = useMemo\(\(\) => parties\.filter/);
  assert.match(hrms, /settings\.workdayHours/);
  assert.match(hrms, /configuredItems\.filter/);
  assert.match(workspace, /purchaseItems = activeItems\.filter/);
  assert.match(workspace, /quoteItems = activeItems\.filter/);
  assert.match(workspace, /purchaseBranchPartnerList/);
  assert.match(workspace, /quoteBranchPartnerList/);
});

test("base currency setting changes ERP and invoice currency labels", async () => {
  const model = await readFile(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  assert.match(model, /export function formatMoney\(value: number, currencyCode = "EGP"\)/);
  assert.match(workspace, /formatMoneyBase\(value, baseCurrencyCode\)/);
  assert.match(invoice, /money\(value, currencyCode\)/);
});

test("unsupported locale controls are not presented as working settings", () => {
  assert.doesNotMatch(settings, /updateObject\("general",general,"timezone"/);
  assert.doesNotMatch(settings, /updateObject\("general",general,"language"/);
  assert.match(settings, /التواريخ والأوقات تتبع توقيت الجهاز المحلي/);
});

test("base currency formatting uses the configured currency symbol", () => {
  assert.equal(formatMoney(1234.5, "SAR"), "1,234.5 ر.س");
  assert.equal(formatMoney(1234.5), "1,234.5 ج.م");
});

test("global success and error feedback automatically closes after 12 seconds and resets on new messages", () => {
  assert.match(workspace, /const timeout = window\.setTimeout\(\(\) => setValue\(null\), 12_000\)/);
  assert.match(workspace, /return \(\) => window\.clearTimeout\(timeout\)/);
  assert.match(workspace, /\}, \[value\]\)/);
});


test("business domain identity fields are saved, shown on the home page, and optionally printed on invoices", async () => {
  const [home, domainRoute, loginRoute] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/domain/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/login/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(home, /businessStoreName/);
  assert.match(home, /businessSpecialization/);
  assert.match(home, /business-identity-home-card/);
  assert.match(home, /domain-business-identity-fields/);
  assert.match(domainRoute, /businessStoreName/);
  assert.match(domainRoute, /businessSpecialization/);
  assert.match(loginRoute, /businessSpecialization: String\(user\.businessSpecialization \|\| ""\)/);
  assert.match(settings, /showBusinessIdentityOnInvoices/);
  assert.match(settings, /إظهار اسم النشاط والتخصص أعلى الفواتير/);
  assert.match(invoice, /showBusinessIdentityOnInvoices/);
  assert.match(invoice, /rrr-invoice-paper-business-identity/);
});


test("admin distinguishes login users from employee-only records and exposes purchase-cost permission", async () => {
  const admin = await readFile(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  assert.match(admin, /حفظ الموظف دون حساب دخول/);
  assert.match(admin, /الموظف لا يحصل على حساب دخول أو كلمة مرور/);
  assert.match(admin, /kind==="موظف"&&/);
  assert.match(admin, /hrms\.save/);
  assert.match(admin, /viewPurchaseCost/);
  assert.match(admin, /عرض تكلفة الشراء/);
});

test("inventory hides purchase cost fields unless role permission is enabled", async () => {
  const workspace = await readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /canViewPurchaseCost/);
  assert.match(workspace, /canViewPurchaseCost&&<Field label="سعر الشراء"/);
  assert.match(workspace, /canViewPurchaseCost\?\["سعر الشراء"\]:\[\]/);
});


test("payment methods support editing, optional fixed cash or bank treasuries, and stored fee settings", () => {
  assert.match(settings, /treasuriesForPaymentCategory/);
  assert.match(settings, /الحسابات البنكية/);
  assert.match(settings, /غير محدد · اختيار الحساب عند الدفع/);
  assert.match(settings, /feeEnabled/);
  assert.match(settings, /feeRate/);
  assert.match(settings, /methods\.map\(x=>x\.id===m\.id\?\{\.\.\.x,name:e\.target\.value\}:x\)/);
  assert.match(settings, /treasuryId:e\.target\.value/);
});

test("POS keeps named payment method and treasury per payment row and calculates tax before collecting", () => {
  const start = workspace.indexOf("function PosScreen()");
  const end = workspace.indexOf("\n  function ", start + 10);
  const pos = workspace.slice(start, end);
  assert.match(pos, /paymentMethodId\?: string/);
  assert.match(pos, /buildPosPayment/);
  assert.match(pos, /paymentTreasuriesForMethod/);
  assert.match(pos, /part\.methodName \|\| posPaymentMethodsForUI\.find\(\(method\) => method\.id === part\.paymentMethodId\)/);
  assert.match(pos, /const posTaxAmount = Math\.round\(\(posExclusiveTax \+ posIncludedTax\) \* 100\) \/ 100/);
  assert.match(pos, /subtotal - cart\.discount \+ posExclusiveTax/);
  assert.match(pos, /taxAmount: posTaxAmount/);
  assert.match(pos, /taxIncludedAmount:/);
  assert.match(pos, /الإجمالي شامل الضريبة/);
});

test("invoice collections can add several named payment methods and select the matching branch treasury", () => {
  assert.match(invoice, /type ReceiptPaymentDraft/);
  assert.match(invoice, /receiptPaymentLines\.map/);
  assert.match(invoice, /\+ إضافة وسيلة دفع أخرى/);
  assert.match(invoice, /paymentLines,/);
  assert.match(invoice, /treasuryOptionsForMethod/);
  assert.match(invoice, /paymentMethodId: method\.id/);
  assert.match(invoice, /الحساب لا يطابق الحساب الثابت لطريقة/);
});


test("sales invoice list exposes a customer collection action for unpaid credit invoices", () => {
  assert.match(invoice, /doc\.name === "المبيعات" \|\| doc\.name === "المشتريات"/);
  assert.match(invoice, /const counterpartyLabel = isSale/);
  assert.ok(invoice.includes('"تسجيل تحصيل من " + counterpartyLabel'));
  assert.match(invoice, /تسجيل دفعة للمورد/);
  assert.match(invoice, /receiptPaymentLines\.map/);
  assert.match(invoice, /voucher\.paymentLines/);
});
