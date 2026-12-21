import test from "node:test";
import assert from "node:assert/strict";
import {
  clearBusinessIdentity,
  hasBusinessDomainChanged,
  isResetPrivilegedRole,
  nextDataResetVersion,
  RESET_EVENT_DEVICE_ID,
  RESET_PRESERVED_LOCAL_KEYS
} from "../lib/data-reset-policy.ts";

test("reset preserves only device identity, license state, platform catalog, and local admin identity", () => {
  assert.deepEqual([...RESET_PRESERVED_LOCAL_KEYS], [
    "deviceId",
    "deviceSecret",
    "deviceToken",
    "licenseState",
    "platformCatalog",
    "localDeviceAdminId"
  ]);
  assert.equal(RESET_PRESERVED_LOCAL_KEYS.includes("snapshot"), false);
  assert.equal(RESET_PRESERVED_LOCAL_KEYS.includes("ownerWhatsapp"), false);
  assert.equal(RESET_EVENT_DEVICE_ID, "system:reset");
});

test("reset authorization accepts only owner/admin roles or an explicitly marked legacy owner", () => {
  assert.equal(isResetPrivilegedRole("owner"), true);
  assert.equal(isResetPrivilegedRole("ADMIN"), true);
  assert.equal(isResetPrivilegedRole("cashier"), false);
  assert.equal(isResetPrivilegedRole("cashier", true), true);
});

test("reset versions always advance from the stored tenant revision", () => {
  assert.equal(nextDataResetVersion(1), 2);
  assert.equal(nextDataResetVersion(42), 43);
  assert.equal(nextDataResetVersion(undefined), 2);
  assert.equal(nextDataResetVersion(-5), 2);
});

test("clearing business identity retains account credentials and removes business selection fields", () => {
  const account = {
    username: "owner",
    role: "owner",
    passwordHash: "kept-hash",
    businessDomainKey: "clothing",
    businessDomainName: "الملابس",
    businessStoreName: "اسم النشاط",
    businessSpecialization: "التخصص"
  };
  const clean = clearBusinessIdentity(account);
  assert.deepEqual(clean, {
    username: "owner",
    role: "owner",
    passwordHash: "kept-hash"
  });
  assert.equal(account.businessDomainKey, "clothing");
});

test("changing an existing business domain requires a destructive reset, but first selection does not", () => {
  assert.equal(hasBusinessDomainChanged("", "", "clothing-commerce", "الملابس"), false);
  assert.equal(hasBusinessDomainChanged("clothing-commerce", "الملابس", "clothing-commerce", "نظام إدارة الملابس"), false);
  assert.equal(hasBusinessDomainChanged("clothing-commerce", "الملابس", "supermarket", "السوبر ماركت"), true);
  assert.equal(hasBusinessDomainChanged("custom", "مركز الصيانة", "custom", " مركز الصيانة "), false);
  assert.equal(hasBusinessDomainChanged("custom", "مركز الصيانة", "custom", "مركز خدمات آخر"), true);
});
