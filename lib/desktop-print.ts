import QRCode from "qrcode";
type PrinterInfo = {
  name: string;
  displayName: string;
  description?: string;
  isDefault: boolean;
  status?: number;
};

type DesktopPrintBridge = {
  offlineOnly?: boolean;
  getPrinters?: () => Promise<PrinterInfo[]>;
  printCurrentPage?: (options?: { printerName?: string; silent?: boolean; purpose?: PrintPurpose; settings?: PrintProfile }) => Promise<{ ok: boolean; error?: string; printerName?: string; queued?: boolean; jobId?: string }>;
  getPrintQueue?: () => Promise<{ pending: Array<{id:string;printerName:string;purpose:string;queuedAt:string;attempts:number;lastError:string}>; recent: Array<Record<string,unknown>> }>;
  retryPrintJob?: (jobId: string) => Promise<{ok:boolean;error?:string}>;
  removePrintJob?: (jobId: string) => Promise<{ok:boolean;error?:string}>;
  saveCurrentPagePdf?: (options?: { purpose?: PrintPurpose; fileName?: string; settings?: PrintProfile }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string }>;
  printRaw?: (payload: { printerName?: string; dataBase64: string }) => Promise<{ ok: boolean; error?: string; printerName?: string }>;
};

let activePrintAuthToken = "";
export function setPrintAuthToken(token: string) { activePrintAuthToken = String(token || "").slice(0, 4096); }
export function getPrintAuthToken() { return activePrintAuthToken; }

function desktopBridge(): DesktopPrintBridge | undefined {
  return (window as Window & { rrrDesktop?: DesktopPrintBridge }).rrrDesktop;
}

