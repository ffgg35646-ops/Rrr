const { ipcMain, BrowserWindow, dialog, app } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { spawnSync } = require("child_process");
const { PDFDocument } = require("pdf-lib");

let logger = { log: () => {}, error: () => {} };

function setLogger(nextLogger) {
  logger = {
    log: typeof (nextLogger && nextLogger.log) === "function" ? nextLogger.log : () => {},
    error: typeof (nextLogger && nextLogger.error) === "function" ? nextLogger.error : () => {}
  };
}

function log(message, details) {
  try { logger.log(message, details); } catch {}
}

function reportError(message, error) {
  try { logger.error(message, error); } catch {}
}

function trusted(event) {
  let url;
  try { url = new URL(String(event.senderFrame && event.senderFrame.url || "")); }
  catch { throw Object.assign(new Error("مصدر طلب الطباعة غير موثوق."), { code: "UNTRUSTED_SENDER" }); }
  if (url.protocol !== "rrr:" || url.hostname !== "app") {
    throw Object.assign(new Error("مصدر طلب الطباعة غير موثوق."), { code: "UNTRUSTED_SENDER" });
  }
}

async function printerFor(event, requested) {
  const printers = await event.sender.getPrintersAsync();
  if (!Array.isArray(printers) || !printers.length) {
    throw Object.assign(new Error("لم يتم العثور على طابعات مثبتة في Windows."), { code: "NO_PRINTERS" });
  }
  if (!requested) return printers.find((printer) => printer.isDefault) || printers[0];
  const found = printers.find((printer) => printer.name === requested);
  if (!found) {
    throw Object.assign(new Error("الطابعة المحددة غير موجودة أو لم تعد مثبتة."), { code: "PRINTER_NOT_FOUND" });
  }
  return found;
}

function failure(error, fallback) {
  return {
    ok: false,
    code: String(error && error.code || "PRINT_FAILED"),
    error: String(error && error.message || fallback || "تعذرت الطباعة.")
  };
}

function printWithTimeout(contents, options, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish({
      ok: false,
      code: "PRINT_TIMEOUT",
      error: "انتهت مهلة انتظار الطابعة قبل تأكيد انتهاء مهمة الطباعة."
    }), timeoutMs);
    try {
      contents.print(options, (success, reason) => {
        finish(success
          ? { ok: true }
          : { ok: false, code: "PRINTER_REJECTED", error: String(reason || "رفض تعريف الطابعة مهمة الطباعة.") });
      });
    } catch (error) {
      finish(failure(error, "تعذرت الطباعة."));
    }
  });
}

function loadPdfWithTimeout(window, url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(Object.assign(new Error("انتهت مهلة تحميل ملف PDF قبل بدء الطباعة."), { code: "PDF_LOAD_TIMEOUT" }));
    }, timeoutMs);
    window.loadURL(url).then(() => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    }).catch((error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(Object.assign(new Error("تعذر تحميل ملف PDF داخل نافذة الطباعة المخفية: " + String(error && error.message || error)), {
        code: "PDF_LOAD_FAILED",
        cause: error
      }));
    });
  });
}

function decodePdf(value) {
  const encoded = String(value || "");
  if (!encoded || encoded.length > 28 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
    throw Object.assign(new Error("ملف PDF غير صالح أو أكبر من الحد المسموح (20 ميجابايت)."), { code: "PDF_INVALID_BASE64" });
  }
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > 20 * 1024 * 1024 ||
      bytes.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "") ||
      bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw Object.assign(new Error("البيانات المرسلة ليست ملف PDF صالحًا أو تجاوزت 20 ميجابايت."), { code: "PDF_INVALID" });
  }
  return bytes;
}

function pointsToMicrons(points) {
  const value = Math.round(Number(points) * 25400 / 72);
  if (!Number.isFinite(value) || value < 1000 || value > 2000000) {
    throw Object.assign(new Error("أبعاد صفحة PDF خارج النطاق المدعوم للطباعة."), { code: "PDF_PAGE_SIZE_INVALID" });
  }
  return value;
}

