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


const crypto = require("crypto");
let queueProcessing = false;
let queueTimer = null;

function queuePaths() {
  const root = path.join(app.getPath("userData"), "print-spool");
  return { root, state: path.join(root, "queue.json") };
}

function readQueueState() {
  const paths = queuePaths();
  try {
    const raw = JSON.parse(fs.readFileSync(paths.state, "utf8"));
    return {
      pending: Array.isArray(raw.pending) ? raw.pending : [],
      recent: Array.isArray(raw.recent) ? raw.recent.slice(-30) : []
    };
  } catch {
    return { pending: [], recent: [] };
  }
}

function writeQueueState(state) {
  const paths = queuePaths();
  fs.mkdirSync(paths.root, { recursive: true });
  const temporary = paths.state + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2), { encoding: "utf8", flag: "w" });
  try { fs.renameSync(temporary, paths.state); }
  catch {
    try { fs.rmSync(paths.state, { force: true }); } catch {}
    fs.renameSync(temporary, paths.state);
  }
}

function queueSafeSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const paper = ["58", "80", "A4"].includes(String(source.paper)) ? String(source.paper) : "80";
  const font = ["Arial", "Tahoma", "Segoe UI"].includes(String(source.fontFamily)) ? String(source.fontFamily) : "Arial";
  const requestedPageSize = source.pageSize;
  const pageSize = typeof requestedPageSize === "string" && /^[A-Za-z0-9_-]{1,16}$/.test(requestedPageSize)
    ? requestedPageSize
    : requestedPageSize && typeof requestedPageSize === "object"
      ? { width: number(requestedPageSize.width, 210000, 1000, 2000000), height: number(requestedPageSize.height, 297000, 1000, 2000000) }
      : null;
  const number = (value, fallback, min, max) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };
  return {
    purpose: ["receipt", "a4", "label", "kitchen"].includes(String(source.purpose)) ? String(source.purpose) : "a4",
    paper,
    copies: Math.round(number(source.copies, 1, 1, 10)),
    marginTop: number(source.marginTop, 2, 0, 30),
    marginBottom: number(source.marginBottom, 2, 0, 30),
    marginLeft: number(source.marginLeft, 2, 0, 30),
    marginRight: number(source.marginRight, 2, 0, 30),
    fontFamily: font,
    fontSize: number(source.fontSize, 12, 8, 24),
    rtl: source.rtl !== false,
    shopName: String(source.shopName || "").slice(0, 120),
    address: String(source.address || "").slice(0, 250),
    phone: String(source.phone || "").slice(0, 80),
    taxNumber: String(source.taxNumber || "").slice(0, 80),
    footer: String(source.footer || "").slice(0, 300),
    returnPolicy: String(source.returnPolicy || "").slice(0, 500),
    qrFooter: source.qrFooter === true,
    isCopy: source.isCopy === true,
    qrFooterContent: String(source.qrFooterContent || "").slice(0, 1500),
    qrDataUrl: typeof source.qrDataUrl === "string" && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(source.qrDataUrl) ? source.qrDataUrl.slice(0, 300000) : "",
    labelSize: ["38x25", "40x25", "50x25", "custom"].includes(String(source.labelSize)) ? String(source.labelSize) : "40x25",
    labelWidth: number(source.labelWidth, 40, 10, 200),
    labelHeight: number(source.labelHeight, 25, 10, 200),
    autoCut: source.autoCut === true
  };
}

