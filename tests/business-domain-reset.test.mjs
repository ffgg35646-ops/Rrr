import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [settings, page, domainRoute, tenantReset, resetRoute] = await Promise.all([
  readFile(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
  readFile(new URL("../app/api/auth/domain/route.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/tenant-data-reset.ts", import.meta.url), "utf8"),
  readFile(new URL("../app/api/data/reset/route.ts", import.meta.url), "utf8"),
]);

test("general settings expose a confirmed reset that calls the protected reset API", () => {
  assert.match(settings, /استرجاع الإعدادات الافتراضية/);
  assert.match(settings, /RESTORE_DEFAULT_DATA/);
  assert.ok(settings.includes('"/api/data/reset"'));
  assert.match(settings, /window\.confirm/);
  assert.match(settings, /licenseState|الاشتراك والترخيص محفوظان/);
});

test("changing an already selected business domain warns and confirms before destructive replacement", () => {
  assert.match(page, /hasBusinessDomainChanged/);
  assert.match(page, /DELETE_CURRENT_BUSINESS_DATA/);
  assert.match(page, /سيتم حذف كل بيانات المجال الحالي/);
  assert.match(page, /قاعدة بيانات جديدة مستقلة/);
  assert.match(page, /window\.confirm/);
});

test("the server refuses domain replacement without explicit destructive confirmation", () => {
  assert.match(domainRoute, /requiresDataResetConfirmation/);
  assert.match(domainRoute, /DELETE_CURRENT_BUSINESS_DATA/);
  assert.match(domainRoute, /resetTenantForBusinessDomainChange/);
  assert.match(domainRoute, /existingSnapshot\.businessDomainKey/);
});

test("domain replacement creates a new tenant and preserves activated device and activation-code links", () => {
  assert.match(tenantReset, /const newStoreId = randomUUID\(\)/);
  assert.match(tenantReset, /_id: newStoreId/);
  assert.match(tenantReset, /deleteOne\(\s*\{\s*_id: oldStoreId/);
  assert.match(tenantReset, /license_devices/);
  assert.match(tenantReset, /device_links/);
  assert.match(tenantReset, /activation_codes/);
  assert.match(tenantReset, /uses\.web\.storeId/);
  assert.match(tenantReset, /uses\.windows\.storeId/);
  assert.match(tenantReset, /linkedStoreId/);
  assert.match(tenantReset, /data_reset_markers/);
});

test("the reset API replaces the snapshot while retaining subscription-related records", () => {
  assert.match(resetRoute, /createDefaultSnapshot/);
  assert.match(resetRoute, /license_devices/);
  assert.doesNotMatch(resetRoute, /license_devices.*deleteMany/);
  assert.match(resetRoute, /users\.deleteMany/);
});
