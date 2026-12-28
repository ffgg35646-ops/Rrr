import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatMoney } from "../lib/shop-data.ts";

const [settings, workspace, invoice, approvals, partners, hrms, businessSystems, clothing, managementWorkspaces, operationsCenter, publicInvoice, invoiceShareRoute, publicInvoiceRoute] = await Promise.all([
  readFile(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/approvals-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/partner-management-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/clothing-commerce-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/management-workspaces-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/operations-center-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/invoice/[token]/page.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/api/invoice/share/route.ts", import.meta.url), "utf8"),
  readFile(new URL("../app/api/invoice/[token]/route.ts", import.meta.url), "utf8"),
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

test("POS keypad and invoice preview preferences are wired while sale confirmation prints the shared A4 invoice", () => {
  const start = workspace.indexOf("function PosScreen()");
  const end = workspace.indexOf("\n  function ", start + 10);
  const pos = workspace.slice(start, end);
  assert.ok(pos.includes("posSettings.showOnScreenKeypad"));
  assert.ok(pos.includes("posSettings.showInvoiceAfterCreate === true"));
  assert.ok(pos.includes("savedPrintProfile.preview === true"));
  assert.ok(pos.includes("const shouldShowReceipt = posSettings.showInvoiceAfterCreate === true || previewBeforePrint"));
  assert.ok(pos.includes("setPrintInvoice(invoice)"));
  assert.match(pos, /printDocument\("a4", \{ documentId: printInvoice\.id, silent: false \}\)/);
  assert.doesNotMatch(pos, /pendingPrint|posInvoiceTemplate/);
});
test("expense categories configured in settings populate expense form account and tax defaults", () => {
  assert.match(settings, /newExpenseTaxId/);
  assert.match(settings, /taxId:newExpenseTaxId/);
  assert.match(workspace, /configuredExpenseCategories = Array\.isArray\(preferences\.expenseCategories\)/);
  assert.match(workspace, /setExpenseAccountCode\(selected\?\.account \|\|/);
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
  assert.match(settings, /FALLBACK_CURRENCIES=\[\{code:"EGP",name:"جنيه مصري"/);
  assert.match(settings, /code:"SYP",name:"ليرة سورية"/);
  assert.match(settings, /supportedValuesOf\?\.\("currency"\)/);
  assert.ok(settings.includes('type:"currency"'));
  for (const code of ["SAR", "JOD", "AED", "KWD", "DZD", "MAD", "IQD"]) assert.match(settings, new RegExp(`code:"${code}"`));
  assert.doesNotMatch(settings, /التغيير يبدّل اسم ورمز العملة المعروضين فقط/);
  assert.match(settings, /tab==="finance"&&<section/);
  assert.match(settings, /العملة الافتراضية للنظام/);
  assert.doesNotMatch(settings, /financeSubTab|currencyModalOpen|إضافة عملة|إعدادات المالية العامة/);
});

test("all financial screens and shared invoices use the selected currency label", () => {
  for (const source of [approvals, partners, hrms, businessSystems, clothing, managementWorkspaces, operationsCenter, publicInvoice]) {
    assert.equal(source.includes("ج.م"), false);
  }
  assert.ok(approvals.includes("formatMoney(value, currencyCode)"));
  assert.ok(partners.includes("formatMoney(value, currencyCode)"));
  assert.ok(hrms.includes('formatMoneyBase(value,String(snapshot.systemSettings.preferences?.baseCurrency||"EGP"))'));
  assert.ok(businessSystems.includes("currencyLabel = formatMoney(0, currencyCode)"));
  assert.ok(clothing.includes("formatMoney(value, currencyCode)"));
  assert.ok(managementWorkspaces.includes("formatMoney(value, currencyCode)"));
  assert.ok(operationsCenter.includes("formatMoney(value, currencyCode)"));
  assert.match(publicInvoice, /formatMoney\(value, invoice\?\.currencyCode \|\| "EGP"\)/);
  assert.ok(invoiceShareRoute.includes("currencyCode,"));
  assert.ok(publicInvoiceRoute.includes("storeId: 1"));
  assert.ok(publicInvoiceRoute.includes("snapshot?.systemSettings?.preferences?.baseCurrency"));
  assert.ok(publicInvoiceRoute.includes('savedCurrencyCode || "EGP"'));
});

test("unsupported locale controls are not presented as working settings", () => {
  assert.doesNotMatch(settings, /updateObject\("general",general,"timezone"/);
  assert.doesNotMatch(settings, /updateObject\("general",general,"language"/);
  assert.doesNotMatch(settings, /التواريخ والأوقات تتبع توقيت الجهاز المحلي/);
});

test("currency changes only replace the displayed label and never convert the amount", () => {
  assert.equal(formatMoney(1234.5, "SAR"), "1,234.5 ر.س");
  assert.equal(formatMoney(1234.5), "1,234.5 ج.م");
  assert.equal(formatMoney(1234.5, "SYP"), "1,234.5 ل.س");
  assert.equal(formatMoney(1234.5, "JPY"), "1,234.5 ين ياباني");
  for (const code of ["EGP", "SYP", "JPY"]) {
    assert.equal(formatMoney(9876.5, code).split(" ")[0], "9,876.5");
  }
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
  const invoicePrint = await readFile(new URL("../components/invoice-print-document.tsx", import.meta.url), "utf8");
  assert.match(invoicePrint, /showBusinessIdentityOnInvoices/);
  assert.match(invoicePrint, /rrr-invoice-paper-business-identity/);
});


test("HRMS owns employee records while user accounts remain independent and preserve legacy links", async () => {
  const admin = await readFile(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  const local = await readFile(new URL("../components/local-users-screen.tsx", import.meta.url), "utf8");
  const hrms = await readFile(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(admin, /الموظف المرتبط \(اختياري\)/);
  assert.doesNotMatch(local, /الموظف المرتبط \(اختياري\)/);
  assert.match(admin, /const linkedEmployeeId=oldUser\?\.employeeId\|\|undefined/);
  assert.match(local, /employeeId:existing\?\.employeeId\|\|undefined/);
  assert.match(hrms, /إضافة سجل موظف \(لا ينشئ حساب دخول\)/);
  assert.doesNotMatch(admin, /حفظ الموظف دون حساب دخول/);
  assert.doesNotMatch(admin, /kind==="موظف"&&/);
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
  assert.match(pos, /type Payment = \{ account: 0 \| 1 \| 2; amount: number; paymentMethodId\?: string; methodName\?: string; treasuryId\?: string; treasuryName\?: string \}/);
  assert.match(pos, /buildPosPayment/);
  assert.match(pos, /paymentTreasuriesForMethod/);
  assert.match(pos, /paymentParts: payments\.filter\(\(x\) => x\.amount > 0\)/);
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


test("POS device settings only allow cash POS tills and keep device drawer policy authoritative", () => {
  assert.match(settings, /posDeviceTreasuries=treasuries\.filter\(t=>t\.type==="cash"&&t\.category==="pos"\)/);
  assert.match(settings, /if\(!treasury\.receive\|\|!treasury\.issue\)/);
  assert.match(workspace, /paidCash && activePosDevice\?\.autoOpenDrawer === true/);
  assert.doesNotMatch(workspace, /activePosDevice\?\.autoOpenDrawer === true \|\| globalDrawerAuto/);
});

test("POS invoice preview is optional while confirmation always prints the shared A4 invoice", () => {
  assert.match(workspace, /const shouldShowReceipt = posSettings\.showInvoiceAfterCreate === true \|\| previewBeforePrint/);
  assert.match(workspace, /setPrintInvoice\(invoice\)/);
  assert.match(workspace, /printDocument\("a4", \{ documentId: printInvoice\.id, silent: false \}\)/);
  assert.match(workspace, /<InvoicePrintDocument doc=\{\(printInvoice \|\| receipt\)!\}/);
  assert.doesNotMatch(workspace, /printDocument\("receipt", \{ documentId: invoice\.id/);
});

test("treasury category tabs select the category being created and show the corresponding list", () => {
  assert.match(workspace, /setTreasuryTab\(category\); setTreasuryCategory\(category\)/);
  assert.match(workspace, /أنت الآن تضيف إلى قسم:/);
  assert.match(workspace, /t\.type === "wallet" \? "wallet" : "cash"/);
});

test("finance transaction screen separates non-financial stock movements from monetary totals", () => {
  assert.match(workspace, /const isFinancialTransaction =/);
  assert.match(workspace, /إجمالي قيمة الحركات المالية/);
  assert.match(workspace, /حركات تشغيلية غير مالية/);
  assert.match(workspace, /transactionAccountName\(entry\)/);
});


test("existing treasury records can be edited and moved into the correct category without changing their active state", () => {
  assert.match(workspace, /const editTreasury = \(treasury: ShopSnapshot\["treasuries"\]\[number\]\)/);
  assert.match(workspace, /setTreasuryCategory\(category\); setTreasuryTab\(category\)/);
  assert.match(workspace, /تعديل \/ نقل للقسم الصحيح/);
  assert.match(workspace, /active: editingTreasuryId \? snapshot\.treasuries\.find/);
});


test("general company name defaults to the manager-entered business name and replaces only legacy placeholders", () => {
  assert.ok(settings.includes('companyName:String(snapshot.businessStoreName||"").trim()||snapshot.name'));
  assert.ok(settings.includes('const businessStoreName=String(snapshot.businessStoreName||"").trim()'));
  assert.match(settings, /legacyCompanyNames\.has\(savedCompanyName\)/);
  assert.match(settings, /companyName:useBusinessStoreName\?businessStoreName/);
  assert.doesNotMatch(settings, /يُملأ تلقائيًا باسم المجال الذي أدخله المدير/);
});