export type PrintPurpose = "receipt" | "a4" | "label" | "kitchen";
export type PrintProfile = {
  receiptPrinter?: string; a4Printer?: string; labelPrinter?: string; kitchenPrinter?: string;
  paper?: "58" | "80" | "A4"; copies?: string | number; marginTop?: string | number; marginBottom?: string | number; marginLeft?: string | number; marginRight?: string | number; autoPrint?: boolean; preview?: boolean;
  shopName?: string; address?: string; phone?: string; taxNumber?: string; footer?: string; returnPolicy?: string; qrFooter?: boolean; qrFooterContent?: string;
  fontFamily?: string; fontSize?: string | number; rtl?: boolean;
  drawerAuto?: boolean; drawerManual?: boolean; autoCut?: boolean; purpose?: PrintPurpose;
  labelDesign?: {
    barcodeHeight?: number | string;
    fields?: Partial<Record<"company" | "name" | "unit" | "price" | "barcode" | "barcodeText" | "itemCode" | "expiry", {
      visible?: boolean; fontSize?: number | string; align?: "right" | "center" | "left"; bold?: boolean;
    }>>;
  };
  labelSize?: "38x25" | "40x25" | "50x25" | "custom"; labelWidth?: string | number; labelHeight?: string | number; labelExpiry?: boolean;
  scaleBarcodeEnabled?: boolean; scaleBarcodePrefix?: string; scaleItemCodeLength?: string | number;
  scaleValueLength?: string | number; scaleValueMode?: "weight" | "price"; scaleValueDecimals?: string | number; labelExpiryDate?: string; isCopy?: boolean;
};
export function getPrintProfile(): PrintProfile {
  try {
    const value = JSON.parse(window.localStorage.getItem("rrr.print-profile.v1") || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as PrintProfile : {};
  } catch { return {}; }
}
export function getSavedPrinterName(purpose: PrintPurpose = "a4"): string {
  try {
    const profile = getPrintProfile() as Record<string, unknown>;
    const key = ({ receipt: "receiptPrinter", a4: "a4Printer", label: "labelPrinter", kitchen: "kitchenPrinter" } as const)[purpose];
    return String(profile[key] || "").trim() || window.localStorage.getItem("rrr.defaultPrinter") || "";
  } catch { return ""; }
}

export function savePrinterName(name: string): void {
  try {
    if (name) window.localStorage.setItem("rrr.defaultPrinter", name);
    else window.localStorage.removeItem("rrr.defaultPrinter");
  } catch {}
}

const PRINTED_DOCUMENTS_KEY = "rrr.printed-documents.v1";
function getPrintCount(documentId?: string): number {
  if (!documentId) return 0;
  try {
    const value = JSON.parse(window.localStorage.getItem(PRINTED_DOCUMENTS_KEY) || "{}");
    return Math.max(0, Number(value?.[documentId] || 0));
  } catch { return 0; }
}
function savePrintCount(documentId: string | undefined, count: number) {
  if (!documentId) return;
  try {
    const value = JSON.parse(window.localStorage.getItem(PRINTED_DOCUMENTS_KEY) || "{}");
    const counts = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, number> : {};
    counts[documentId] = count;
    const entries = Object.entries(counts).slice(-5000);
    window.localStorage.setItem(PRINTED_DOCUMENTS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export async function printDocument(purpose: PrintPurpose = "a4", options: { documentId?: string } = {}): Promise<void> {
  const bridge = desktopBridge();
  const profile = getPrintProfile();
  const previousPrintCount = getPrintCount(options.documentId);
  const isCopy = previousPrintCount > 0;
  const qrDataUrl = profile.qrFooter && String(profile.qrFooterContent || "").trim()
    ? await QRCode.toDataURL(String(profile.qrFooterContent).slice(0, 1500), { width: 180, margin: 1, errorCorrectionLevel: "M" }).catch(() => "")
    : "";
  const printSettings = { ...profile, qrDataUrl, isCopy };
  if (!bridge?.printCurrentPage) {
    window.dispatchEvent(new CustomEvent("ree:feedback", {
      detail: {
        text: "من فضلك حمّل نسخة Windows لتشغيل الطباعة التلقائية. الطباعة من المتصفح غير مدعومة.",
        tone: "warning"
      }
    }));
    return;
  }
  const result = await bridge.printCurrentPage({
    printerName: getSavedPrinterName(purpose),
    silent: true,
    purpose,
    settings: printSettings
  });
  if (!result.ok) window.alert(result.error || "تعذرت إضافة المهمة لقائمة الطباعة.");
  else if (result.queued) {
    savePrintCount(options.documentId, previousPrintCount + 1);
    window.dispatchEvent(new CustomEvent("ree:feedback", {
      detail: {
        text: isCopy ? "تم حفظ إعادة الطباعة بعلامة «نسخة»." : "تم حفظ مهمة الطباعة في قائمة الانتظار.",
        tone: "success"
      }
    }));
  }
}

export async function saveDocumentPdf(options: { purpose?: PrintPurpose; fileName?: string } = {}): Promise<void> {
  const bridge = desktopBridge();
  const previousTitle = document.title;
  if (options.fileName) document.title = options.fileName.replace(/\\.pdf$/i, "");
  try {
    if (bridge?.saveCurrentPagePdf) {
      const result = await bridge.saveCurrentPagePdf({
        purpose: options.purpose || "a4",
        fileName: options.fileName
      });
      if (result.canceled) return;
      if (!result.ok) throw new Error(result.error || "تعذر حفظ ملف PDF.");
      window.dispatchEvent(new CustomEvent("ree:feedback", {
        detail: { text: "تم حفظ ملف PDF بنجاح." + (result.filePath ? " " + result.filePath : ""), tone: "success" }
      }));
      return;
    }
    // Preserve the existing browser print flow on the web.
    window.print();
  } finally {
    if (options.fileName) window.setTimeout(() => { document.title = previousTitle; }, 1000);
  }
}

export type VoucherPrintTarget = "payment-voucher" | "supplier-voucher" | "expense-voucher";

/**
 * Print only the visible voucher document, not the surrounding ERP page or modal.
 * The temporary print stylesheet stays in place until the PDF dialog/print job completes.
 */
export async function saveVoucherDocumentPdf(
  target: VoucherPrintTarget,
  options: { fileName?: string } = {}
): Promise<void> {
  const selectors: Record<VoucherPrintTarget, string> = {
    "payment-voucher": ".payment-print-sheet",
    "supplier-voucher": ".supplier-voucher-document",
    "expense-voucher": "#expenseVoucherPrintArea"
  };
  const selector = selectors[target];
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || !element.textContent?.trim()) {
    window.dispatchEvent(new CustomEvent("ree:feedback", {
      detail: { text: "تعذر العثور على محتوى السند المطلوب طباعته.", tone: "error" }
    }));
    return;
  }

  const style = document.createElement("style");
  style.id = "rrr-voucher-print-target";
  style.textContent = `
    @media print {
      @page { size: A4; margin: 0; }
      html, body { width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body * { visibility: hidden !important; }
      ${selector}, ${selector} * { visibility: visible !important; }
      ${selector} {
        display: block !important;
        position: absolute !important;
        inset: 0 auto auto 0 !important;
        z-index: 2147483647 !important;
        box-sizing: border-box !important;
        width: 100% !important;
        max-width: none !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 12mm !important;
        overflow: visible !important;
        border: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        background: #fff !important;
        color: #111 !important;
        print-color-adjust: exact !important;
        -webkit-print-color-adjust: exact !important;
      }
    }
  `;
  document.head.appendChild(style);
  try {
    await saveDocumentPdf({ purpose: "a4", fileName: options.fileName });
  } finally {
    style.remove();
  }
}

export type HRMSPrintTarget = "reports" | "contract" | "payroll-run";

/** Isolate HRMS content from the surrounding page and modal controls before PDF export. */
export async function saveHRMSDocumentPdf(target: HRMSPrintTarget, options: { fileName?: string; selector?: string } = {}): Promise<void> {
  const selectors: Record<HRMSPrintTarget, string> = {
    reports: ".hrms-report-print-area",
    contract: ".hrms-contract-print-document",
    "payroll-run": ".hrms-payroll-run-print-document"
  };
  const selector = options.selector || selectors[target];
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || !element.textContent?.trim()) {
    window.dispatchEvent(new CustomEvent("ree:feedback", { detail: { text: "تعذر العثور على بيانات الموارد البشرية المطلوب تصديرها.", tone: "error" } }));
    return;
  }
  document.getElementById("rrr-hrms-print-target")?.remove();
  const style = document.createElement("style");
  style.id = "rrr-hrms-print-target";
  const payrollColumns = target === "payroll-run" ? `
    ${selector} > .erp-form-grid { display:none !important; }
    ${selector} .erp-table th:first-child, ${selector} .erp-table td:first-child,
    ${selector} .erp-table th:last-child, ${selector} .erp-table td:last-child { display:none !important; }
  ` : "";
  style.textContent = `
    @media print {
      @page { size:A4; margin:10mm; }
      html, body { width:100% !important; min-height:0 !important; margin:0 !important; padding:0 !important; background:#fff !important; }
      body * { visibility:hidden !important; }
      ${selector}, ${selector} * { visibility:visible !important; }
      ${selector} { display:block !important; position:absolute !important; inset:0 auto auto 0 !important; z-index:2147483647 !important; box-sizing:border-box !important; width:100% !important; max-width:none !important; min-height:0 !important; margin:0 !important; padding:10mm !important; overflow:visible !important; border:0 !important; border-radius:0 !important; box-shadow:none !important; background:#fff !important; color:#111 !important; direction:rtl !important; print-color-adjust:exact !important; -webkit-print-color-adjust:exact !important; }
      ${selector} .erp-modal-heading > button, ${selector} .erp-actions, ${selector} .erp-form-actions, ${selector} .hrms-print-exclude { display:none !important; }
      ${selector} .erp-table-wrap { overflow:visible !important; }
      ${selector} .erp-table { width:100% !important; min-width:0 !important; border-collapse:collapse !important; }
      ${selector} .erp-table th, ${selector} .erp-table td { color:#111 !important; background:#fff !important; border:1px solid #ddd !important; white-space:normal !important; }
      ${selector} .erp-summary { background:#fff !important; color:#111 !important; border:1px solid #ddd !important; box-shadow:none !important; }
      ${payrollColumns}
    }
  `;
  document.head.appendChild(style);
  try { await saveDocumentPdf({ purpose:"a4", fileName:options.fileName }); }
  finally { style.remove(); }
}
