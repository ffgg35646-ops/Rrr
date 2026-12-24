import test from "node:test";
import assert from "node:assert/strict";
import { getBusinessDomainSourceKey } from "../lib/business-domain.ts";

test("built-in business domains keep their stable keys", () => {
  assert.equal(getBusinessDomainSourceKey("clothing-commerce", "نظام إدارة الملابس"), "clothing-commerce");
  assert.equal(getBusinessDomainSourceKey("supermarket", "السوبر ماركت"), "supermarket");
  assert.equal(getBusinessDomainSourceKey("playgrounds", "نظام إدارة الملاعب"), "playgrounds");
});

test("custom business domains receive stable and distinct storage-safe keys", () => {
  const first = getBusinessDomainSourceKey("custom", "مركز الصيانة");
  const repeated = getBusinessDomainSourceKey("custom", " مركز الصيانة ");
  const second = getBusinessDomainSourceKey("custom", "مركز خدمات آخر");
  assert.equal(first, repeated);
  assert.notEqual(first, second);
  assert.match(first, /^custom-[a-z0-9]+$/);
  assert.equal(getBusinessDomainSourceKey("", ""), "");
});
