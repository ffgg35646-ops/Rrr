import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEmail,
  isValidEmail,
  passwordValidationError,
  isUnexpiredAction,
  buildAuthActionUrl
} from "../lib/auth-flow.ts";

test("account emails are normalized before uniqueness and rate-limit checks", () => {
  assert.equal(normalizeEmail("  USER@Example.COM "), "user@example.com");
  assert.equal(isValidEmail(" User@Example.com "), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail("a@b"), false);
});

test("signup and password recovery share the same password and confirmation policy", () => {
  assert.match(passwordValidationError("short") || "", /8/);
  assert.match(passwordValidationError("strong-password", "different-password") || "", /غير مطابق/);
  assert.equal(passwordValidationError("strong-password", "strong-password"), null);
  assert.match(passwordValidationError("x".repeat(257)) || "", /256/);
});

test("single-use email action expiry rejects expired and malformed timestamps", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  assert.equal(isUnexpiredAction("2026-12-14T12:30:00.000Z", now), true);
  assert.equal(isUnexpiredAction("2026-12-14T11:59:59.000Z", now), false);
  assert.equal(isUnexpiredAction("invalid", now), false);
  assert.equal(isUnexpiredAction(null, now), false);
});

test("verification and recovery action links stay on the configured HTTPS origin", () => {
  const verify = new URL(buildAuthActionUrl("https://app.example.com", "/verify-email", "verify-token"));
  assert.equal(verify.origin, "https://app.example.com");
  assert.equal(verify.pathname, "/verify-email");
  assert.equal(verify.searchParams.get("token"), "verify-token");

  const reset = new URL(buildAuthActionUrl("https://app.example.com", "/reset-password", "reset-token"));
  assert.equal(reset.pathname, "/reset-password");
  assert.equal(reset.searchParams.get("token"), "reset-token");

  assert.throws(() => buildAuthActionUrl("http://app.example.com", "/reset-password", "x"), /HTTPS/);
  assert.throws(() => buildAuthActionUrl("https://app.example.com", "//attacker.example", "x"), /Invalid/);
});

test("sync mode endpoint validates active web sessions and restricts global changes to owners/admins", () => {
  const source = readFileSync(new URL("../app/api/sync/mode/route.ts", import.meta.url), "utf8");
  assert.match(source, /userId: String\(session\.sub \|\| ""\)/);
  assert.match(source, /actor\.active === false/);
  assert.match(source, /requireAdmin && !identity\.legacyOwner && !\["owner", "admin"\]/);
  assert.match(source, /validateWebIdentity\(identity, db, true\)/);
});

test("separate device pairing codes are retired while license redemption and owner login remain rate-limited", () => {
  const pairing = readFileSync(new URL("../app/api/device/pair/request/route.ts", import.meta.url), "utf8");
  const licensing = readFileSync(new URL("../app/api/license/redeem/route.ts", import.meta.url), "utf8");
  const ownerLogin = readFileSync(new URL("../app/api/owner-admin/login/route.ts", import.meta.url), "utf8");
  for (const source of [licensing, ownerLogin]) {
    assert.match(source, /rateLimitExceeded/);
    assert.match(source, /requestIp\(request\)/);
    assert.match(source, /status: 429/);
    assert.match(source, /Retry-After/);
  }
  assert.match(pairing, /status: 410/);
  assert.match(pairing, /نفس كود التفعيل مدى الحياة/);
  assert.match(licensing, /license-redeem-device/);
  assert.match(ownerLogin, /owner-admin-login-user/);
});

test("administrative and sync API server failures do not expose raw database errors", () => {
  const paths = [
    "../app/api/sync/mode/route.ts",
    "../app/api/sync/transfer/route.ts",
    "../app/api/owner-admin/login/route.ts",
    "../app/api/owner-admin/settings/route.ts",
    "../app/api/owner-admin/codes/route.ts",
    "../app/api/owner-admin/devices/route.ts",
    "../app/api/license/redeem/route.ts"
  ];
  for (const path of paths) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(source, /error:\s*error\.message/);
    assert.doesNotMatch(source, /error:\s*message\s*,\s*\{\s*status:\s*503/);
  }
});

test("device polling validates bounded device identifiers and secrets", () => {
  const poll = readFileSync(new URL("../app/api/device/pair/poll/route.ts", import.meta.url), "utf8");
  const status = readFileSync(new URL("../app/api/device/pair/status/route.ts", import.meta.url), "utf8");
  for (const source of [poll, status]) {
    assert.match(source, /\[a-zA-Z0-9_-\]\{12,120\}/);
    assert.match(source, /deviceSecret\.length > 180/);
  }
});

test("sync transfer requests are denied to disabled web accounts", () => {
  const source = readFileSync(new URL("../app/api/sync/transfer/route.ts", import.meta.url), "utf8");
  assert.match(source, /activeWebUser\(who, db\)/);
  assert.match(source, /actor\.active !== false/);
});


test("web staff are blocked by branch scope before local IndexedDB save while Windows local users remain outside the web gate", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /canApplyOperation\(snapshot, webAccess, operation\)/);
  assert.match(page, /canAccessBranchOperation\(snapshot, webAccess, operation\)/);
  assert.match(page, /if \(isWebStaff && \(/);
  assert.match(page, /!auth\.localUser/);
});

