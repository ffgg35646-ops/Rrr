import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("product register groups rows by the full nested category path", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(workspace, /const categoryGroups = Array\.from\(new Set\(visible\.map/);
  assert.match(workspace, /categoryGroups\.flatMap/);
  assert.match(workspace, /className="erp-category-heading"/);
  assert.match(css, /\.erp-category-heading td/);
});

test("invoice print and PDF failures produce visible feedback", () => {
  const screen = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /catch \(error\)/);
  assert.match(screen, /تعذرت طباعة الفاتورة أو حفظها PDF/);
  assert.match(screen, /getUserFacingError\(error/);
});

test("POS browser receipt printing is isolated and uses content-sized thermal pages", () => {
  const printer = readFileSync(new URL("../lib/desktop-print.ts", import.meta.url), "utf8");
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(printer, /من فضلك حمّل نسخة Windows لتشغيل الطباعة التلقائية/);
  assert.match(printer, /posReceiptPdfArea/);
  assert.match(printer, /@page \\{ size: \\${paperWidthMm}mm \\${paperHeightMm}mm/);
  assert.match(workspace, /فاتورة مبيعات/);
  assert.match(workspace, /receiptCodeParts\\[0\\]\\.toUpperCase\\(\\) === receiptCodeParts\\[1\\]\\.toUpperCase\\(\\)/);
});
