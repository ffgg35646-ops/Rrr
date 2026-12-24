"use client";

import QRCode from "qrcode";
import { getPrintAuthToken, type PrintProfile, type PrintPurpose } from "@/lib/desktop-print";

type QzEvent = { printerName?: string; severity?: string; eventType?: string; statusCode?: string | number; statusText?: string; message?: string };
type QzApi = {
  security: {
    setCertificatePromise: (factory: (resolve: (value: string) => void, reject: (reason: unknown) => void) => void) => void;
    setSignatureAlgorithm: (algorithm: string) => void;
    setSignaturePromise: (factory: (toSign: string) => (resolve: (signature: string) => void, reject: (reason: unknown) => void) => void) => void;
  };
  websocket: { connect: () => Promise<unknown>; isActive?: () => boolean; disconnect?: () => Promise<unknown> };
  printers: {
    find: (name?: string) => Promise<string[] | string>;
    setPrinterCallbacks?: (callback: (event: QzEvent) => void) => void;
    startListening?: (printers?: string[] | string | null) => Promise<unknown>;
    getStatus?: () => Promise<unknown>;
  };
  configs: { create: (printer: string, options?: Record<string, unknown>) => unknown };
  print: (config: unknown, data: Array<Record<string, unknown>>) => Promise<unknown>;
};
declare global { interface Window { qz?: QzApi; } }

const QZ_SCRIPT = "https://qz.io/api/qz-tray.js";
const WEB_QUEUE_KEY = "rrr.qz-print-queue.v1";
const WEB_QUEUE_RECENT_KEY = "rrr.qz-print-recent.v1";
let scriptPromise: Promise<QzApi | null> | null = null;
let securityConfigured = false;
let queueRunning = false;
let queueTimer: number | null = null;

export type QzConnectionResult = { available: boolean; connected: boolean; printers: string[]; error?: string };

function emitStatus(detail: Record<string, unknown>) {
  try { window.dispatchEvent(new CustomEvent("rrr:qz-status", { detail })); } catch {}
}
function emitQueue() {
  try { window.dispatchEvent(new CustomEvent("rrr:qz-queue-update")); } catch {}
}
async function certificateAvailable(): Promise<boolean> {
  try {
    const response = await fetch("/api/printing/qz/certificate", { cache: "no-store" });
    return response.ok && Boolean((await response.text()).trim());
  } catch { return false; }
}
async function loadQz(): Promise<QzApi | null> {
  if (typeof window === "undefined") return null;
  if (window.qz) return window.qz;
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<QzApi | null>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-rrr-qz-tray]");
    const script = existing || document.createElement("script");
    const finish = () => resolve(window.qz || null);
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", () => resolve(null), { once: true });
    if (!existing) {
      script.src = QZ_SCRIPT;
      script.async = true;
      script.dataset.rrrQzTray = "true";
      document.head.appendChild(script);
    }
  });
  const qz = await scriptPromise;
  if (!qz) scriptPromise = null;
  return qz;
}
function configureSecurity(qz: QzApi) {
  if (securityConfigured) return;
  qz.security.setCertificatePromise((resolve, reject) => {
    fetch("/api/printing/qz/certificate", { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error(await response.text()); return response.text(); })
      .then(resolve).catch(reject);
  });
  qz.security.setSignatureAlgorithm("SHA512");
  qz.security.setSignaturePromise((toSign) => (resolve, reject) => {
    fetch("/api/printing/qz/sign", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request: toSign })
    }).then(async (response) => { if (!response.ok) throw new Error(await response.text()); return response.text(); })
      .then(resolve).catch(reject);
  });
  securityConfigured = true;
}
async function getConnectedQz(): Promise<QzApi | null> {
  if (!(await certificateAvailable())) return null;
  const qz = await loadQz();
  if (!qz) return null;
  configureSecurity(qz);
  if (!qz.websocket.isActive?.()) await qz.websocket.connect();
  return qz;
}
export async function connectQzTray(): Promise<QzConnectionResult> {
  if (!(await certificateAvailable())) return {
    available: false, connected: false, printers: [],
    error: "شهادة QZ Tray غير مُثبتة على الخادم بعد. أضف QZ_CERTIFICATE وQZ_PRIVATE_KEY."
  };
  try {
    const qz = await getConnectedQz();
    if (!qz) return { available: false, connected: false, printers: [], error: "تعذر تحميل مكتبة QZ Tray أو الاتصال بها." };
    const result = await qz.printers.find();
    const printers = (Array.isArray(result) ? result : [result]).map(String).filter(Boolean);
    qz.printers.setPrinterCallbacks?.((event) => emitStatus({
      printerName: event.printerName || "", severity: event.severity || "INFO",
      eventType: event.eventType || "", statusCode: event.statusCode ?? "",
      statusText: event.statusText || "", message: event.message || ""
    }));
    await qz.printers.startListening?.(printers);
    await qz.printers.getStatus?.().catch(() => undefined);
    startWebQueueMonitor();
    emitStatus({ connected: true, message: "تم الاتصال بخدمة QZ Tray." });
    return { available: true, connected: true, printers };
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر الاتصال بخدمة QZ Tray.";
    emitStatus({ connected: false, message });
    return { available: true, connected: false, printers: [], error: message };
  }
}

