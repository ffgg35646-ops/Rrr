import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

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
  const end = workspace.indexOf("\\n  function ", start + 10);
  const pos = workspace.slice(start, end);
  assert.ok(pos.length > 0);
  assert.match(pos, /posPaymentMethodsForUI\.map\(\(method\)/);
  assert.doesNotMatch(pos, /paymentMethodsForUI\.map\(\(method\)/);
});

test("POS keypad and after-sale print or preview options control real actions", () => {
  assert.match(workspace, /posSettings\.showOnScreenKeypad/);
  assert.match(workspace, /posSettings\.showInvoiceAfterCreate === true \|\| posSettings\.printAfterCreate !== false/);
  assert.match(workspace, /setPendingPrint\(posSettings\.printAfterCreate !== false\)/);
  assert.match(workspace, /if \(!pendingPrint \|\| !receipt\) return/);
  assert.match(workspace, /void printDocument\(\)/);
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
