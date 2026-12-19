import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [workspace, invoice] = await Promise.all([
  readFile(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8"),
]);

test("sales invoice settings are passed independently to the invoice screen", () => {
  assert.match(workspace, /canEditItemDiscount=\{isSaleInvoice \? canEditSalesItemDiscount : canApplyPurchaseItemDiscount\}/);
  assert.match(workspace, /canEditInvoiceDiscount=\{isSaleInvoice \? canApplyInvoiceDiscount : canApplyPurchaseInvoiceDiscount\}/);
  assert.match(workspace, /canEditInvoiceNo=\{canEditInvoiceNo\}/);
});

test("item discount and invoice discount are independently enforced", () => {
  assert.match(invoice, /const itemDiscountValue = canEditItemDiscount \?/);
  assert.match(invoice, /const invoiceDiscountValue = canEditInvoiceDiscount \?/);
  assert.match(invoice, /!isReturn && canEditItemDiscount && <Field label="خصم المنتج"/);
  assert.match(invoice, /: canEditInvoiceDiscount \? <><Field label="خصم على مستوى الفاتورة"/);
});

test("invoice number, sales responsible, and customer purchase history obey their settings", () => {
  assert.match(invoice, /readOnly=\{!canEditInvoiceNo\}/);
  assert.match(invoice, /enableSalesResponsible && isSale && !isReturn && <Field label="مسؤول المبيعات"/);
  assert.match(invoice, /showCustomerPurchaseNumbers && isSale && !isReturn/);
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
