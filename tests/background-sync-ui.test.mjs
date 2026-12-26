import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = readFileSync(path.resolve(import.meta.dirname, "../app/page.tsx"), "utf8");

function section(startMarker, endMarker, startAt = 0) {
  const start = page.indexOf(startMarker, startAt);
  assert.notEqual(start, -1, "Missing source marker: " + startMarker);
  const end = page.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, "Missing end marker: " + endMarker);
  return page.slice(start, end);
}

test("background pulls never navigate away from the page the user is viewing", () => {
  const pull = section("  async function pullRemoteOnly", "  async function passiveAutoCycle");
  assert.doesNotMatch(pull, /setActivePage\s*\(/);
  assert.doesNotMatch(pull, /const landing\s*=/);
  assert.match(pull, /identityChanged/);
});

test("idle incremental sync advances its cursor without refreshing the visible snapshot", () => {
  const pull = section("  async function pullRemoteOnly", "  async function passiveAutoCycle");
  const idleCheck = pull.indexOf("if (!remoteOperations.length)");
  const visibleSnapshotUpdate = pull.indexOf("setSnapshot(next)", idleCheck);
  assert.notEqual(idleCheck, -1);
  assert.notEqual(visibleSnapshotUpdate, -1);
  assert.match(pull.slice(idleCheck, visibleSnapshotUpdate), /return true/);
  assert.match(pull, /const remoteOperations = events.filter/);
});

test("background sync preserves the same local-user state when remote staff have not changed", () => {
  const pull = section("  async function pullRemoteOnly", "  async function passiveAutoCycle");
  assert.match(
    pull,
    /setLocalUsers\(current => JSON\.stringify\(current\) === JSON\.stringify\(refreshedLocalUsers\) \? current : refreshedLocalUsers\)/
  );
});

test("periodic background pulls and requested transfers are silent in the foreground UI", () => {
  const passive = section("  async function passiveAutoCycle", "  useEffect(() => {");
  assert.match(passive, /pullRemoteOnly\(session, true\)/);

  const transfer = section("const receiveRequestedTransfer", "  async function saveBusinessDomain");
  assert.match(transfer, /pullRemoteOnly\(session, true\)/);
  assert.doesNotMatch(transfer, /setSyncMessage\s*\(/);
});

test("automatic background uploads do not publish progress or errors into the visible sync screen", () => {
  const runBackground = section("const runBackgroundCycle = async", "const handleOnline");
  assert.match(runBackground, /uploadPendingOnly\(session, "automatic", true\)/);
  assert.doesNotMatch(runBackground, /setSyncMessage\s*\(/);
  assert.match(page, /async function uploadPendingOnly\([\s\S]*?quiet = false/);
  assert.match(page, /if \(!quiet\) setSyncMessage\(friendlyError\(error, "تعذر إرسال العمليات المحلية."\)\)/);
});


test("full snapshot replacements publish the workspace only after its matching domain identity is saved", () => {
  const pull = section("  async function pullRemoteOnly", "  async function passiveAutoCycle");
  const fullReplacement = pull.slice(0, pull.indexOf("      let cursor = await db.kv.get(\"syncCursor\")"));
  const fullPublish = fullReplacement.indexOf("setSnapshot(replacement)");
  const fullIdentity = fullReplacement.indexOf("const identityChanged");
  assert.notEqual(fullIdentity, -1);
  assert.ok(fullPublish > fullIdentity, "full replacement must save auth/domain before publishing the snapshot");

  const replacementEvent = pull.slice(pull.indexOf("if ((replacementEvent &&"), pull.indexOf("if (data.complete === false"));
  const eventPublish = replacementEvent.indexOf("setSnapshot(replacement)");
  const eventIdentity = replacementEvent.indexOf("const identityChanged");
  assert.notEqual(eventIdentity, -1);
  assert.ok(eventPublish > eventIdentity, "replacement event must save auth/domain before publishing the snapshot");
});



test("license token refreshes do not restart background sync and transfer polling timers", () => {
  assert.match(page, /const authRef = useRef<AuthSession \\| null>\\(auth\\)/);
  assert.match(page, /authRef\\.current = auth/);
  assert.match(page, /}, \\[auth\\?\\.user\\?\\.id, Boolean\\(auth\\?\\.localUser\\), Boolean\\(auth\\?\\.remoteStaff\\), syncMode, syncIntervalSeconds, syncModeLoading, syncIsOwner, licenseStatus\\]\\);/);
  assert.match(page, /const session = authRef\\.current;[\\s\\S]*?uploadPendingOnly\\(session, "automatic", true\\)/);
  assert.match(page, /pullRemoteOnly\\(session, true\\)/);
});

test("web account full bootstrap runs once per signed-in user, not on every license check", () => {
  const license = section("  async function refreshLicense", "  async function refreshSyncMode");
  assert.doesNotMatch(license, /refreshWebAccountSnapshot/);
  assert.match(page, /webSnapshotHydrationRef\\.current === hydrationKey/);
  assert.match(page, /void refreshWebAccountSnapshot\\(session\\)/);
});
