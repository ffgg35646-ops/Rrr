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

test("PDF files are parsed locally and printed silently with detected or custom paper sizes", () => {
  const printer = read("desktop/printer.cjs");
  const preload = read("desktop/preload.cjs");
  const packageJson = JSON.parse(read("desktop/package.json"));
  assert.equal(packageJson.dependencies["pdf-lib"], "1.17.1");
  assert.match(printer, /PDFDocument\.load/);
  assert.match(printer, /getPages\(\)\[0\]/);
  assert.match(printer, /pointsToMicrons/);
  assert.match(printer, /25400\s*\/\s*72/);
  assert.match(printer, /LETTER:\s*\[215900,\s*279400\]/);
  assert.match(printer, /custom-microns/);
  assert.match(printer, /new BrowserWindow\([\s\S]*?show:\s*false/);
  assert.match(printer, /pathToFileURL\(pdfPath\)/);
  assert.match(printer, /loadPdfWithTimeout/);
  assert.match(printer, /PDF_LOAD_TIMEOUT/);
  assert.match(printer, /payload\.loadTimeoutMs/);
  assert.match(printer, /pageSize:\s*\{\s*width:\s*paper\.width,\s*height:\s*paper\.height\s*\}/);
  assert.match(printer, /silent:\s*true/);
  assert.match(printer, /fs\.rmSync\(temporaryDirectory,\s*\{\s*recursive:\s*true,\s*force:\s*true\s*\}\)/);
  assert.match(preload, /printPdf:\s*\(payload\)\s*=>\s*ipcRenderer\.invoke\(["']rrr:print:pdf-file["']/);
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

test("offline Windows installer packages the local app bundle and native printing resources", () => {
  const desktop = JSON.parse(read("desktop/package.json"));
  const workflow = read(".github/workflows/desktop-release.yml");
  assert.ok(desktop.build.extraResources.some((item) => item.from === "app-bundle"));
  assert.ok(desktop.build.extraResources.some((item) => item.from === "raw-print.ps1"));
  assert.match(workflow, /ia32/);
  assert.match(workflow, /x64/);
  assert.match(workflow, /RRR_PORTABLE_SMOKE_TEST/);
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
  assert.match(main, /PORTABLE_EXECUTABLE_DIR/);
  assert.match(main, /app\.setPath\("userData", portableUserData\)/);
  assert.match(main, /app\.setPath\("sessionData", portableSessionData\)/);
  assert.match(main, /portableDataPath: app\.getPath\("userData"\)/);
  assert.match(workflow, /Build standalone Windows portable executable/);
  assert.match(workflow, /RRR-Windows-Portable/);
  assert.match(workflow, /portableDataPath -notlike "\*RRR-Data\*"/);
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
  assert.match(css, /#10243a/);
});
