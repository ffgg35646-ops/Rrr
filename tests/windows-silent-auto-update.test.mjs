import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const updater = readFileSync(new URL("../desktop/updater.cjs", import.meta.url), "utf8");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

test("Windows updates download and install automatically without a confirmation prompt", () => {
  assert.doesNotMatch(updater, /showMessageBox|تنزيل التحديث وتثبيته|لاحقاً/);
  assert.match(updater, /requestBuffer\(updateAsset\.browser_download_url\)/);
  assert.match(updater, /sha256\(binary\) !== expected/);
  assert.match(updater, /schedulePortableReplacement\(staged, executable\)/);
  assert.match(updater, /scheduleInstalledSetupUpdate\(staged, executable\)/);
  assert.match(updater, /app\.quit\(\)/);
});

test("the installed app checks for updates before opening and falls back to offline startup", () => {
  const check = main.indexOf("await portableUpdater.checkForWindowsUpdate()");
  const open = main.indexOf("createMainWindow();", check);
  assert.ok(check >= 0 && open > check, "update check must happen before opening the app");
  assert.match(main.slice(check, open), /catch \(error\)/);
  assert.match(main.slice(check, open), /سيستمر البرنامج بالإصدار المحلي/);
});