async function readPdfPageSize(bytes) {
  let document;
  try {
    document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (error) {
    throw Object.assign(new Error("تعذر قراءة ملف PDF. تأكد أن الملف غير تالف وغير محمي بكلمة مرور."), {
      code: "PDF_PARSE_FAILED",
      cause: error
    });
  }
  const firstPage = document.getPages()[0];
  if (!firstPage) throw Object.assign(new Error("ملف PDF لا يحتوي على صفحات."), { code: "PDF_EMPTY" });
  const size = firstPage.getSize();
  return {
    widthPoints: size.width,
    heightPoints: size.height,
    widthMicrons: pointsToMicrons(size.width),
    heightMicrons: pointsToMicrons(size.height)
  };
}

function resolvePaperSize(requested, detected) {
  if (!requested || String(requested).toLowerCase() === "auto") {
    return { width: detected.widthMicrons, height: detected.heightMicrons, source: "pdf" };
  }
  const name = String(requested).trim().toUpperCase();
  const presets = {
    LETTER: [215900, 279400],
    A3: [297000, 420000],
    A4: [210000, 297000],
    A5: [148000, 210000],
    "80MM": [80000, detected.heightMicrons],
    "58MM": [58000, detected.heightMicrons]
  };
  if (presets[name]) return { width: presets[name][0], height: presets[name][1], source: name };
  if (typeof requested === "object" && requested) {
    const width = Number(requested.width);
    const height = Number(requested.height);
    if (Number.isInteger(width) && Number.isInteger(height) &&
        width >= 1000 && height >= 1000 && width <= 2000000 && height <= 2000000) {
      return { width, height, source: "custom-microns" };
    }
  }
  throw Object.assign(new Error("مقاس الورق المحدد غير معروف. استخدم auto أو A4 أو LETTER أو مقاسًا مخصصًا بالميكرون."), {
    code: "PAPER_SIZE_INVALID"
  });
}

ipcMain.handle("rrr:printers:list", async (event) => {
  try {
    trusted(event);
    const printers = await event.sender.getPrintersAsync();
    const result = (printers || []).map((printer) => ({
      name: String(printer.name || ""),
      displayName: String(printer.displayName || printer.name || ""),
      description: String(printer.description || ""),
      isDefault: Boolean(printer.isDefault),
      status: Number(printer.status || 0)
    }));
    log("تم تحديث قائمة الطابعات.", { count: result.length });
    return result;
  } catch (error) {
    reportError("تعذر اكتشاف طابعات Windows.", error);
    throw error;
  }
});

ipcMain.handle("rrr:print:page", async (event, options = {}) => {
  try {
    trusted(event);
    const printer = await printerFor(event, String(options.printerName || ""));
    log("بدأت طباعة الصفحة الحالية.", { printerName: printer.name, silent: options.silent !== false });
    const result = await printWithTimeout(event.sender, {
      silent: options.silent !== false,
      printBackground: true,
      deviceName: printer.name,
      margins: { marginType: "none" }
    });
    if (result.ok) {
      log("تم إرسال الصفحة الحالية للطابعة.", { printerName: printer.name });
      return { ...result, printerName: printer.name };
    }
    reportError("فشلت طباعة الصفحة الحالية.", result);
    return { ...result, printerName: printer.name };
  } catch (error) {
    reportError("تعذر بدء طباعة الصفحة الحالية.", error);
    return failure(error, "تعذرت الطباعة.");
  }
});

ipcMain.handle("rrr:print:pdf-file", async (event, payload = {}) => {
  let temporaryDirectory = "";
  let printWindow = null;
  let printerName = "";
  try {
    trusted(event);
    const printer = await printerFor(event, String(payload.printerName || ""));
    printerName = printer.name;
    const bytes = decodePdf(payload.dataBase64);
    const detected = await readPdfPageSize(bytes);
    const paper = resolvePaperSize(payload.paperSize, detected);
    temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-pdf-print-"));
    const pdfPath = path.join(temporaryDirectory, "document.pdf");
    fs.writeFileSync(pdfPath, bytes, { flag: "wx" });

    log("بدأت الطباعة المباشرة لملف PDF.", {
      printerName,
      bytes: bytes.length,
      widthPoints: detected.widthPoints,
      heightPoints: detected.heightPoints,
      widthMicrons: paper.width,
      heightMicrons: paper.height,
      paperSource: paper.source
    });

    printWindow = new BrowserWindow({
      width: 900,
      height: 700,
      show: false,
      skipTaskbar: true,
      autoHideMenuBar: true,
      backgroundColor: "#ffffff",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        plugins: true,
        backgroundThrottling: false
      }
    });

    const loadTimeoutMs = Math.min(60000, Math.max(1000, Number(payload.loadTimeoutMs) || 20000));
    await loadPdfWithTimeout(printWindow, pathToFileURL(pdfPath).toString(), loadTimeoutMs);
    await new Promise((resolve) => setTimeout(resolve, 350));

    const result = await printWithTimeout(printWindow.webContents, {
      silent: true,
      printBackground: true,
      deviceName: printer.name,
      margins: { marginType: "none" },
      pageSize: { width: paper.width, height: paper.height }
    });

    if (!result.ok) {
      reportError("فشلت الطباعة المباشرة لملف PDF.", { ...result, printerName });
      return { ...result, printerName };
    }

    log("تم إرسال ملف PDF إلى الطابعة.", {
      printerName,
      pageWidthMicrons: paper.width,
      pageHeightMicrons: paper.height
    });
    return {
      ok: true,
      printerName,
      pageWidthMicrons: paper.width,
      pageHeightMicrons: paper.height,
      paperSource: paper.source
    };
  } catch (error) {
    reportError("تعذرت الطباعة المباشرة لملف PDF.", error);
    return failure(error, "تعذرت طباعة ملف PDF.");
  } finally {
    try {
      if (printWindow && !printWindow.isDestroyed()) printWindow.destroy();
    } catch {}
    try {
      if (temporaryDirectory) fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    } catch (error) {
      reportError("تعذر حذف الملفات المؤقتة للطباعة.", error);
    }
  }
});

