import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../app/api/staff-users/sync/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("staff credential sync is restricted to the linked owner/device tenant", () => {
  assert.match(route, /getActiveDevice\(request\)/);
  assert.match(route, /getLicenseAccessError\(db, "windows", deviceId/);
  assert.match(route, /accountId: access\.accountId/);
  assert.match(route, /storeId: access\.storeId/);
  assert.match(route, /!\["owner", "admin"\]\.includes\(String\(user\.role \|\| ""\)\.trim\(\)\.toLowerCase\(\)\)/);
});

test("staff sync transfers only salted password hashes, never plaintext passwords", () => {
  assert.match(route, /passwordHash/);
  assert.match(route, /salt/);
  assert.match(route, /\^\[a-f0-9\]\{64\}\$/i);
  assert.doesNotMatch(route, /password:\s*String\(input\./);
});

test("Windows uploads local staff credentials and downloads online staff credentials", () => {
  assert.match(page, /fetch\("\/api\/staff-users\/sync",\s*\{\s*method: "POST"/);
  assert.match(page, /fetch\("\/api\/staff-users\/sync", \{ headers: syncHeaders \}\)/);
  assert.match(page, /db\.localUsers\.put\(\{/);
  assert.match(page, /remoteUsername: ""/);
});

test("the local device administrator is excluded from staff credential transfer", () => {
  assert.match(page, /!\["admin", "owner"\]\.includes\(String\(user\.role \|\| ""\)\.trim\(\)\.toLowerCase\(\)\)/);
  assert.match(page, /session\.localUser && session\.deviceOwner/);
});


test("full replacement sync removes stale staff accounts but preserves owner and admin accounts", () => {
  assert.match(route, /replace\?: boolean/);
  assert.match(route, /if \(replace\)/);
  assert.match(route, /collection\.deleteMany\(/);
  assert.match(route, /role: \{ \$nin: \["owner", "admin"\] \}/);
  assert.match(route, /shopUserId: \{ \$nin: keepIds \}/);
  assert.match(route, /session\.withTransaction/);
});

test("Windows sends the full staff-user list when it is the sync source", () => {
  assert.match(page, /users: localStaff, replace: true/);
  assert.match(page, /counterpartReplacedSnapshot/);
  assert.match(page, /remoteStaffIds\.has\(user\.id\)/);
});

test("website login does not offer or require a browser-local account", () => {
  assert.doesNotMatch(page, />دخول كمستخدم<\/button>/);
  assert.match(page, /سجّل الدخول بحساب الموقع/);
});

test("user page permission selection supports select-all and clear-all", () => {
  const screen = readFileSync(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /تحديد كل الصفحات/);
  assert.match(screen, /إزالة تحديد الكل/);
  assert.match(screen, /const tabs=\[\["users","المستخدمون"\]\]/);
});
