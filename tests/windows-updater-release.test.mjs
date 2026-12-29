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
