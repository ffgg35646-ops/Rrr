import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("original sales and purchase invoice lists include their related return documents", () => {
  assert.match(source, /name === "المبيعات" && doc\.name === "مرتجع مبيعات"/);
  assert.match(source, /name === "المشتريات" && doc\.name === "مرتجع مشتريات"/);
  assert.match(source, /if \(doc\.deletedAt\) return false/);
});

test("return documents cannot create another return, be duplicated, or be sent as normal shipments", () => {
  assert.match(source, /!String\(doc\.name\)\.startsWith\("مرتجع"\).*إرسال للشحن/s);
  assert.match(source, /!String\(doc\.name\)\.startsWith\("مرتجع"\).*إنشاء فاتورة مرتجعات/s);
  assert.match(source, /!String\(doc\.name\)\.startsWith\("مرتجع"\).*تكرار/s);
});

test("invoice register continues to show net totals and remaining balance after returns", () => {
  assert.match(source, /const netTotalAfterReturns/);
  assert.match(source, /const remainingAfterReturns/);
  assert.match(source, /returnedAmountFor\(doc\)/);
});