function pagePrintCss(settings) {
  const purpose = settings.purpose;
  const isLabel = purpose === "label";
  const paper = isLabel ? "label" : settings.paper === "A4" ? "A4" : settings.paper + "mm auto";
  const width = settings.labelSize === "custom" ? settings.labelWidth :
    settings.labelSize === "38x25" ? 38 : settings.labelSize === "50x25" ? 50 : 40;
  const height = settings.labelSize === "custom" ? settings.labelHeight : 25;
  if (isLabel) {
    return "@page{size:" + width + "mm " + height + "mm;margin:0}" +
      "html,body{width:" + width + "mm!important;min-width:0!important;margin:0!important;padding:0!important}" +
      "body *{visibility:hidden!important}" +
      ".erp-labels,.erp-labels *{visibility:visible!important}" +
      ".erp-labels{display:grid!important;grid-template-columns:1fr!important;gap:0!important;position:absolute!important;left:0!important;top:0!important;width:" + width + "mm!important;margin:0!important;padding:0!important}" +
      ".erp-barcode-label{box-sizing:border-box!important;width:" + width + "mm!important;height:" + height + "mm!important;min-height:" + height + "mm!important;max-height:" + height + "mm!important;margin:0!important;padding:1mm!important;overflow:hidden!important;break-after:page!important}" +
      ".erp-barcode-label:last-child{break-after:auto!important}";
  }
  const pageRule = paper === "A4" ? "A4" : paper;
  return "@page{size:" + pageRule + ";margin:" + settings.marginTop + "mm " + settings.marginRight + "mm " + settings.marginBottom + "mm " + settings.marginLeft + "mm}" +
    "html,body{font-family:" + settings.fontFamily + ",sans-serif!important;font-size:" + settings.fontSize + "pt!important;direction:" + (settings.rtl ? "rtl" : "ltr") + "!important}" +
    "body{margin:0!important;padding:0!important}" +
    ".rrr-print-chrome{display:none}" +
    "@media print{.rrr-print-chrome{display:block!important;position:relative!important;left:auto!important;right:auto!important;top:auto!important;bottom:auto!important;text-align:center;background:#fff;color:#111;font-family:" + settings.fontFamily + ",sans-serif}" +
    ".rrr-print-header{font-weight:700;border-bottom:1px solid #bbb;padding:2mm 0;margin-bottom:3mm}" +
    ".rrr-print-footer{border-top:1px solid #bbb;padding:2mm 0;margin-top:3mm;white-space:pre-line}.rrr-print-qr img{width:22mm;height:22mm;object-fit:contain;display:block;margin:2mm auto}}";
}

async function preparePageForPrinting(contents, settings) {
  const css = pagePrintCss(settings);
  const headerText = [settings.isCopy ? "نسخة" : "", settings.shopName, settings.address, settings.phone, settings.taxNumber ? "الرقم الضريبي: " + settings.taxNumber : ""].filter(Boolean).join("\n");
  const footerText = [settings.returnPolicy, settings.footer].filter(Boolean).join("\n");
  const payload = JSON.stringify({ css, headerText, footerText, purpose: settings.purpose, qrDataUrl: settings.qrDataUrl });
  await contents.executeJavaScript("(" + function (config) {
    document.querySelectorAll("[data-rrr-print-chrome]").forEach((element) => element.remove());
    const prior = document.getElementById("rrr-print-profile-style");
    if (prior) prior.remove();
    const style = document.createElement("style");
    style.id = "rrr-print-profile-style";
    style.textContent = config.css;
    document.head.appendChild(style);
    if (config.purpose !== "label" && config.headerText) {
      const header = document.createElement("div");
      header.className = "rrr-print-chrome rrr-print-header";
      header.dataset.rrrPrintChrome = "true";
      header.textContent = config.headerText;
      document.body.prepend(header);
    }
    if (config.purpose !== "label" && (config.footerText || config.qrDataUrl)) {
      const footer = document.createElement("div");
      footer.className = "rrr-print-chrome rrr-print-footer";
      footer.dataset.rrrPrintChrome = "true";
      footer.textContent = config.footerText || "";
      if (config.qrDataUrl) {
        const qr = document.createElement("div");
        qr.className = "rrr-print-qr";
        const image = document.createElement("img");
        image.alt = "QR";
        image.src = config.qrDataUrl;
        qr.appendChild(image);
        footer.appendChild(qr);
      }
      document.body.appendChild(footer);
    }
    return true;
  }.toString() + ")(" + payload + ")");
}

async function removePrintProfile(contents) {
  try {
    await contents.executeJavaScript("document.getElementById('rrr-print-profile-style')?.remove();document.querySelectorAll('[data-rrr-print-chrome]').forEach(element=>element.remove());");
  } catch {}
}

