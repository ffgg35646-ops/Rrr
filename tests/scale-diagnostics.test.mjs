import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const serialScript = read("../desktop/scale-serial.ps1");
const serialService = read("../desktop/scale-service.cjs");
const desktopMain = read("../desktop/main.cjs");
const diagnosticsScreen = read("../components/scale-diagnostics-screen.tsx");
const cashierWorkspace = read("../components/erp-workspace.tsx");

test("serial diagnostics capture raw bytes even when they do not match the known weight format", () => {
  assert.match(serialScript, /type = "port-open"/);
  assert.match(serialScript, /type = "raw-data"/);
  assert.match(serialScript, /rawHex = \$rawHex/);
  assert.match(serialScript, /GetEncoding\(28591\)/);
  assert.match(serialScript, /type = "port-closed"/);
  assert.match(serialScript, /type = "port-error"/);
  assert.match(serialScript, /type = "data"/);
  assert.match(serialScript, /\$line\.Length -lt 160/);
  assert.match(serialScript, /\$foundScalePort = \$true/);
  assert.match(serialService, /"raw-data"/);
  assert.match(serialService, /"port-open"/);
});

test("diagnostics retain live events and keep cashier scale events separate from raw telemetry", () => {
  assert.match(desktopMain, /scaleDiagnosticsEvents\.push\(scaleEntry\)/);
  assert.match(desktopMain, /scaleDiagnosticsEvents\.length > 100/);
  assert.match(desktopMain, /latestScaleRawData = scaleEntry/);
  assert.match(desktopMain, /latestRecognizedScaleData = scaleEntry/);
  assert.match(desktopMain, /recentEvents: recentEvents\.map/);
  assert.match(cashierWorkspace, /event\.type !== "data"/);
  assert.doesNotMatch(cashierWorkspace, /type === "raw-data"/);
});

test("owner diagnostics distinguish port-open, unknown raw data, and recognized weight", () => {
  assert.match(diagnosticsScreen, /المنفذ يستقبل بيانات، لكن صيغة الوزن غير معروفة/);
  assert.match(diagnosticsScreen, /تم فتح منفذ COM، ولم يثبت وصول بيانات الميزان بعد/);
  assert.match(diagnosticsScreen, /الميزان متصل ويرسل قراءة وزن مفهومة/);
  assert.match(diagnosticsScreen, /rawHex/);
  assert.match(diagnosticsScreen, /Hardware IDs \/ VID \/ PID/);
});

test("diagnostics report Windows USB serial identifiers and do not claim cable type is auto-detected", () => {
  assert.match(desktopMain, /hardwareIds=@\(\$_.HardwareID\)/);
  assert.match(desktopMain, /compatibleIds=@\(\$_.CompatibleID\)/);
  assert.match(desktopMain, /Win32_SerialPort/);
  assert.match(desktopMain, /نوع الكابل والتوصيل الفعلي لا يمكن اكتشافهما كهربائيًا من Windows/);
});
