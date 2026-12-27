import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/desktop-release.yml", import.meta.url), "utf8");
const updater = readFileSync(new URL("../desktop/updater.cjs", import.meta.url), "utf8");
const packageConfig = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));

test("Windows release builds installer packages required by the installed-app updater", () => {
  assert.match(packageConfig.scripts.dist, /--x64/);
  assert.match(packageConfig.scripts.dist, /--ia32/);
  assert.match(workflow, /npm --prefix desktop run dist/);
  assert.match(workflow, /RRR-Windows-7-Offline-x64-\*-Setup\.exe/);
  assert.match(workflow, /RRR-Windows-7-Offline-ia32-\*-Setup\.exe/);
});

test("GitHub releases publish portable and both installer assets with checksums", () => {
  assert.match(workflow, /RRR-Windows-Portable\.exe/);
  assert.match(workflow, /Get-ChildItem -Path "desktop\/release\/RRR-Windows-7-Offline-\*-Setup\.exe"/);
  assert.match(workflow, /Expected Portable, x64 Setup, and ia32 Setup update packages/);
  assert.match(workflow, /\$asset\.FullName \+ "\.sha256"/);
});

test("installed updater uses Windows 7-compatible WMI process lookup", () => {
  assert.match(updater, /Get-WmiObject Win32_Process/);
  assert.doesNotMatch(updater, /Get-CimInstance/);
});