async function enqueuePrintJob(printerName, bytes, format, settings) {
  let name = String(printerName || "").trim();
  if (!name) {
    const windows = BrowserWindow.getAllWindows().filter((window) => window && !window.isDestroyed() && !window.webContents.isDestroyed());
    if (!windows.length) throw Object.assign(new Error("نافذة البرنامج غير متاحة لاكتشاف الطابعة."), { code: "PRINT_HOST_UNAVAILABLE" });
    const available = await windows[0].webContents.getPrintersAsync();
    const fallback = (available || []).find((printer) => printer.isDefault) || (available || [])[0];
    if (!fallback) throw Object.assign(new Error("لا توجد طابعة مثبتة أو متاحة في Windows."), { code: "NO_PRINTERS" });
    name = String(fallback.name || "").trim();
    log("لم يتم تحديد طابعة محفوظة؛ تم اختيار طابعة Windows تلقائيًا.", { printerName: name, isDefault: Boolean(fallback.isDefault) });
  }
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw Object.assign(new Error("لا توجد بيانات صالحة لإضافتها إلى قائمة الطباعة."), { code: "PRINT_JOB_EMPTY" });
  const safeFormat = format === "raw" ? "raw" : "pdf";
  const maxBytes = safeFormat === "raw" ? 2 * 1024 * 1024 : 20 * 1024 * 1024;
  if (bytes.length > maxBytes) throw Object.assign(new Error("حجم مهمة الطباعة أكبر من الحد المسموح."), { code: "PRINT_JOB_TOO_LARGE" });
  const paths = queuePaths();
  fs.mkdirSync(paths.root, { recursive: true });
  const id = crypto.randomUUID();
  const extension = safeFormat === "raw" ? ".bin" : ".pdf";
  const filePath = path.join(paths.root, id + extension);
  fs.writeFileSync(filePath, bytes, { flag: "wx" });
  const state = readQueueState();
  if (state.pending.length >= 100) {
    try { fs.rmSync(filePath, { force: true }); } catch {}
    throw Object.assign(new Error("قائمة انتظار الطباعة ممتلئة (100 مهمة). احذف المهام المعلقة قبل إضافة مهمة جديدة."), { code: "PRINT_QUEUE_FULL" });
  }
  const totalSpoolBytes = state.pending.reduce((total, entry) => {
    try { return total + fs.statSync(path.join(paths.root, path.basename(entry.fileName))).size; }
    catch { return total; }
  }, 0);
  if (totalSpoolBytes + bytes.length > 200 * 1024 * 1024) {
    try { fs.rmSync(filePath, { force: true }); } catch {}
    throw Object.assign(new Error("مساحة طابور الطباعة تجاوزت 200 ميجابايت. أفرغ بعض المهام أولًا."), { code: "PRINT_QUEUE_STORAGE_FULL" });
  }
  state.pending.push({
    id,
    printerName: name,
    format: safeFormat,
    fileName: path.basename(filePath),
    purpose: queueSafeSettings(settings).purpose,
    settings: queueSafeSettings(settings),
    queuedAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: 0,
    lastError: ""
  });
  writeQueueState(state);
  log("تم حفظ مهمة الطباعة في قائمة الانتظار.", { jobId: id, printerName: name, purpose: queueSafeSettings(settings).purpose });
  void processPrintQueue();
  return { ok: true, queued: true, jobId: id, printerName: name };
}

async function getQueuePrinter(printerName) {
  const windows = BrowserWindow.getAllWindows().filter((window) => window && !window.isDestroyed() && !window.webContents.isDestroyed());
  if (!windows.length) throw Object.assign(new Error("نافذة البرنامج غير متاحة لاكتشاف الطابعة."), { code: "PRINT_HOST_UNAVAILABLE" });
  const printers = await windows[0].webContents.getPrintersAsync();
  const printer = (printers || []).find((item) => item.name === printerName);
  if (!printer) throw Object.assign(new Error("الطابعة المحددة غير متصلة أو غير مثبتة. بقيت المهمة في قائمة الانتظار دون تحويلها لطابعة أخرى."), { code: "PRINTER_OFFLINE" });
  return printer;
}