test("legacy unlink and device status remain owner-scoped while new linking uses license redemption", () => {
  const pair = readFileSync(new URL("../app/api/device/pair/redeem/route.ts", import.meta.url), "utf8");
  const unlink = readFileSync(new URL("../app/api/device/unlink/route.ts", import.meta.url), "utf8");
  const status = readFileSync(new URL("../app/api/device/account-status/route.ts", import.meta.url), "utf8");
  const owner = readFileSync(new URL("../lib/owner-auth.ts", import.meta.url), "utf8");
  const license = readFileSync(new URL("../app/api/license/redeem/route.ts", import.meta.url), "utf8");
  for (const source of [unlink, status]) assert.match(source, /getAccountOwner\(request\)/);
  assert.match(pair, /status: 410/);
  assert.match(owner, /accountId: session\.accountId/);
  assert.match(owner, /storeId: session\.storeId/);
  assert.match(owner, /active: \{ \$ne: false \}/);
  assert.match(owner, /role !== "owner" && role !== "admin"/);
  assert.match(license, /!sessionUser\.legacyOwner && !\["owner", "admin"\]/);
  assert.match(license, /if \(platform === "web"\)/);
});

test("new device linking uses the same lifetime license code and remains tenant-scoped", () => {
  const pair = readFileSync(new URL("../app/api/device/pair/redeem/route.ts", import.meta.url), "utf8");
  const request = readFileSync(new URL("../app/api/device/pair/request/route.ts", import.meta.url), "utf8");
  const license = readFileSync(new URL("../app/api/license/redeem/route.ts", import.meta.url), "utf8");
  const unlink = readFileSync(new URL("../app/api/device/unlink/route.ts", import.meta.url), "utf8");
  const status = readFileSync(new URL("../app/api/device/account-status/route.ts", import.meta.url), "utf8");
  assert.match(pair, /status: 410/);
  assert.match(request, /status: 410/);
  assert.ok(license.includes("uses." + "$" + "{platform}"));
  assert.match(license, /otherUse\?\.accountId/);
  assert.match(license, /linkStatus: otherUse \? "linked"/);
  assert.match(unlink, /storeId: session\.storeId/);
  assert.match(status, /storeId: session\.storeId/);
  assert.match(status, /collection\("license_devices"\)/);
});

test("local Windows staff are restricted by their configured role and branch before local save", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /auth\.localUser && !auth\.remoteStaff[\s\S]*?!auth\.deviceOwner/);
  assert.match(page, /canApplyOperation\(snapshot, webAccess, operation\)/);
  assert.match(page, /canAccessBranchOperation\(snapshot, webAccess, operation\)/);
  assert.match(page, /auth\.localUser && !auth\.remoteStaff && auth\.deviceOwner/);
});


test("staff account management is tenant-scoped, rate-limited, and rejects reserved administrator roles", () => {
  const route = readFileSync(new URL("../app/api/staff-users/route.ts", import.meta.url), "utf8");
  const shop = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  assert.match(route, /_id: new ObjectId\(session\.sub\),[\s\S]*accountId: session\.accountId,[\s\S]*storeId: session\.storeId/);
  assert.match(route, /find\(\{[\s\S]*accountId: access\.session\.accountId,[\s\S]*storeId: access\.session\.storeId/);
  assert.match(route, /updateOne\(\{[\s\S]*accountId: access\.session\.accountId,[\s\S]*storeId: access\.session\.storeId/);
  assert.match(route, /rateLimitExceeded\(\[/);
  assert.match(route, /staff-user-write-account/);
  assert.match(route, /staff-user-write-ip/);
  assert.match(route, /\["owner", "admin"\]\.includes\(role\.trim\(\)\.toLowerCase\(\)\)/);
  assert.match(route, /password\.length < 10/);
  assert.match(shop, /addedReserved/);
  assert.match(shop, /أدوار owner وadmin محجوزة/);
  assert.match(screen, /minLength=\{10\}/);
});


test("new authenticated browser can read its tenant snapshot during automatic sync without opening write access", () => {
  const source = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");
  assert.match(source, /A snapshot bootstrap is a read-only, tenant-scoped download/);
  assert.match(source, /const isBootstrapRead = url\.searchParams\.get\("bootstrap"\) === "1" \|\| !url\.searchParams\.has\("since"\)/);
  assert.match(source, /const purposeError = isBootstrapRead\s*\? null\s*:\s*await enforceSyncPurpose/);
  assert.match(source, /if \(purposeError\) return NextResponse\.json\(\{ error: purposeError, modeBlocked: true \}, \{ status: 409 \}\)/);
  assert.match(source, /if \(body\.mode === "replace"\)\s*\{\s*if \(!access\.privileged\)/);
});


test("Windows restores the saved local session after restart and explicit logout clears it", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const startup = page.slice(page.indexOf("// Keep Windows authentication local and restore"), page.indexOf('const savedSnapshot = await db.kv.get("snapshot")'));
  assert.match(startup, /savedDesktopAuth/);
  assert.match(startup, /savedDesktopAuth\?\.localUser/);
  assert.match(startup, /activeUsers\.find\(\(user\) => user\.id === savedDesktopAuth\.user\.id\)/);
  assert.match(startup, /setAuth\(savedDesktopAuth\)/);
  assert.doesNotMatch(startup, /Keep Windows authentication local and restore[\s\S]{0,180}db\.kv\.delete\("auth"\)/);
  const logout = page.slice(page.indexOf("async function logout()"), page.indexOf("const loadAuditEvents"));
  assert.match(logout, /kv\.delete\("auth"\)/);
});
