import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const menu = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../lib/platform-catalog.ts", import.meta.url), "utf8");

test("supplier payments are a Purchases page and use the shared payment workflow", () => {
  assert.match(menu, /"المشتريات": \[[^\]]*"مدفوعات الموردين"/);
  assert.match(catalog, /"المشتريات": \[[^\]]*"مدفوعات الموردين"/);
  assert.match(workspace, /function CustomerPaymentScreen\(supplierMode = false\)/);
  assert.match(workspace, /function SupplierPaymentScreen\(\) \{ return CustomerPaymentScreen\(true\); \}/);
  assert.match(workspace, /page === "مدفوعات الموردين"\) return <Stable\.SupplierPaymentScreen \/>/);
});

test("supplier disbursements allocate to purchase invoices and supplier receipts use supplier vouchers", () => {
  assert.match(workspace, /supplierMode \? "المشتريات" : "المبيعات"/);
  assert.match(workspace, /supplierMode \? "صرف لمورد" : "رد لعميل"/);
  assert.match(workspace, /supplierMode \? "قبض من مورد" : "قبض من عميل"/);
  assert.match(workspace, /const allocationType = supplierMode \? "صرف" : "قبض"/);
  assert.match(workspace, /if \(\/صرف لمورد\|قبض من مورد\/\.test\(type\)\) return "مدفوعات الموردين"/);
});