async function printQueuedPdf(job, printer) {
  const paths = queuePaths();
  const filePath = path.join(paths.root, path.basename(job.fileName));
  if (!fs.existsSync(filePath)) throw Object.assign(new Error("ملف مهمة الطباعة غير موجود."), { code: "PRINT_SPOOL_FILE_MISSING" });
  const bytes = fs.readFileSync(filePath);
  const detected = await readPdfPageSize(bytes);
  const settings = queueSafeSettings(job.settings);
  let paper;
  if (settings.purpose === "label") {
    const labelWidth = settings.labelSize === "custom" ? settings.labelWidth :
      settings.labelSize === "38x25" ? 38 : settings.labelSize === "50x25" ? 50 : 40;
    paper = { width: Math.round(labelWidth * 1000), height: Math.round(settings.labelHeight * 1000) };
  } else if (settings.paper === "A4") paper = { width: 210000, height: 297000 };
  else if (settings.paper === "58") paper = { width: 58000, height: detected.heightMicrons };
  else if (settings.paper === "80") paper = { width: 80000, height: detected.heightMicrons };
  else paper = { width: detected.widthMicrons, height: detected.heightMicrons };
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-queued-print-"));
  const localPdf = path.join(temporaryDirectory, "queued.pdf");
  fs.copyFileSync(filePath, localPdf);
  let printWindow = null;
  try {
    printWindow = new BrowserWindow({
      width: 900, height: 700, show: false, skipTaskbar: true, autoHideMenuBar: true,
      backgroundColor: "#ffffff",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true, backgroundThrottling: false }
    });
    await loadPdfWithTimeout(printWindow, pathToFileURL(localPdf).toString(), 20000);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const result = await printWithTimeout(printWindow.webContents, {
      silent: true,
      printBackground: true,
      deviceName: printer.name,
      copies: settings.purpose === "label" ? 1 : settings.copies,
      margins: { marginType: "none" },
      pageSize: paper
    }, 60000);
    if (!result.ok) throw Object.assign(new Error(result.error || "رفضت الطابعة المهمة."), { code: result.code || "PRINTER_REJECTED" });
    if (settings.autoCut && settings.purpose === "receipt" && settings.paper !== "A4") {
      try { await sendRawBytes(printer.name, Buffer.from([0x1d, 0x56, 0x00])); }
      catch (error) { reportError("تمت طباعة الإيصال لكن الطابعة لم تقبل أمر القص التلقائي.", error); }
    }
  } finally {
    try { if (printWindow && !printWindow.isDestroyed()) printWindow.destroy(); } catch {}
    try { fs.rmSync(temporaryDirectory, { recursive: true, force: true }); } catch {}
  }
}

async function sendRawBytes(printerName, bytes) {
  if (process.platform !== "win32") throw Object.assign(new Error("أوامر RAW متاحة في Windows فقط."), { code: "RAW_WINDOWS_ONLY" });
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-raw-command-"));
  try {
    const dataFile = path.join(temporaryDirectory, "command.bin");
    const packagedScript = path.join(process.resourcesPath || path.dirname(process.execPath), "raw-print.ps1");
    const script = fs.existsSync(packagedScript) ? packagedScript : path.join(__dirname, "raw-print.ps1");
    fs.writeFileSync(dataFile, bytes, { flag: "wx" });
    const result = spawnSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", script, "-PrinterName", printerName, "-FilePath", dataFile
    ], { encoding: "utf8", timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0 || !String(result.stdout || "").includes("RAW_PRINT_OK")) {
      throw Object.assign(new Error(String(result.stderr || result.stdout || "تعذر إرسال أمر RAW للطابعة.").trim()), { code: "RAW_SPOOLER_FAILED" });
    }
  } finally {
    try { fs.rmSync(temporaryDirectory, { recursive: true, force: true }); } catch {}
  }
}

async function printQueuedRaw(job, printer) {
  if (process.platform !== "win32") throw Object.assign(new Error("الطباعة RAW متاحة في نسخة Windows فقط."), { code: "RAW_WINDOWS_ONLY" });
  const paths = queuePaths();
  const filePath = path.join(paths.root, path.basename(job.fileName));
  if (!fs.existsSync(filePath)) throw Object.assign(new Error("ملف بيانات الطباعة غير موجود."), { code: "PRINT_SPOOL_FILE_MISSING" });
  await sendRawBytes(printer.name, fs.readFileSync(filePath));
}

async function processPrintQueue() {
  if (queueProcessing) return;
  queueProcessing = true;
  try {
    let state = readQueueState();
    const job = state.pending.find((entry) => Number(entry.nextAttemptAt || 0) <= Date.now());
    if (!job) return;
    try {
      const printer = await getQueuePrinter(job.printerName);
      if (job.format === "raw") await printQueuedRaw(job, printer);
      else await printQueuedPdf(job, printer);
      state = readQueueState();
      state.pending = state.pending.filter((entry) => entry.id !== job.id);
      state.recent.push({ id: job.id, printerName: job.printerName, purpose: job.purpose, status: "printed", completedAt: new Date().toISOString(), attempts: Number(job.attempts || 0) });
      state.recent = state.recent.slice(-30);
      const paths = queuePaths();
      try { fs.rmSync(path.join(paths.root, path.basename(job.fileName)), { force: true }); } catch {}
      writeQueueState(state);
      log("اكتملت مهمة طباعة من قائمة الانتظار.", { jobId: job.id, printerName: job.printerName });
    } catch (error) {
      state = readQueueState();
      const pending = state.pending.find((entry) => entry.id === job.id);
      if (pending) {
        pending.attempts = Number(pending.attempts || 0) + 1;
        pending.lastError = String(error && error.message || "تعذرت الطباعة.");
        pending.lastAttemptAt = new Date().toISOString();
        pending.nextAttemptAt = Date.now() + Math.min(60000, 3000 * Math.pow(2, Math.min(4, pending.attempts - 1)));
        writeQueueState(state);
      }
      reportError("تعذرت طباعة المهمة؛ ستبقى محفوظة وتُعاد المحاولة تلقائيًا.", { jobId: job.id, printerName: job.printerName, error: pending && pending.lastError });
    }
  } finally {
    queueProcessing = false;
  }
}

