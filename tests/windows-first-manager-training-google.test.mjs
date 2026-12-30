import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("fresh Windows installs create their first administrator explicitly without a factory password", () => {
  assert.match(page, /if \(!users\.length\)\s*\{\s*\/\/ A fresh Windows installation must explicitly create its first local owner\./);
  assert.match(page, /setLocalFirstSetupNeeded\(true\)/);
  assert.doesNotMatch(page, /const passwordHash = await passwordDigest\("1234", salt\)/);
  assert.match(page, /localFirstSetupNeeded \? <button type="button" className="system-trial-link"/);
  assert.match(page, /setShowLocalFirstSetup\(true\)/);
  assert.match(page, /setLocalFirstSetupNeeded\(false\)/);
});

test("login training guide explains downloading all three Google Drive videos", () => {
  assert.match(page, /className="system-training-link" onClick=\{\(\) => setShowTrainingGuide\(true\)\}/);
  assert.match(page, /showTrainingGuide &&/);
  assert.match(page, /role="dialog" aria-modal="true"/);
  assert.match(page, /الدخول إلى الشروحات/);
  assert.match(page, /الثلاث نقاط/);
  assert.match(page, /اختر «تنزيل»/);
  assert.match(page, /الفيديوهات الثلاثة/);
  assert.match(page, /https:\/\/drive\.google\.com\/drive\/folders\/1xi0pdVfh4ZJuTxORB3Q4OcdIi--QXgfP\?usp=sharing/);
  assert.match(page, /target="_blank" rel="noopener noreferrer"/);
});

test("Google sign-in is not present in the login page", () => {
  assert.doesNotMatch(page, /system-google-placeholder|\/api\/auth\/google|google_session=|google_error=/);
});
