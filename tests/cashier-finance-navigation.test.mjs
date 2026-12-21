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
  assert.match(workspace, /if \(page === "نظام الكاشير"\) return <Stable\.PosScreen \/>/);
  assert.match(workspace, /const scanPosBarcode = \(rawValue: string\)/);
  assert.match(workspace, /parseScaleBarcode\(code, posSettings/);
  assert.match(workspace, /entry\.unit\.barcode/);
  assert.match(workspace, /entry\.variant\.bar/);
  assert.match(workspace, /String\(item\.bar \|\| ""\) === code/);
  assert.match(workspace, /setUnknownBarcode\(code\)/);
});

test("supplier list and add-supplier page are in purchases navigation with legacy role aliases", () => {
  assert.match(app, /"المشتريات": \[[^\]]*"الموردون"[^\]]*"إضافة مورد"/);
  assert.match(app, /"الموردون": \[[^\]]*"المشتريات"/);
  assert.match(app, /"إضافة مورد": \[[^\]]*"الموردون"/);
  assert.match(app, /"الموردون":"المشتريات"/);
  assert.match(workspace, /if \(page === "الموردون"\) return <Stable\.SupplierAddScreen \/>/);
  assert.match(workspace, /if \(page === "إضافة مورد"\) return <Stable\.SupplierAddScreen initialFormOpen \/>/);
});

test("finance screens share one workspace frame and closed-period UI supports manager reopening", () => {
  assert.match(workspace, /function FinanceWorkspaceFrame/);
  assert.match(workspace, /<FinanceWorkspaceFrame title=\{pageLabel \|\| page\}/);
  assert.match(workspace, /case "finance\.period\.reopen"/);
  assert.match(workspace, /يمكن إعادة فتح أحدث فترة مغلقة فقط/);
  assert.match(workspace, /إعادة فتح الفترة/);
  assert.match(styles, /\.rrr-finance-workspace-nav/);
  assert.match(styles, /\.rrr-finance-workspace-header/);
});

test("supplier and cashier core pages are protected from global platform hiding", () => {
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS = new Set\(\["page:الموردون", "page:إضافة مورد", "page:نقاط البيع"\]\)/);
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS\.has\(item\.id\) \? true/);
  assert.match(catalogue, /ALWAYS_AVAILABLE_PAGE_IDS\.has\(pageId\)/);
});