function getPrintQueue() {
  const state = readQueueState();
  return {
    pending: state.pending.map((entry) => ({
      id: entry.id, printerName: entry.printerName, purpose: entry.purpose,
      queuedAt: entry.queuedAt, attempts: entry.attempts, lastError: entry.lastError
    })),
    recent: state.recent
  };
}

function startQueueProcessor() {
  if (queueTimer) return;
  queueTimer = setInterval(() => { void processPrintQueue(); }, 5000);
  if (typeof queueTimer.unref === "function") queueTimer.unref();
  void processPrintQueue();
}

function stopQueueProcessor() {
  if (queueTimer) clearInterval(queueTimer);
  queueTimer = null;
}

ipcMain.handle("rrr:print:queue:list", (event) => {
  trusted(event);
  return getPrintQueue();
});
ipcMain.handle("rrr:print:queue:retry", (event, payload = {}) => {
  trusted(event);
  const state = readQueueState();
  const job = state.pending.find((entry) => entry.id === String(payload.jobId || ""));
  if (!job) return { ok: false, error: "مهمة الطباعة غير موجودة في قائمة الانتظار." };
  job.nextAttemptAt = 0;
  job.lastError = "";
  writeQueueState(state);
  void processPrintQueue();
  return { ok: true };
});
ipcMain.handle("rrr:print:queue:remove", (event, payload = {}) => {
  trusted(event);
  const state = readQueueState();
  const job = state.pending.find((entry) => entry.id === String(payload.jobId || ""));
  if (!job) return { ok: false, error: "مهمة الطباعة غير موجودة في قائمة الانتظار." };
  state.pending = state.pending.filter((entry) => entry.id !== job.id);
  try { fs.rmSync(path.join(queuePaths().root, path.basename(job.fileName)), { force: true }); } catch {}
  writeQueueState(state);
  return { ok: true };
});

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
    const settings = queueSafeSettings({ ...(options.settings || {}), purpose: options.purpose || options.settings?.purpose || "a4" });
    const printerName = String(options.printerName || "");
    await preparePageForPrinting(event.sender, settings);
    if (options.silent === false) {
      try {
        const printed = await printWithTimeout(event.sender, {
          silent: false,
          printBackground: true,
          margins: { marginType: "none" }
        }, 120000);
        if (!printed.ok && /cancel/i.test(String(printed.error || ""))) {
          return { ok: true, canceled: true };
        }
        if (!printed.ok) return printed;
        return { ok: true, printerName: "", queued: false };
      } finally {
        await removePrintProfile(event.sender);
      }
    }
    let pdfBytes;
    try {
      pdfBytes = await event.sender.printToPDF({ printBackground: true, preferCSSPageSize: true, marginsType: 1 });
    } finally {
      await removePrintProfile(event.sender);
    }
    const queued = await enqueuePrintJob(printerName, Buffer.from(pdfBytes), "pdf", settings);
    return { ...queued, printerName, message: "تم حفظ المهمة؛ ستُطبع تلقائيًا عند جاهزية الطابعة المحددة." };
  } catch (error) {
    reportError("تعذر إضافة الصفحة الحالية إلى قائمة الطباعة.", error);
    return failure(error, "تعذرت الطباعة.");
  }
});

