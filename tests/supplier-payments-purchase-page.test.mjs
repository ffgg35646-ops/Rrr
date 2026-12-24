import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../lib/platform-catalog.ts", import.meta.url), "utf8");
const data = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");

test("supplier payments are a dedicated Purchases page using the existing supplier voucher screen", () => {
  assert.match(app, /مدفوعات الموردين/);
  assert.match(catalog, /مدفوعات الموردين/);
  assert.match(workspace, /function ExpensesScreen\(\{ supplierOnly = false \}/);
  assert.match(workspace, /contentPage === "مدفوعات الموردين"\) return <Stable\.ExpensesScreen supplierOnly \/>/);
  assert.match(workspace, /!supplierOnly && <div className="erp-finance-tabs">/);
});

test("supplier disbursements can allocate automatically or manually to open purchase invoices", () => {
  assert.match(workspace, /doc\.name === "المشتريات" && doc\.pay === -1/);
  assert.match(workspace, /supplierAllocationMode === "automatic"/);
  assert.match(workspace, /supplierCustomAllocations\[doc\.id\]/);
  assert.match(workspace, /allocations: supplierVoucherKind === "صرف" \? selectedSupplierAllocations : \[\]/);
  assert.match(workspace, /supplierAllocatedTotal > value \+ 0\.009/);
  assert.match(data, /const supplierPayment = voucher\.type === "صرف لمورد"/);
  assert.match(data, /doc\.paidAmount = Math\.round\(\(\(doc\.paidAmount \|\| 0\) \+ row\.amount\) \* 100\) \/ 100/);
});