ipcMain.handle("rrr:print:pdf", async (event) => {
  try {
    trusted(event);
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "حفظ المستند بصيغة PDF",
      defaultPath: path.join(app.getPath("documents"), "RRR-document.pdf"),
      filters: [{ name: "PDF", extensions: ["pdf"] }]
    });
    if (choice.canceled || !choice.filePath) return { ok: false, canceled: true };
    const data = await event.sender.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    fs.writeFileSync(choice.filePath, data);
    log("تم حفظ المستند الحالي بصيغة PDF.", { filePath: choice.filePath, bytes: data.length });
    return { ok: true, filePath: choice.filePath };
  } catch (error) {
    reportError("تعذر حفظ المستند الحالي بصيغة PDF.", error);
    return failure(error, "تعذر حفظ ملف PDF.");
  }
});

ipcMain.handle("rrr:print:raw", async (event, payload = {}) => {
  let temporaryDirectory = "";
  try {
    trusted(event);
    if (process.platform !== "win32") {
      throw Object.assign(new Error("الطباعة RAW متاحة في نسخة Windows فقط."), { code: "RAW_WINDOWS_ONLY" });
    }
    const printer = await printerFor(event, String(payload.printerName || ""));
    const encoded = String(payload.dataBase64 || "");
    if (!encoded || encoded.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
      throw Object.assign(new Error("بيانات الطباعة RAW غير صالحة أو أكبر من الحد المسموح."), { code: "RAW_INVALID_BASE64" });
    }
    const bytes = Buffer.from(encoded, "base64");
    if (!bytes.length || bytes.length > 2 * 1024 * 1024 ||
        bytes.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
      throw Object.assign(new Error("حجم بيانات الطباعة RAW غير مسموح أو البيانات تالفة."), { code: "RAW_SIZE_INVALID" });
    }

    temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-raw-print-"));
    const dataFile = path.join(temporaryDirectory, "payload.bin");
    const packagedScript = path.join(process.resourcesPath || path.dirname(process.execPath), "raw-print.ps1");
    const script = fs.existsSync(packagedScript) ? packagedScript : path.join(__dirname, "raw-print.ps1");
    fs.writeFileSync(dataFile, bytes);

    log("بدأت مهمة طباعة RAW.", { printerName: printer.name, bytes: bytes.length });
    const result = spawnSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", script, "-PrinterName", printer.name, "-FilePath", dataFile
    ], { encoding: "utf8", timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 });

    if (result.error) throw result.error;
    if (result.status !== 0 || !String(result.stdout || "").includes("RAW_PRINT_OK")) {
      throw Object.assign(new Error(String(result.stderr || result.stdout || "فشلت مهمة الطباعة RAW.").trim()), {
        code: result.status === null ? "RAW_TIMEOUT_OR_TERMINATED" : "RAW_SPOOLER_FAILED",
        exitCode: result.status
      });
    }
    log("اكتملت مهمة طباعة RAW وأكد Windows إرسال جميع البيانات.", { printerName: printer.name, bytes: bytes.length });
    return { ok: true, printerName: printer.name, bytesWritten: bytes.length };
  } catch (error) {
    reportError("فشلت مهمة طباعة RAW.", error);
    return failure(error, "فشل إرسال بيانات الطباعة RAW.");
  } finally {
    try {
      if (temporaryDirectory) fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    } catch (error) {
      reportError("تعذر حذف ملفات RAW المؤقتة.", error);
    }
  }
});


