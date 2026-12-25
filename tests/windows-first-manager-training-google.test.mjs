import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("fresh Windows installs create their first administrator explicitly without a factory password", () => {
  assert.match(page, /users\.some\(user => user\.active && \["admin", "owner"\]\.includes/);
  assert.match(page, /setLocalFirstSetupNeeded\(true\)/);
  assert.match(page, /existingActiveAdmin/);
  assert.match(page, /user\.active && \["admin", "owner"\]\.includes/);
  assert.match(page, /<b>إنشاء حساب المدير<\/b>/);
  assert.doesNotMatch(page, /const passwordHash = await passwordDigest\("1234", salt\)/);
  assert.match(page, /localFirstSetupNeeded \? <button type="button" className="system-trial-link"/);
  assert.match(page, /setShowLocalFirstSetup\(true\)/);
  assert.match(page, /setLocalFirstSetupNeeded\(false\)/);
});

test("Windows training link opens the hosted course page while web keeps the same local route", () => {
  assert.match(page, /LICENSE_SERVER_BASE_URL \+ "\/training"/);
  assert.match(page, /href=\{isDesktopApp \? LICENSE_SERVER_BASE_URL \+ "\/training" : "\/training"\}/);
});

test("Google sign-in is not present in the login page", () => {
  assert.doesNotMatch(page, /system-google-placeholder|\/api\/auth\/google|google_session=|google_error=/);
});
