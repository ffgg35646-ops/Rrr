import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("web account-save writes are tenant-authenticated and independent from Windows transfer mode", () => {
  assert.match(route, /"account-save"/);
  assert.match(route, /if \(purpose === "account-save"\) return side === "web" \? null/);
  assert.match(page, /"x-rrr-sync-purpose": "account-save"/);
  assert.match(page, /ops: batch/);
  assert.match(page, /await db\.pending\.bulkDelete\(appliedIds\)/);
});

test("new web browsers can detect whether the tenant already has a cloud snapshot", () => {
  assert.match(route, /const hasCloudActivity = Number\(state\?\.version \|\| 1\) > 1/);
  assert.match(route, /hasCloudActivity,/);
  assert.match(page, /fetch\(apiUrl\("\/api\/sync\?bootstrap=1"\)/);
  assert.match(page, /if \(canReplaceTenantSnapshot\(session\) && !cloud\.hasCloudActivity && local && hasBusinessSnapshotContent\(local\)\)/);
});

test("legacy browser data is initialized only into an empty tenant and cannot replace existing cloud data", () => {
  assert.match(page, /onlyIfEmpty: true/);
  assert.match(route, /if \(body\.onlyIfEmpty && identity\.side !== "web"\)/);
  assert.match(route, /if \(currentVersion > 1 \|\| current\?\.migratedFromLegacy \|\| existingActivity \|\| snapshotHasBusinessData\(existingSnapshot\)\)/);
  assert.match(route, /initializationLostRace/);
  assert.match(route, /alreadyInitialized: true/);
});

test("web browsers refresh the same account snapshot without automatically requesting a Windows transfer", () => {
  assert.match(page, /refreshWebAccountSnapshot\\(auth\\)/);
  assert.match(page, /webSnapshotHydrationRef\\.current === hydrationKey/);
  assert.match(page, /void refreshWebAccountSnapshot\\(session\\)/);
  const licenseRefresh = page.slice(page.indexOf("  async function refreshLicense"), page.indexOf("  async function refreshSyncMode"));
  assert.doesNotMatch(licenseRefresh, /refreshWebAccountSnapshot/);
  assert.match(page, /Persist browser operations to the account cloud without triggering a/);
  assert.match(page, /requestCounterpartTransfer\\(auth\\)/);
});