// Send the standard ESC/POS drawer-kick pulse to a drawer connected to the selected printer.
ipcMain.handle("rrr:drawer:kick", async (event, payload = {}) => {
  let temporaryDirectory = "";
  try {
    trusted(event);
    if (process.platform !== "win32") {
      throw Object.assign(new Error("فتح درج النقدية عبر ESC/POS متاح في نسخة Windows فقط."), { code: "DRAWER_WINDOWS_ONLY" });
    }
    const printer = await printerFor(event, String(payload.printerName || ""));
    const pin = Number(payload.pin ?? 0);
    const onTime = Number(payload.onTime ?? 25);
    const offTime = Number(payload.offTime ?? 250);
    if (![0, 1].includes(pin) || !Number.isInteger(onTime) || !Number.isInteger(offTime) ||
        onTime < 1 || onTime > 255 || offTime < 1 || offTime > 255) {
      throw Object.assign(new Error("إعدادات نبضة درج النقدية غير صالحة."), { code: "DRAWER_PULSE_INVALID" });
    }
    const bytes = Buffer.from([0x1b, 0x70, pin, onTime, offTime]);
    temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-drawer-"));
    const dataFile = path.join(temporaryDirectory, "drawer-pulse.bin");
    const packagedScript = path.join(process.resourcesPath || path.dirname(process.execPath), "raw-print.ps1");
    const script = fs.existsSync(packagedScript) ? packagedScript : path.join(__dirname, "raw-print.ps1");
    fs.writeFileSync(dataFile, bytes, { flag: "wx" });
    const result = spawnSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", script, "-PrinterName", printer.name, "-FilePath", dataFile
    ], { encoding: "utf8", timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0 || !String(result.stdout || "").includes("RAW_PRINT_OK")) {
      throw Object.assign(new Error(String(result.stderr || result.stdout || "فشل إرسال أمر فتح درج النقدية.").trim()), {
        code: result.status === null ? "DRAWER_TIMEOUT_OR_TERMINATED" : "DRAWER_SPOOLER_FAILED",
        exitCode: result.status
      });
    }
    log("تم إرسال نبضة فتح درج النقدية.", { printerName: printer.name, pin, onTime, offTime });
    return { ok: true, printerName: printer.name, pin };
  } catch (error) {
    reportError("تعذر فتح درج النقدية.", error);
    return failure(error, "تعذر فتح درج النقدية.");
  } finally {
    try { if (temporaryDirectory) fs.rmSync(temporaryDirectory, { recursive: true, force: true }); }
    catch (error) { reportError("تعذر حذف ملفات أمر درج النقدية المؤقتة.", error); }
  }
});

module.exports = { setLogger };
