import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const syncRoute = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");

test("fresh Windows installations require explicit first local manager creation instead of a factory admin", () => {
  assert.match(page, /if \(!users\.length\)\s*\{\s*\/\/ A fresh Windows installation must explicitly create its first local owner\./);
  assert.match(page, /setLocalFirstSetupNeeded\(true\)/);
  assert.doesNotMatch(page, /const passwordHash = await passwordDigest\("1234", salt\)/);
  assert.match(page, /localFirstSetupNeeded \? <button type="button" className="system-trial-link"/);
  assert.match(page, /setShowLocalFirstSetup\(true\)/);
});

test("existing Windows installations are migrated only when the device owner still uses 1234", () => {
  assert.match(page, /const localDeviceAdmin = users\.find\(\(user\) => user\.id === localDeviceAdminId\)/);
  assert.match(page, /passwordDigest\("1234", localDeviceAdmin\.salt\)/);
  assert.match(page, /localDeviceAdmin\.passwordHash === factoryPasswordHash/);
  assert.match(page, /mustChangePassword: true/);
});

test("local login blocks entry until an initial password change is completed", () => {
  const loginAt = page.indexOf("if (selected.mustChangePassword)");
  assert.notEqual(loginAt, -1);
  const loginGate = page.slice(loginAt, loginAt + 500);
  assert.match(loginGate, /setLocalPasswordSetupUser\(selected\)/);
  assert.match(loginGate, /return;/);
  assert.match(page, /localNewPassword\.length < 8/);
  assert.match(page, /mustChangePassword: false/);
});

test("sync API enforces the bounded reader, logs 8 MiB warnings, and rejects over-limit bodies", () => {
  assert.match(syncRoute, /readSyncRequestBody/);
  assert.match(syncRoute, /parsedBody\.byteLength >= SYNC_REQUEST_WARNING_BYTES/);
  assert.match(syncRoute, /status: 413/);
  assert.match(syncRoute, /status: 400/);
});
test("sync rejects an operation that would grow the persisted shop snapshot beyond 14 MiB", () => {
  assert.match(syncRoute, /const nextSnapshotBytes = bsonDocumentByteLength/);
  assert.match(syncRoute, /currentSnapshotBytes = bsonDocumentByteLength/);
  assert.match(syncRoute, /shouldRejectSnapshotGrowth\(currentSnapshotBytes, nextSnapshotBytes\)/);
  assert.match(syncRoute, /SYNC_SNAPSHOT_TOO_LARGE_MESSAGE/);
});

test("only privileged owners/admins receive the 8 MiB snapshot warning metadata", () => {
  assert.match(syncRoute, /access\.privileged \? \{/);
  assert.match(syncRoute, /snapshotWarning: snapshotSizeBytes >= SYNC_REQUEST_WARNING_BYTES/);
  assert.match(page, /setSnapshotSizeNotice\(data\.snapshotWarning/);
  assert.match(page, /snapshotSizeNotice &&/);
});
test("sync route rejects valid JSON primitives that are not object payloads", () => {
  assert.match(syncRoute, /const parsedSyncBody: unknown = parsedBody\.body/);
  assert.match(syncRoute, /!parsedSyncBody \|\| typeof parsedSyncBody !== "object" \|\| Array\.isArray\(parsedSyncBody\)/);
  assert.match(syncRoute, /بيانات المزامنة يجب أن تكون كائن JSON صالحًا/);
});