type WebQueueJob = {
  id: string; printerName: string; purpose: PrintPurpose; html: string; copies: number;
  queuedAt: string; attempts: number; nextAttemptAt: number; lastError: string; autoCut: boolean;
};
function readWebQueue(): WebQueueJob[] {
  try {
    const value = JSON.parse(localStorage.getItem(WEB_QUEUE_KEY) || "[]");
    return Array.isArray(value) ? value.slice(0, 10) as WebQueueJob[] : [];
  } catch { return []; }
}
function writeWebQueue(queue: WebQueueJob[]) {
  localStorage.setItem(WEB_QUEUE_KEY, JSON.stringify(queue.slice(0, 10)));
  emitQueue();
}
function rememberCompleted(job: WebQueueJob) {
  try {
    const recent = JSON.parse(localStorage.getItem(WEB_QUEUE_RECENT_KEY) || "[]");
    const next = Array.isArray(recent) ? recent : [];
    next.push({ id: job.id, printerName: job.printerName, purpose: job.purpose, queuedAt: job.queuedAt, completedAt: new Date().toISOString(), status: "printed" });
    localStorage.setItem(WEB_QUEUE_RECENT_KEY, JSON.stringify(next.slice(-20)));
  } catch {}
  emitQueue();
}
function safeText(value: unknown): string {
  return String(value || "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
}
async function createPrintHtml(purpose: PrintPurpose, profile: PrintProfile) {
  const selector = purpose === "label" ? ".erp-labels"
    : purpose === "receipt" ? ".pos-receipt-sheet"
    : purpose === "kitchen" ? "[data-print-purpose='kitchen'],.kitchen-ticket"
    : ".rrr-invoice-print-host,.rrr-invoice-print-document,.rrr-invoice-paper,.rrr-invoice-view-body,.erp-document-paper";
  const selected = document.querySelector<HTMLElement>(selector);
  if (!selected) throw new Error(purpose === "label"
    ? "لا توجد ملصقات جاهزة للطباعة في الصفحة."
    : purpose === "receipt"
      ? "لم يتم العثور على معاينة إيصال الكاشير."
      : "لم يتم العثور على المستند المطلوب للطباعة.");
  const content = selected.cloneNode(true) as HTMLElement;
  if (purpose === "label") content.classList.remove("barcode-print-output");
  content.querySelectorAll("button,input,select,textarea,[data-no-print]").forEach((item) => item.remove());
  const styles = Array.from(document.querySelectorAll("style,link[rel='stylesheet']")).map((element) => element.outerHTML).join("\n");
  const paper = String(profile.paper || "80");
  const labelWidth = profile.labelSize === "custom" ? Number(profile.labelWidth || 40)
    : profile.labelSize === "38x25" ? 38 : profile.labelSize === "50x25" ? 50 : 40;
  const labelHeight = profile.labelSize === "custom" ? Number(profile.labelHeight || 25) : 25;
  const font = ["Arial", "Tahoma", "Segoe UI"].includes(String(profile.fontFamily)) ? String(profile.fontFamily) : "Arial";
  const fontSize = Math.max(8, Math.min(24, Number(profile.fontSize || 12)));
  const marginTop = Math.max(0, Math.min(30, Number(profile.marginTop || 2)));
  const marginRight = Math.max(0, Math.min(30, Number(profile.marginRight || 2)));
  const marginBottom = Math.max(0, Math.min(30, Number(profile.marginBottom || 2)));
  const marginLeft = Math.max(0, Math.min(30, Number(profile.marginLeft || 2)));
  const header = [profile.shopName, profile.address, profile.phone, profile.taxNumber ? "الرقم الضريبي: " + profile.taxNumber : ""].filter(Boolean).map(safeText).join("<br/>");
  const footer = [profile.returnPolicy, profile.footer].filter(Boolean).map(safeText).join("<br/>");
  const copyBadge = profile.isCopy ? '<div class="rrr-qz-copy">نسخة</div>' : "";
  const qrDataUrl = profile.qrFooter && String(profile.qrFooterContent || "").trim()
    ? await QRCode.toDataURL(String(profile.qrFooterContent).slice(0, 1500), { width: 180, margin: 1, errorCorrectionLevel: "M" })
    : "";
  const qr = qrDataUrl ? '<div class="rrr-qz-qr"><img alt="QR" src="' + qrDataUrl + '"/></div>' : "";
  const css = purpose === "label"
    ? "@page{size:" + labelWidth + "mm " + labelHeight + "mm;margin:0}html,body{margin:0;padding:0;width:" + labelWidth + "mm}body *{visibility:hidden}.erp-labels,.erp-labels *{visibility:visible}.erp-labels{display:grid;position:static;grid-template-columns:1fr;gap:0;width:" + labelWidth + "mm}.erp-barcode-label{box-sizing:border-box;width:" + labelWidth + "mm;height:" + labelHeight + "mm;min-height:" + labelHeight + "mm;max-height:" + labelHeight + "mm;margin:0;padding:1mm;overflow:hidden;break-after:page;page-break-after:always}.erp-barcode-label:last-child{break-after:auto;page-break-after:auto}"
    : "@page{size:" + (purpose === "a4" ? "A4" : paper === "A4" ? "A4" : paper + "mm auto") + ";margin:" + marginTop + "mm " + marginRight + "mm " + marginBottom + "mm " + marginLeft + "mm}body{font-family:" + font + ",sans-serif;font-size:" + fontSize + "pt;direction:" + (profile.rtl === false ? "ltr" : "rtl") + "}.rrr-qz-header,.rrr-qz-footer{text-align:center;color:#111;background:#fff;font-family:" + font + ",sans-serif}.rrr-qz-header{font-weight:bold;border-bottom:1px solid #bbb;margin-bottom:8px;padding:4px}.rrr-qz-footer{border-top:1px solid #bbb;margin-top:8px;padding:4px}.rrr-qz-qr img{width:22mm;height:22mm;object-fit:contain;margin:3px auto;display:block}";
  const chrome = purpose === "label" ? "" :
    copyBadge + (header ? '<header class="rrr-qz-header">' + header + "</header>" : "") +
    (footer || qr ? '<footer class="rrr-qz-footer">' + footer + qr + "</footer>" : "");
  const base = safeText(window.location.origin + "/");
  return '<!doctype html><html dir="' + (profile.rtl === false ? "ltr" : "rtl") + '"><head><base href="' + base + '"/><meta charset="utf-8"/>' + styles + "<style>" + css + "</style></head><body>" + chrome + content.outerHTML + "</body></html>";
}
async function pumpWebQueue() {
  if (queueRunning || typeof window === "undefined") return;
  queueRunning = true;
  try {
    const job = readWebQueue().find((entry) => Number(entry.nextAttemptAt || 0) <= Date.now());
    if (!job) return;
    try {
      const qz = await getConnectedQz();
      if (!qz) throw new Error("تعذر الاتصال بـ QZ Tray. المهمة ما زالت محفوظة في قائمة الانتظار.");
      const match = await qz.printers.find(job.printerName);
      const printerName = Array.isArray(match) ? match[0] : match;
      if (String(printerName || "") !== job.printerName) throw new Error("الطابعة المحددة غير متصلة؛ لن يتم استخدام طابعة بديلة.");
      const config = qz.configs.create(job.printerName, { copies: job.copies, margins: 0, scaleContent: true });
      const printData: Array<Record<string, unknown>> = [{ type: "pixel", format: "html", flavor: "plain", data: job.html }];
      if (job.autoCut && job.purpose === "receipt") {
        printData.push({ type: "raw", format: "command", flavor: "plain", data: "\x1d\x56\x00" });
      }
      await qz.print(config, printData);
      writeWebQueue(readWebQueue().filter((entry) => entry.id !== job.id));
      rememberCompleted(job);
      emitStatus({ connected: true, printerName: job.printerName, message: "تم إرسال مهمة الطباعة بنجاح." });
    } catch (error) {
      const queue = readWebQueue();
      const current = queue.find((entry) => entry.id === job.id);
      if (current) {
        current.attempts += 1;
        current.lastError = error instanceof Error ? error.message : "تعذرت الطباعة عبر QZ Tray.";
        current.nextAttemptAt = Date.now() + Math.min(60000, 3000 * Math.pow(2, Math.min(4, current.attempts - 1)));
        writeWebQueue(queue);
      }
      emitStatus({ connected: false, printerName: job.printerName, message: current?.lastError || "تعذرت الطباعة." });
    }
  } finally {
    queueRunning = false;
  }
}
export async function resumeWebPrintQueue(): Promise<void> {
  if (typeof window === "undefined" || !getPrintAuthToken()) return;
  try {
    await getConnectedQz();
  } catch (error) {
    emitStatus({ connected: false, message: error instanceof Error ? error.message : "تعذر الاتصال بـ QZ Tray." });
  }
  startWebQueueMonitor();
}
export function startWebQueueMonitor() {
  if (queueTimer !== null || typeof window === "undefined") return;
  queueTimer = window.setInterval(() => { void pumpWebQueue(); }, 8000);
  void pumpWebQueue();
}
export async function printWebDocument(purpose: PrintPurpose, profile: PrintProfile): Promise<"queued" | "handled" | "not-configured"> {
  if (!(await certificateAvailable())) return "not-configured";
  const printerKey = ({ receipt: "receiptPrinter", a4: "a4Printer", label: "labelPrinter", kitchen: "kitchenPrinter" } as const)[purpose];
  const printerName = String(profile[printerKey] || localStorage.getItem("rrr.defaultPrinter") || "").trim();
  if (!printerName) {
    alert("اختر طابعة لهذا النوع من المستندات من إعدادات الطباعة أولًا.");
    return "handled";
  }
  let html: string;
  try { html = await createPrintHtml(purpose, profile); }
  catch (error) { alert(error instanceof Error ? error.message : "تعذر تجهيز المستند للطباعة."); return "handled"; }
  if (html.length > 4_000_000) { alert("حجم المستند كبير جدًا لطباعة الويب عبر QZ Tray."); return "handled"; }
  const queue = readWebQueue();
  if (queue.length >= 10) { alert("قائمة انتظار الويب ممتلئة. اطبع المهام المعلقة أو احذف مهمة قبل إضافة أخرى."); return "handled"; }
  const job: WebQueueJob = {
    id: crypto.randomUUID(), printerName, purpose, html,
    copies: purpose === "label" ? 1 : Math.max(1, Math.min(10, Number(profile.copies || 1))),
    queuedAt: new Date().toISOString(), attempts: 0, nextAttemptAt: 0, lastError: "", autoCut: profile.autoCut === true
  };
  try { writeWebQueue([...queue, job]); }
  catch { alert("تعذر حفظ مهمة الويب محليًا. قد تكون مساحة التخزين ممتلئة."); return "handled"; }
  startWebQueueMonitor();
  void pumpWebQueue();
  return "queued";
}

export function getWebPrintQueue() {
  return {
    pending: readWebQueue(),
    recent: (() => { try { const value = JSON.parse(localStorage.getItem(WEB_QUEUE_RECENT_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } })()
  };
}
export function retryWebPrintJob(jobId: string) {
  const queue = readWebQueue();
  const job = queue.find((entry) => entry.id === jobId);
  if (!job) return false;
  job.nextAttemptAt = 0; job.lastError = "";
  writeWebQueue(queue); void pumpWebQueue(); return true;
}
export function removeWebPrintJob(jobId: string) {
  const queue = readWebQueue();
  const next = queue.filter((entry) => entry.id !== jobId);
  writeWebQueue(next); return next.length !== queue.length;
}
