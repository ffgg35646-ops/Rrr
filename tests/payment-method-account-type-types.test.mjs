import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");

test("invoice and customer/supplier settlement use the same configured payment method shape", () => {
  assert.match(source, /export type ConfiguredPaymentMethod = \{ id\?: string; treasuryId\?: string; accountType\?: string \}/);
  assert.equal((source.match(/as ConfiguredPaymentMethod\[\]/g) || []).length, 2);
  assert.match(source, /configuredMethod\?\.accountType === "الحسابات البنكية"/);
  assert.match(source, /configuredMethod\?\.accountType === "محافظ إلكترونية"/);
  assert.match(source, /configuredMethod\?\.accountType === "الخزائن النقدية"/);
});
