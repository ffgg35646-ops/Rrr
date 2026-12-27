import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("Windows desktop remains a single-instance local application", () => {
  const main = read("desktop/main.cjs");
  assert.match(main, /app\.requestSingleInstanceLock\(\)/);
  assert.match(main, /app\.on\(["']second-instance["']/);
  assert.match(main, /mainWindow\.isMinimized\(\)/);
  assert.match(main, /mainWindow\.restore\(\)/);
  assert.match(main, /mainWindow\.focus\(\)/);
});

test("native printer discovery and selected-device validation are implemented", () => {
  const printer = read("desktop/printer.cjs");
  assert.match(printer, /getPrintersAsync\(\)/);
  assert.match(printer, /printer\.name === requested/);
  assert.match(printer, /PRINTER_NOT_FOUND/);
  assert.match(printer, /deviceName: printer\.name/);
});

test("PDF files are parsed locally and queued for silent printing with detected or custom paper sizes", () => {
  const printer = read("desktop/printer.cjs");
  const preload = read("desktop/preload.cjs");
  const packageJson = JSON.parse(read("desktop/package.json"));
  assert.equal(packageJson.dependencies["pdf-lib"], "1.17.1");
  assert.ok(printer.includes("PDFDocument.load"));
  assert.ok(printer.includes("getPages()[0]"));
  assert.ok(printer.includes("pointsToMicrons"));
  assert.ok(printer.includes("25400/72") || printer.includes("25400 / 72"));
  assert.ok(printer.includes("LETTER:"));
  assert.ok(printer.includes("custom-microns"));
  assert.ok(printer.includes("function printQueuedPdf"));
  assert.ok(printer.includes("show: false"));
  assert.ok(printer.includes("pathToFileURL(localPdf)"));
  assert.ok(printer.includes("loadPdfWithTimeout"));
  assert.ok(printer.includes("PDF_LOAD_TIMEOUT"));
  assert.ok(printer.includes("pageSize: paper"));
  assert.ok(printer.includes("silent: true"));
  assert.ok(printer.includes('copies: settings.purpose === "label" ? 1 : settings.copies'));
  assert.ok(printer.includes("fs.rmSync(temporaryDirectory"));
  assert.ok(preload.includes('rrr:print:pdf-file'));
});
test("RAW ESC/POS jobs use the Windows spooler and confirm full writes", () => {
  const printer = read("desktop/printer.cjs");
  const raw = read("desktop/raw-print.ps1");
  assert.match(printer, /powershell\.exe/);
  assert.match(printer, /RAW_SPOOLER_FAILED/);
  assert.match(raw, /winspool\.drv/);
  assert.match(raw, /OpenPrinter/);
  assert.match(raw, /StartDocPrinter/);
  assert.match(raw, /pDatatype = "RAW"/);
  assert.match(raw, /WritePrinter/);
  assert.match(raw, /written -ne \$bytes\.Length/);
  assert.match(raw, /EndDocPrinter/);
  assert.match(raw, /ClosePrinter/);
});

test("desktop log/error events and installed application version are exposed to the UI", () => {
  const main = read("desktop/main.cjs");
  const preload = read("desktop/preload.cjs");
  const screen = read("components/desktop-printer-settings.tsx");
  const settings = read("components/system-settings-screen.tsx");
  assert.match(main, /app\.getVersion\(\)/);
  assert.match(main, /rrr:get-app-version/);
  assert.match(main, /rrr:logs:list/);
  assert.match(main, /rrr:error/);
  assert.match(preload, /onLog:/);
  assert.match(preload, /onError:/);
  assert.match(preload, /removeListener/);
  assert.match(screen, /getAppVersion/);
  assert.match(screen, /onLog/);
  assert.match(screen, /onError/);
  assert.match(screen, /pdfPaperSize/);
  assert.match(screen, /customWidth/);
  assert.match(screen, /customHeight/);
  assert.match(screen, /loadTimeoutMs/);
  assert.match(settings, /DesktopPrinterSettings/);
});

test("backup screen exposes the running version and a manual update action while Windows auto-check remains enabled", () => {
  const screen = read("components/local-backup-screen.tsx");
  const main = read("desktop/main.cjs");
  const preload = read("desktop/preload.cjs");
  const updater = read("desktop/updater.cjs");
  const portableHelper = updater.slice(updater.indexOf("function schedulePortableReplacement"), updater.indexOf("function scheduleInstalledSetupUpdate"));
  assert.match(screen, /currentVersion/);
  assert.match(screen, /Update/);
  assert.match(screen, /checkForUpdate/);
  assert.match(screen, /window\.location\.reload\(\)/);
  assert.match(main, /rrr:check-for-update/);
  assert.match(preload, /checkForUpdate:/);
  assert.match(preload, /onUpdateProgress:/);
  assert.match(preload, /applyUpdateAndRestart:/);
  assert.match(updater, /function requestFile\(/);
  assert.match(updater, /phase: "downloading"/);
  assert.match(updater, /phase: "up-to-date"/);
  assert.match(updater, /phase: "error"/);
  assert.match(main, /phase: "error"/);
  assert.match(screen, /البرنامج محدث، لا توجد تحديثات جديدة/);
  assert.match(screen, /جارٍ فحص التحديثات\.\.\./);
  assert.doesNotMatch(screen, /setUpdateProgress\(\{ phase: "checking", percent: 0 \}\)/);
  assert.match(portableHelper, /Start-Transcript -LiteralPath \$logPath/);
  assert.match(portableHelper, /startupDeadline/);
  assert.match(portableHelper, /Move-Item -LiteralPath \$replacement -Destination \$target -Force/);
  assert.match(portableHelper, /Portable update replacement failed/);
  assert.match(portableHelper, /finally/);
  assert.doesNotMatch(portableHelper, /Wait-Process -Id \$rrrParentProcessId/);
  assert.match(screen, /message\?: string/);
  assert.match(updater, /async function applyPendingWindowsUpdate/);
  assert.ok(portableHelper.includes('return { replacement, scriptPath, logPath: scriptPath + ".log", child }'));
  assert.match(main, /setInterval\(checkWindowsUpdates, 60 \* 60 \* 1000\)/);
});

test("Windows release workflow builds and smoke-tests the standalone portable app bundle", () => {
  const desktop = JSON.parse(read("desktop/package.json"));
  const workflow = read(".github/workflows/desktop-release.yml");
  const desktopBuild = read("desktop/build-app.mjs");
  assert.ok(desktopBuild.includes('"layout-fixes.css"'));
  assert.ok(desktop.build.extraResources.some((item) => item.from === "app-bundle"));
  assert.ok(desktop.build.extraResources.some((item) => item.from === "raw-print.ps1"));
  assert.match(workflow, /Build standalone Windows portable executable/);
  assert.match(workflow, /RRR-Windows-Portable/);
  assert.match(workflow, /RRR_PORTABLE_SMOKE_TEST/);
  assert.match(workflow, /Portable and installed Windows packages verified/);
});

test("portable Windows EXE supports both Windows architectures and stores its local profile beside the EXE", () => {
  const desktop = JSON.parse(read("desktop/package.json"));
  const portableConfig = read("desktop/electron-builder.portable.yml");
  const main = read("desktop/main.cjs");
  const workflow = read(".github/workflows/desktop-release.yml");
  assert.match(desktop.scripts.portable, /electron-builder --config electron-builder\.portable\.yml/);
  assert.match(portableConfig, /target: portable/);
  assert.match(portableConfig, /ia32/);
  assert.match(portableConfig, /RRR-Windows-Portable/);
  assert.match(portableConfig, /scale-service\.cjs/);
  assert.match(portableConfig, /from: scale-serial\.ps1/);
  assert.match(main, /require\("\.\/scale-service\.cjs"\)/);
  assert.match(main, /PORTABLE_EXECUTABLE_DIR/);
  assert.match(main, /app\.setPath\("userData", portableUserData\)/);
  assert.match(main, /app\.setPath\("sessionData", portableSessionData\)/);
  assert.match(main, /portableDataPath: app\.getPath\("userData"\)/);
  assert.match(workflow, /Build standalone Windows portable executable/);
  assert.match(workflow, /RRR-Windows-Portable/);
  assert.match(workflow, /PORTABLE_EXECUTABLE_DIR/);
  assert.match(workflow, /Portable and installed Windows packages verified/);
  assert.match(workflow, /Launch portable Windows executable and smoke-test its real startup/);
  assert.match(workflow, /RRR_PORTABLE_SMOKE_RESULT/);
  assert.match(workflow, /smoke\.ok/);
});

test("web download button always targets the latest published portable Windows release", () => {
  const page = read("app/page.tsx");
  assert.match(page, /releases\/latest\/download\/RRR-Windows-Portable\.exe/);
});

test("the refreshed system mark and installed app icon share the same identity", () => {
  const logo = read("components/system-logo.tsx");
  const icon = read("public/icon.svg");
  const layout = read("app/layout.tsx");
  const css = read("app/globals.css");
  assert.match(logo, /aria-label="شعار السيستم"/);
  assert.match(logo, /#E9C66D/);
  assert.match(icon, /#10243a|#091827/);
  assert.match(icon, /#F5D98E|#E9C66D/);
  assert.match(layout, /icons: \{ icon: "\/icon\.svg"/);
  assert.match(css, /RRR 1\.0\.5 — refined business workspace/);
  assert.match(css, /#071d26/);
});


test("Windows icon generator creates a valid multi-size 32-bit BGRA ICO for NSIS", async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { generateWindowsIcon } = await import("../desktop/icon-generator.mjs");
  const directory = mkdtempSync(path.join(tmpdir(), "rrr-icon-test-"));
  try {
    const iconPath = path.join(directory, "icon.ico");
    generateWindowsIcon(iconPath);
    const icon = readFileSync(iconPath);
    assert.equal(icon.readUInt16LE(0), 0);
    assert.equal(icon.readUInt16LE(2), 1);
    assert.equal(icon.readUInt16LE(4), 4);
    let expectedOffset = 6 + 4 * 16;
    for (const size of [16, 32, 48, 256]) {
      const entryIndex = [16, 32, 48, 256].indexOf(size);
      const entryOffset = 6 + entryIndex * 16;
      assert.equal(icon.readUInt8(entryOffset), size === 256 ? 0 : size);
      assert.equal(icon.readUInt8(entryOffset + 1), size === 256 ? 0 : size);
      assert.equal(icon.readUInt16LE(entryOffset + 4), 1);
      assert.equal(icon.readUInt16LE(entryOffset + 6), 32);
      const imageLength = icon.readUInt32LE(entryOffset + 8);
      const imageOffset = icon.readUInt32LE(entryOffset + 12);
      assert.equal(imageOffset, expectedOffset);
      assert.equal(icon.readUInt32LE(imageOffset), 40);
      assert.equal(icon.readInt32LE(imageOffset + 4), size);
      assert.equal(icon.readInt32LE(imageOffset + 8), size * 2);
      assert.equal(icon.readUInt16LE(imageOffset + 12), 1);
      assert.equal(icon.readUInt16LE(imageOffset + 14), 32);
      const xorLength = size * size * 4;
      const andLength = Math.ceil(size / 32) * 4 * size;
      assert.equal(icon.readUInt32LE(imageOffset + 20), xorLength + andLength);
      assert.equal(imageLength, 40 + xorLength + andLength);
      const firstPixel = imageOffset + 40;
      assert.equal(icon[firstPixel + 3], 255);
      assert.equal(icon.subarray(firstPixel + xorLength, firstPixel + xorLength + andLength).every(value => value === 0), true);
      expectedOffset += imageLength;
    }
    assert.equal(expectedOffset, icon.length);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});


test("Windows desktop API calls use the hosted web origin while browsers stay same-origin", async () => {
  const { apiUrl } = await import("../lib/license-server.ts");
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { protocol: "rrr:" } }
    });
    assert.equal(apiUrl("/api/sync"), "https://rrr-opal-eight.vercel.app/api/sync");
    assert.equal(apiUrl("/api/sync/transfer"), "https://rrr-opal-eight.vercel.app/api/sync/transfer");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { protocol: "https:" } }
    });
    assert.equal(apiUrl("/api/sync"), "/api/sync");
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
  }
});

test("desktop sync CORS allows only the local RRR origin and required authenticated headers", async () => {
  const { withDesktopCors } = await import("../lib/desktop-cors.ts");
  const handler = withDesktopCors(async () => new Response("ok"));
  const request = new Request("https://rrr-opal-eight.vercel.app/api/sync", {
    method: "OPTIONS",
    headers: {
      Origin: "rrr://app",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type,x-rrr-client-id,x-rrr-sync-purpose"
    }
  });
  const response = await handler(request);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "rrr://app");
  const allowed = String(response.headers.get("Access-Control-Allow-Headers") || "").toLowerCase();
  for (const header of ["authorization","content-type","x-rrr-client-id","x-rrr-device-id","x-rrr-sync-purpose"]) {
    assert.ok(allowed.includes(header), "Missing CORS header: " + header);
  }

  const browser = await handler(new Request("https://rrr-opal-eight.vercel.app/api/sync", {
    headers: { Origin: "https://rrr-opal-eight.vercel.app" }
  }));
  assert.equal(browser.headers.get("Access-Control-Allow-Origin"), null);
});

test("Windows synchronization routes expose desktop CORS preflight and wrap success and error responses", () => {
  for (const file of [
    "app/api/sync/route.ts",
    "app/api/sync/transfer/route.ts",
    "app/api/sync/mode/route.ts",
    "app/api/staff-users/sync/route.ts",
    "app/api/auth/login/route.ts"
  ]) {
    const source = read(file);
    assert.match(source, /withDesktopCors/);
    assert.match(source, /desktopCorsOptions/);
    assert.match(source, /export function OPTIONS/);
  }
});

test("Windows sync transport no longer sends API requests to the local rrr://app file protocol", () => {
  const page = read("app/page.tsx");
  assert.match(page, /fetch\(apiUrl\("\/api\/sync/);
  assert.match(page, /fetch\(apiUrl\("\/api\/sync\/transfer/);
  assert.match(page, /fetch\(apiUrl\("\/api\/sync\/mode/);
  assert.match(page, /fetch\(apiUrl\("\/api\/staff-users\/sync/);
  assert.doesNotMatch(page, /fetch\(["'`]\/api\//);
});


test("portable updates download silently, apply on exit, and use Windows 7-compatible process inspection", () => {
  const updater = read("desktop/updater.cjs");
  const main = read("desktop/main.cjs");
  const backup = read("components/local-backup-screen.tsx");
  assert.match(updater, /pendingWindowsUpdate = \{ staged, executable, isPortable, releaseTag: release\.tag_name \}/);
  assert.match(updater, /async function applyPendingWindowsUpdate/);
  const portableHelper = updater.slice(updater.indexOf("function schedulePortableReplacement"), updater.indexOf("function scheduleInstalledSetupUpdate"));
  assert.match(portableHelper, /Get-WmiObject Win32_Process/);
  assert.doesNotMatch(portableHelper, /Get-CimInstance/);
  assert.doesNotMatch(updater, /showMessageBox/);
  assert.match(main, /portableUpdater\.hasPendingWindowsUpdate\(\)/);
  assert.match(main, /portableUpdater\.applyPendingWindowsUpdate\(\)/);
  assert.match(main, /portableUpdateCheckPromise/);
  assert.match(backup, /يتم التحديث حاليًا/);
  assert.match(backup, /تم اكتمال التحديث/);
  assert.match(backup, /يرجى إعادة تشغيل البرنامج لتطبيق التحديث/);
  assert.match(backup, /إعادة تشغيل البرنامج الآن/);
});
