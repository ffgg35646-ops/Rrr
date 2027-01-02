import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/desktop-release.yml", import.meta.url), "utf8");
const updater = readFileSync(new URL("../desktop/updater.cjs", import.meta.url), "utf8");
test("Windows release builds, verifies, and publishes only the standalone portable app", () => {
  assert.match(workflow, /Build standalone Windows portable executable/);
  assert.match(workflow, /Windows Portable package verified/);
  assert.match(workflow, /RRR-Windows-Portable\.exe/);
  assert.match(workflow, /Upload Windows portable executable/);
  assert.doesNotMatch(workflow, /npm --prefix desktop run dist/);
  assert.doesNotMatch(workflow, /Windows-7-Offline-.*Setup/);
  assert.match(workflow, /\$asset\.FullName \+ "\.sha256"/);
});

test("installed updater uses Windows 7-compatible WMI process lookup", () => {
  assert.match(updater, /Get-WmiObject Win32_Process/);
  assert.doesNotMatch(updater, /Get-CimInstance/);
  assert.match(updater, /WaitForExit\(5000\)/);
  assert.match(updater, /portable launcher failed during startup/);
  assert.doesNotMatch(updater, /\$runningTarget/);
});


test("Windows updater pins TLS 1.2 and keeps certificate validation enabled", () => {
  assert.ok(updater.includes('const TLS_MIN_VERSION = "TLSv1.2"'));
  assert.equal((updater.match(/minVersion: TLS_MIN_VERSION/g) || []).length, 2);
  assert.equal((updater.match(/rejectUnauthorized: true/g) || []).length, 2);
  assert.doesNotMatch(updater, /rejectUnauthorized: false/);
});

test("Windows updater prefers GitHub's SHA-256 asset digest and retains checksum-file fallback", () => {
  assert.ok(updater.includes("function parseAssetDigest(value)"));
  assert.ok(updater.includes("parseAssetDigest(updateAsset && updateAsset.digest)"));
  assert.ok(updater.includes("releaseDigest ? Promise.resolve(null) : requestBuffer(checksumAsset.browser_download_url)"));
  assert.ok(updater.includes('parseChecksum(checksumText.toString("utf8"))'));
});

test("Windows updater enforces download size limits and matches the published asset size", () => {
  assert.ok(updater.includes("downloadedBytes > MAX_DOWNLOAD_BYTES"));
  assert.ok(updater.includes("downloadResult.downloadedBytes !== advertisedSize"));
  assert.ok(updater.includes("sha256(fs.readFileSync(temporary)) !== expected"));
});

test("Windows releases are built only for main-branch changes that affect the Windows app", () => {
  const pushStart = workflow.indexOf("  push:");
  const dispatchStart = workflow.indexOf("  workflow_dispatch:", pushStart);
  assert.ok(pushStart >= 0 && dispatchStart > pushStart, "main push trigger should exist");
  const pushBlock = workflow.slice(pushStart, dispatchStart);
  assert.ok(pushBlock.includes("branches: [main]"));
  for (const path of ["app/**", "components/**", "lib/**", "public/**", "desktop/**", "package.json", "next.config.ts"]) {
    assert.ok(pushBlock.includes('"' + path + '"'), "missing Windows build path filter: " + path);
  }
  assert.equal(pushBlock.includes('"tests/**"'), false);
  assert.equal(pushBlock.includes('".github/workflows/desktop-release.yml"'), false);
});


test("Windows updater exposes only a friendly retry message when update checks fail", () => {
  assert.ok(updater.includes('const UPDATE_UNAVAILABLE_MESSAGE = "لا يوجد تحديث متاح حاليًا، سنحاول مرة أخرى لاحقًا."'));
  assert.equal((updater.match(/phase: "error", message: UPDATE_UNAVAILABLE_MESSAGE/g) || []).length, 2);
  assert.doesNotMatch(updater, /phase: "error", message: String\(error/);
});
