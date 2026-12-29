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
});


test("Windows updater pins TLS 1.2 and keeps certificate validation enabled", () => {
  assert.match(updater, /const TLS_MIN_VERSION = "TLSv1\\.2"/);
  assert.equal((updater.match(/minVersion: TLS_MIN_VERSION/g) || []).length, 2);
  assert.equal((updater.match(/rejectUnauthorized: true/g) || []).length, 2);
  assert.doesNotMatch(updater, /rejectUnauthorized: false/);
});

test("Windows updater prefers GitHub's SHA-256 asset digest and retains checksum-file fallback", () => {
  assert.match(updater, /function parseAssetDigest\\(value\\)/);
  assert.match(updater, /parseAssetDigest\\(updateAsset && updateAsset\\.digest\\)/);
  assert.match(updater, /releaseDigest \\? Promise\\.resolve\\(null\\) : requestBuffer\\(checksumAsset\\.browser_download_url\\)/);
  assert.match(updater, /parseChecksum\\(checksumText\\.toString\\("utf8"\\)\\)/);
});

test("Windows updater enforces download size limits and matches the published asset size", () => {
  assert.match(updater, /downloadedBytes > MAX_DOWNLOAD_BYTES/);
  assert.match(updater, /downloadResult\\.downloadedBytes !== advertisedSize/);
  assert.match(updater, /sha256\\(fs\\.readFileSync\\(temporary\\)\\) !== expected/);
});

test("Windows releases are built only for main-branch changes that affect the Windows app", () => {
  const pushBlock = workflow.match(/  push:\\n([\\s\\S]*?)  workflow_dispatch:/);
  assert.ok(pushBlock, "main push trigger should exist");
  assert.match(pushBlock[1], /branches: \\[main\\]/);
  for (const path of ["app/**", "components/**", "lib/**", "public/**", "desktop/**", "package.json", "next.config.ts"]) {
    assert.ok(pushBlock[1].includes('"' + path + '"'), "missing Windows build path filter: " + path);
  }
  assert.equal(pushBlock[1].includes('"tests/**"'), false);
  assert.equal(pushBlock[1].includes('".github/workflows/desktop-release.yml"'), false);
});
