const { ipcMain, BrowserWindow, dialog, app } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

function trusted(event) {
  let url;
  try { url = new URL(String(event.senderFrame && event.senderFrame.url || "")); }
  catch { throw new Error("مصدر طلب الطباعة غير موثوق."); }
  if (url.protocol !== "rrr:" || url.hostname !== "app") throw new Error("مصدر طلب الطباعة غير موثوق.");
}

async function printerFor(event, requested) {
  const printers = await event.sender.getPrintersAsync();
  if (!Array.isArray(printers) || !printers.length) throw new Error("لم يتم العثور على طابعات مثبتة في Windows.");
  if (!requested) return printers.find((p) => p.isDefault) || printers[0];
  const found = printers.find((p) => p.name === requested);
  if (!found) throw new Error("الطابعة المحددة غير موجودة أو لم تعد مثبتة.");
  return found;
}

ipcMain.handle("rrr:printers:list", async (event) => {
  trusted(event);
  const printers = await event.sender.getPrintersAsync();
  return (printers || []).map((p) => ({
    name: String(p.name || ""),
    displayName: String(p.displayName || p.name || ""),
    description: String(p.description || ""),
    isDefault: Boolean(p.isDefault),
    status: Number(p.status || 0)
  }));
});

ipcMain.handle("rrr:print:page", async (event, options = {}) => {
  trusted(event);
  const printer = await printerFor(event, String(options.printerName || ""));
  return await new Promise((resolve) => {
    event.sender.print({
      silent: options.silent !== false,
      printBackground: true,
      deviceName: printer.name,
      margins: { marginType: "none" }
    }, (success, reason) => resolve(success
      ? { ok: true, printerName: printer.name }
      : { ok: false, error: String(reason || "تعذرت الطباعة.") }));
  });
});

ipcMain.handle("rrr:print:pdf", async (event) => {
  trusted(event);
  const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
    title: "حفظ المستند بصيغة PDF",
    defaultPath: path.join(app.getPath("documents"), "RRR-document.pdf"),
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  });
  if (choice.canceled || !choice.filePath) return { ok: false, canceled: true };
  try {
    const data = await event.sender.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    fs.writeFileSync(choice.filePath, data);
    return { ok: true, filePath: choice.filePath };
  } catch (error) {
    return { ok: false, error: String(error && error.message || error) };
  }
});

ipcMain.handle("rrr:print:raw", async (event, payload = {}) => {
  trusted(event);
  if (process.platform !== "win32") return { ok: false, error: "الطباعة RAW متاحة في نسخة Windows فقط." };
  const printer = await printerFor(event, String(payload.printerName || ""));
  const encoded = String(payload.dataBase64 || "");
  if (!encoded || encoded.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    return { ok: false, error: "بيانات الطباعة RAW غير صالحة أو أكبر من الحد المسموح." };
  }
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) return { ok: false, error: "حجم بيانات الطباعة RAW غير مسموح." };
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-raw-print-"));
  const dataFile = path.join(temp, "payload.bin");
  const packagedScript = path.join(process.resourcesPath || path.dirname(process.execPath), "raw-print.ps1");
  const script = fs.existsSync(packagedScript) ? packagedScript : path.join(__dirname, "raw-print.ps1");
  try {
    fs.writeFileSync(dataFile, bytes);
    const result = spawnSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", script, "-PrinterName", printer.name, "-FilePath", dataFile
    ], { encoding: "utf8", timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(String(result.stderr || result.stdout || "فشلت مهمة الطباعة RAW.").trim());
    return { ok: true, printerName: printer.name };
  } catch (error) {
    return { ok: false, error: String(error && error.message || error) };
  } finally {
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
});
