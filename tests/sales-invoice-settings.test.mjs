import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [workspace, invoice, system] = await Promise.all([
  readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8"),
]);

test("sales invoice settings are passed independently to the invoice screen", () => {
  assert.match(workspace, /canEditItemDiscount=\{isSaleInvoice \? canEditSalesItemDiscount : canApplyPurchaseItemDiscount\}/);
  assert.match(workspace, /canEditInvoiceDiscount=\{isSaleInvoice \? canApplyInvoiceDiscount : canApplyPurchaseInvoiceDiscount\}/);
  assert.match(workspace, /canEditInvoiceNo=\{canEditInvoiceNo\}/);
  assert.match(system, /requireSellerOnSales/);
  assert.match(workspace, /requireSellerOnSales=\{isSaleInvoice && requireSellerOnSales\}/);
  assert.match(invoice, /name === "المبيعات" && requireSellerOnSales && !sellerId/);
});

test("discount permissions control editing without erasing saved invoice discounts", () => {
  assert.match(invoice, /const itemDiscountValue = cart\.reduce\(/);
  assert.match(invoice, /const invoiceDiscountValue = invoiceDiscountType === "p"/);
  assert.match(invoice, /Permissions hide\/disable editing controls; they must not erase discounts/);
  assert.match(invoice, /!isReturn && canEditItemDiscount && <Field label="خصم المنتج"/);
  assert.match(invoice, /: canEditInvoiceDiscount \? <><Field label="خصم على مستوى الفاتورة"/);
});

test("new product barcode validation accepts digit-only barcodes", () => {
  assert.ok(invoice.includes(["!/^", "d+$/.test(barcode)"].join(String.fromCharCode(92))));
});

test("invoice number, sales responsible, and customer purchase history obey their settings", () => {
  assert.match(invoice, /readOnly=\{!canEditInvoiceNo\}/);
  assert.match(invoice, /sellerId: isSale \? sellerId \|\| null : null/);
  assert.match(workspace, /showCustomerPurchaseNumbers=/);
});

test("below-cost sales are rejected unless explicitly enabled", () => {
  assert.match(invoice, /!allowBelowCostSale && name === "المبيعات" && enteredPrice \+ 0\.0001 < unitCost/);
  assert.match(invoice, /!allowBelowCostSale && name === "المبيعات" && cart\.some/);
});

test("settlement inputs and tab are unavailable when settlement is disabled", () => {
  assert.match(invoice, /enableSettlement \? \["settlement" as const\] : \[\]/);
  assert.match(invoice, /bottomTab === "settlement" && enableSettlement/);
  assert.match(invoice, /enableSettlement \? amount\(settlementInput\) : 0/);
});

test("minimum sale price is stored per product and enforced when enabled", async () => {
  const model = await readFile(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  const products = await readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(model, /minimumSalePrice\?: number/);
  assert.match(products, /label="أقل سعر بيع"/);
  assert.match(invoice, /enableMinimumSalePrice && name === "المبيعات" && minimumSalePrice > 0/);
  assert.match(invoice, /enableMinimumSalePrice && name === "المبيعات" && cart\.some/);
});

test("sales account and accounting discount settings reach the journal workflow", async () => {
  const model = await readFile(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  assert.match(invoice, /salesAccountCode/);
  assert.match(model, /doc\.salesAccountCode/);
  assert.match(model, /doc\.accountingDiscountEnabled/);
  assert.match(model, /خصومات المبيعات/);
});

test("product creation can be launched from the sales invoice", () => {
  assert.match(invoice, /allowCreateProductInInvoice && <Action type="button" kind="secondary" onClick=\{\(\) => setNewProductOpen/);
  assert.match(invoice, /onCommit\("item\.save", \{ item \}\)/);
});


test("invoice coding includes year, branch key, separator, fixed values, and per-branch sequence", () => {
  assert.match(workspace, /branchSequences\[resolvedBranchId\] \?\? coding\.sequence/);
  assert.match(workspace, /const branchCode = String\(branch\?\.key \|\| "1"\)/);
  assert.match(workspace, /codeParts\.join\(separator\)/);
  assert.match(workspace, /snapshot\.docs\.filter\(\(doc\) => !resolvedBranchId \|\| doc\.branchId === resolvedBranchId\)/);
  assert.match(invoice, /getInvoiceCode: \(date: string, branchId\?: string\) => string/);
  assert.match(invoice, /getInvoiceCode\(invoiceDate, event\.target\.value\)/);
});

test("coding settings expose separator, fixed values, and a starting sequence for every active branch", () => {
  assert.match(system, /label="الفاصل"/);
  assert.match(system, /label="قيم ثابتة إضافية"/);
  assert.match(system, /بداية التسلسل لكل فرع/);
  assert.match(system, /branchSequences/);
  assert.match(system, /max="10"/);
  assert.match(workspace, /const length = Math\.min\(10,/);
});

test("branch sequence starts at the configured next number without adding historical counts", () => {
  assert.match(workspace, /Math\.max\(configuredSequence, \.\.\.usedSequences\.map\(\(value\) => value \+ 1\)\)/);
  assert.doesNotMatch(workspace, /existingCount \+ configuredSequence/);
});

test("return drafts and source-invoice selection use the source branch sequence", () => {
  assert.match(invoice, /code: getReturnCode\(localToday\(\), sourceBranchId\)/);
  assert.match(invoice, /setInvoiceCode\(getInvoiceCode\(invoiceDate, doc\.branchId \|\| branches\[0\]\?\.id \|\| ""\)\)/);
});