ipcMain.handle("rrr:print:pdf-file", async (event, payload = {}) => {
  try {
    trusted(event);
    const bytes = decodePdf(payload.dataBase64);
    const detected = await readPdfPageSize(bytes);
    const requestedPaper = payload.paperSize || "auto";
    const paper = resolvePaperSize(requestedPaper, detected);
    const settings = queueSafeSettings({
      ...(payload.settings || {}),
      purpose: payload.purpose || payload.settings?.purpose || "a4",
      paper: requestedPaper === "58MM" ? "58" : requestedPaper === "80MM" ? "80" : requestedPaper === "A4" ? "A4" : (payload.settings?.paper || "A4")
    });
    const queued = await enqueuePrintJob(String(payload.printerName || ""), bytes, "pdf", settings);
    log("تم حفظ ملف PDF في قائمة انتظار الطباعة.", {
      printerName: queued.printerName,
      bytes: bytes.length,
      widthMicrons: paper.width,
      heightMicrons: paper.height
    });
    return {
      ...queued,
      pageWidthMicrons: paper.width,
      pageHeightMicrons: paper.height,
      paperSource: paper.source,
      message: "تم حفظ ملف PDF؛ ستتم طباعته تلقائيًا عند جاهزية الطابعة المحددة."
    };
  } catch (error) {
    reportError("تعذر حفظ ملف PDF في قائمة الطباعة.", error);
    return failure(error, "تعذرت طباعة ملف PDF.");
  }
});

ipcMain.handle("rrr:print:pdf", async (event, options = {}) => {
  try {
    trusted(event);
    const hasPrintPurpose = Boolean(options.purpose || options.settings?.purpose);
    const settings = queueSafeSettings({
      ...(options.settings || {}),
      purpose: options.purpose || options.settings?.purpose || "a4"
    });
    const requestedFileName = path.basename(String(options.fileName || (settings.purpose === "label" ? "RRR-barcode-label.pdf" : "RRR-document.pdf")));
    const safeFileName = requestedFileName
      .replace(/[<>:"/\\\\|?*\\u0000-\\u001f]/g, "-")
      .replace(/\\.pdf$/i, "")
      .slice(0, 100)
      .trim() || "RRR-document";
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: settings.purpose === "label" ? "حفظ ملصق الباركود بصيغة PDF" : "حفظ المستند بصيغة PDF",
      defaultPath: path.join(app.getPath("documents"), safeFileName + ".pdf"),
      filters: [{ name: "PDF", extensions: ["pdf"] }]
    });
    if (choice.canceled || !choice.filePath) return { ok: false, canceled: true };
    let data;
    try {
      if (hasPrintPurpose) await preparePageForPrinting(event.sender, settings);
      data = await event.sender.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 }
      });
    } finally {
      if (hasPrintPurpose) await removePrintProfile(event.sender);
    }
    fs.writeFileSync(choice.filePath, data);
    log("تم حفظ المستند الحالي بصيغة PDF.", { purpose: settings.purpose, filePath: choice.filePath, bytes: data.length });
    return { ok: true, filePath: choice.filePath };
  } catch (error) {
    reportError("تعذر حفظ المستند الحالي بصيغة PDF.", error);
    return failure(error, "تعذر حفظ ملف PDF.");
  }
});

ipcMain.handle("rrr:print:raw", async (event, payload = {}) => {
  try {
    trusted(event);
    if (process.platform !== "win32") {
      throw Object.assign(new Error("الطباعة RAW متاحة في نسخة Windows فقط."), { code: "RAW_WINDOWS_ONLY" });
    }
    const encoded = String(payload.dataBase64 || "");
    if (!encoded || encoded.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
      throw Object.assign(new Error("بيانات الطباعة RAW غير صالحة أو أكبر من الحد المسموح."), { code: "RAW_INVALID_BASE64" });
    }
    const bytes = Buffer.from(encoded, "base64");
    if (!bytes.length || bytes.length > 2 * 1024 * 1024 ||
        bytes.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
      throw Object.assign(new Error("حجم بيانات الطباعة RAW غير مسموح أو البيانات تالفة."), { code: "RAW_SIZE_INVALID" });
    }
    const queued = await enqueuePrintJob(String(payload.printerName || ""), bytes, "raw", { purpose: "receipt" });
    return { ...queued, bytesWritten: bytes.length, message: "تم حفظ أمر RAW في قائمة انتظار الطباعة." };
  } catch (error) {
    reportError("تعذر إضافة مهمة RAW إلى قائمة الطباعة.", error);
    return failure(error, "فشل إرسال بيانات الطباعة RAW.");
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

module.exports = { setLogger, startQueueProcessor, stopQueueProcessor, getPrintQueue };
