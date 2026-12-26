import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../app/api/staff-users/sync/route.ts", import.meta.url), "utf8");
const syncRoute = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const localUsersScreen = readFileSync(new URL("../components/local-users-screen.tsx", import.meta.url), "utf8");
const emailVerification = readFileSync(new URL("../app/api/staff-users/email-verification/route.ts", import.meta.url), "utf8");
const staffSync = readFileSync(new URL("../app/api/staff-users/sync/route.ts", import.meta.url), "utf8");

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
  assert.match(page, /mode: "replace", snapshot: outgoing/);
  assert.match(page, /staffUsers \? \{ staffUsers \} : \{\}/);
  assert.match(page, /fetch\(apiUrl\("\/api\/staff-users\/sync"\), \{ headers: syncHeaders \}\)/);
  assert.match(page, /db\.localUsers\.put\(\{/);
  assert.match(page, /remoteUsername: ""/);
});

test("the local device administrator is excluded from staff credential transfer", () => {
  assert.match(page, /!\["admin", "owner"\]\.includes\(String\(user\.role \|\| ""\)\.trim\(\)\.toLowerCase\(\)\)/);
  assert.match(page, /session\.localUser && session\.deviceOwner/);
});


test("full replacement sync preserves staff accounts created by other offline devices", () => {
  assert.match(syncRoute, /staffUsers\?: Array<Record<string, unknown>>/);
  assert.match(syncRoute, /preparedStaffUsers !== null/);
  assert.doesNotMatch(syncRoute, /staffCollection\.deleteMany\(/);
  assert.match(syncRoute, /Absence from one offline device is not a deletion request/);
  assert.match(syncRoute, /session\.withTransaction/);
});

test("Windows sends the full staff-user list when it is the sync source", () => {
  assert.match(page, /const staffUsers = session\.localUser && session\.deviceOwner/);
  assert.match(page, /counterpartReplacedSnapshot/);
  assert.match(page, /remoteStaffIds\.has\(user\.id\)/);
});

test("website login does not offer or require a browser-local account", () => {
  assert.doesNotMatch(page, />دخول كمستخدم<\/button>/);
  assert.match(page, /سجّل الدخول بحساب الموقع من قسم الأدمن أو المستخدم/);
  assert.match(page, /loginSection === "admin"/);
  assert.match(page, /loginSection === "user"/);
});

test("user page permission selection supports select-all and clear-all", () => {
  const screen = readFileSync(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /تحديد كل الصفحات/);
  assert.match(screen, /إزالة تحديد الكل/);
  assert.match(screen, /const tabs=\[\["users","المستخدمون"\]\]/);
});


test("manual sync keeps its action without the removed explanatory paragraphs", () => {
  const screen = readFileSync(new URL("../components/sync-management-screen.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screen, /تُستبدل بها بيانات الطرف الآخر بالكامل/);
  assert.doesNotMatch(screen, /لا تضغط إلا إذا كان هذا هو الجهاز الذي يحتوي على البيانات الصحيحة/);
  assert.match(screen, /تحديث بيانات Windows/);
  assert.match(screen, /تحديث بيانات الويب/);
});


test("automatic sync detects local-user-only changes and performs an initial full sync", () => {
  assert.match(page, /function localStaffSyncSignature\(users: LocalUserRecord\[\]\)/);
  assert.match(page, /staffUsersChanged = !previousSignature/);
  assert.match(page, /snapshotChanged = !syncedVersion/);
  assert.match(page, /autoSnapshotSyncVersion/);
  assert.match(page, /staffUsersSyncSignature/);
});


test("Windows snapshot replacement scopes duplicate checks to its tenant and updates legacy staff IDs", () => {
  assert.match(syncRoute, /accountId: identity\.accountId,\s*storeId,\s*\$or: \[/);
  assert.match(syncRoute, /ObjectId\.isValid\(id\) \? \[\{ _id: new ObjectId\(id\) \}\]/);
  assert.match(syncRoute, /existingId\?: ObjectId/);
  assert.match(syncRoute, /filter: entry\.existingId \?/);
});

test("website login cannot enter the Windows-local authentication branch", () => {
  assert.match(page, /if \(isDesktopApp && loginMode === "local"\)/);
  assert.match(page, /isDesktopApp && loginMode === "local"/);
  assert.match(page, /يلزم الاتصال بالإنترنت لتسجيل الدخول إلى الموقع/);
});


test("online staff login requires a verified email and keeps admin and user identities separate", () => {
  const login = readFileSync(new URL("../app/api/auth/login/route.ts", import.meta.url), "utf8");
  assert.match(page, /loginSection === "admin"/);
  assert.match(page, /loginSection === "user"/);
  assert.match(login, /loginType === "user"/);
  assert.match(login, /emailVerified !== true/);
  assert.match(login, /حساب الإدارة يجب أن يدخل من قسم الأدمن/);
});


test("staff credentials cannot sync until the owner verifies each local user's unique email", () => {
  assert.match(localUsersScreen, /البريد الإلكتروني للمزامنة/);
  assert.match(localUsersScreen, /إرسال رابط التوثيق/);
  assert.match(localUsersScreen, /تحديث حالة البريد/);
  assert.match(emailVerification, /emailVerificationHash/);
  assert.match(emailVerification, /sendAuthEmail/);
  assert.match(emailVerification, /emailVerified: false/);
  assert.match(syncRoute, /existing\?\.emailVerified !== true/);
  assert.match(staffSync, /existing\?\.emailVerified !== true/);
});
