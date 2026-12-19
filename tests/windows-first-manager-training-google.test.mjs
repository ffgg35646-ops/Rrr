import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const googleStart = readFileSync(new URL("../app/api/auth/google/route.ts", import.meta.url), "utf8");
const googleCallback = readFileSync(new URL("../app/api/auth/google/callback/route.ts", import.meta.url), "utf8");

test("fresh Windows installs create their first administrator explicitly without a factory password", () => {
  assert.match(page, /if \(!users\.length\)\s*\{\s*\/\/ A fresh Windows installation must explicitly create its first local owner\./);
  assert.match(page, /setLocalFirstSetupNeeded\(true\)/);
  assert.doesNotMatch(page, /const passwordHash = await passwordDigest\("1234", salt\)/);
  assert.match(page, /localFirstSetupNeeded \? <button type="button" className="system-trial-link"/);
  assert.match(page, /setShowLocalFirstSetup\(true\)/);
  assert.match(page, /setLocalFirstSetupNeeded\(false\)/);
});

test("Windows training link opens the hosted course page while web keeps the same local route", () => {
  assert.match(page, /LICENSE_SERVER_BASE_URL \+ "\/training"/);
  assert.match(page, /href=\{isDesktopApp \? LICENSE_SERVER_BASE_URL \+ "\/training" : "\/training"\}/);
});

test("Windows login does not expose password recovery or Google OAuth", () => {
  assert.match(page, /!isDesktopApp && loginMode==="online"&&<a className="system-forgot-link"/);
  assert.match(page, /!isDesktopApp && <div className="system-login-tabs">/);
  assert.match(page, /!isDesktopApp && loginMode==="online"&&<a className="system-google-placeholder" href="\/api\/auth\/google"/);
});

test("Google OAuth validates state and verified email before creating a normal owner session", () => {
  assert.match(googleStart, /GOOGLE_CLIENT_ID/);
  assert.match(googleStart, /rrr_google_oauth_state/);
  assert.match(googleCallback, /timingSafeEqual/);
  assert.match(googleCallback, /profile\.email_verified !== true/);
  assert.match(googleCallback, /createSession\(/);
  assert.match(googleCallback, /#google_session=/);
  assert.match(page, /google_session=/);
});
