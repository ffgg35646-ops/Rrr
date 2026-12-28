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
  printCurrentPage?: (options?: { printerName?: string; silent?: boolean; purpose?: PrintPurpose; settings?: PrintProfile }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; printerName?: string; queued?: boolean; jobId?: string }>;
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

export async function printDocument(purpose: PrintPurpose = "a4", options: { documentId?: string; silent?: boolean } = {}): Promise<void> {
  const bridge = desktopBridge();
  const profile = getPrintProfile();
  const previousPrintCount = getPrintCount(options.documentId);
  const isCopy = previousPrintCount > 0;
  const qrDataUrl = profile.qrFooter && String(profile.qrFooterContent || "").trim()
    ? await QRCode.toDataURL(String(profile.qrFooterContent).slice(0, 1500), { width: 180, margin: 1, errorCorrectionLevel: "M" }).catch(() => "")
    : "";
  const printSettings = { ...profile, qrDataUrl, isCopy };
  const receiptElement = purpose === "receipt" ? document.querySelector<HTMLElement>("#posReceiptPdfArea") : null;
  let receiptPrintStyle: HTMLStyleElement | undefined;
  if (receiptElement) {
    const bounds = receiptElement.getBoundingClientRect();
    const thermal = bounds.width <= 420;
    const paperWidth = thermal ? "80mm" : "210mm";
    const paperHeight = thermal ? Math.max(40, Math.ceil(bounds.height * 25.4 / 96) + 8) + "mm" : "auto";
    receiptPrintStyle = document.createElement("style");
    receiptPrintStyle.textContent = `@media print {
      @page { size: ${thermal ? paperWidth + " " + paperHeight : "A4 portrait"}; margin: 0; }
      html, body { width: ${paperWidth} !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
      .pos-shell { display: block !important; width: ${paperWidth} !important; height: auto !important; min-height: 0 !important; }
      .pos-shell > :not(.pos-receipt-modal) { display: none !important; }
      .pos-receipt-modal { position: absolute !important; inset: 0 auto auto 0 !important; display: block !important; width: ${paperWidth} !important; max-width: none !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; background: #fff !important; }
      .pos-receipt-dialog, .pos-receipt-stage { display: block !important; position: static !important; width: ${paperWidth} !important; max-width: none !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; }
      .pos-receipt-toolbar { display: none !important; }
      .pos-receipt-sheet { display: block !important; position: static !important; inset: auto !important; width: ${paperWidth} !important; max-width: none !important; min-width: 0 !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 3mm !important; box-sizing: border-box !important; overflow: visible !important; background: #fff !important; color: #111 !important; box-shadow: none !important; }
      .pos-shell, .pos-receipt-modal, .pos-receipt-dialog, .pos-receipt-stage, .pos-receipt-sheet { break-inside: auto !important; page-break-inside: auto !important; }
    }`;
    document.head.appendChild(receiptPrintStyle);
  }
  try {
    if (!bridge?.printCurrentPage) {
      await printBrowserDocument(purpose);
      return;
    }
    const result = await bridge.printCurrentPage({
      printerName: getSavedPrinterName(purpose),
      // Preserve direct thermal receipt output; A4 documents use the standard chooser.
      silent: options.silent ?? purpose === "receipt",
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
  } finally {
    receiptPrintStyle?.remove();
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
        fileName: options.fileName,
        settings: getPrintProfile()
      });
      if (result.canceled) return;
      if (!result.ok) throw new Error(result.error || "تعذر حفظ ملف PDF.");
      window.dispatchEvent(new CustomEvent("ree:feedback", {
        detail: { text: "تم حفظ ملف PDF بنجاح.", tone: "success" }
      }));
      return;
    }
    await printBrowserDocument(options.purpose || "a4", options.fileName);
  } finally {
    if (options.fileName) window.setTimeout(() => { document.title = previousTitle; }, 1000);
  }
}

function browserPrintTarget(purpose: PrintPurpose): HTMLElement | null {
  const selectors: Record<PrintPurpose, string> = {
    receipt: "#posReceiptPdfArea",
    a4: ".rrr-invoice-print-host .rrr-invoice-print-document, .quote-print-sheet, .payment-print-sheet, .supplier-voucher-document, .expense-voucher-document, .erp-document-paper",
    label: ".erp-labels",
    kitchen: "[data-print-purpose='kitchen'],.kitchen-ticket"
  };
  return document.querySelector<HTMLElement>(selectors[purpose]);
}

async function printBrowserDocument(purpose: PrintPurpose, fileName?: string): Promise<void> {
  const source = browserPrintTarget(purpose);
  if (!source) {
    throw new Error(purpose === "receipt"
      ? "لم يتم العثور على الفاتورة بعد تأكيد الدفع. افتح معاينة الفاتورة ثم أعد المحاولة."
      : "لم يتم العثور على محتوى المستند المطلوب للطباعة.");
  }

  const host = source.closest<HTMLElement>(".rrr-invoice-print-host");
  const previousHostStyle = host?.getAttribute("style") ?? null;
  const previousSourceStyle = source.getAttribute("style");
  if (host) {
    host.style.setProperty("display", "block", "important");
    host.style.setProperty("position", "fixed", "important");
    host.style.setProperty("left", "-100000px", "important");
    host.style.setProperty("top", "0", "important");
    host.style.setProperty("width", "max-content", "important");
    host.style.setProperty("height", "auto", "important");
  }
  source.style.setProperty("display", "block", "important");
  source.style.setProperty("visibility", "visible", "important");

  try {
    if (document.fonts?.ready) await document.fonts.ready;
    const clone = source.cloneNode(true) as HTMLElement;
    const copyStyles = (from: Element, to: Element) => {
      const computed = window.getComputedStyle(from);
      const declarations: string[] = [];
      for (let index = 0; index < computed.length; index += 1) {
        const property = computed.item(index);
        const value = computed.getPropertyValue(property);
        if (property && value) declarations.push(property + ":" + value);
      }
      to.setAttribute("style", declarations.join(";"));
      const fromChildren = Array.from(from.children);
      const toChildren = Array.from(to.children);
      fromChildren.forEach((child, index) => {
        if (toChildren[index]) copyStyles(child, toChildren[index]);
      });
    };
    copyStyles(source, clone);
    clone.style.setProperty("display", "block", "important");
    clone.style.setProperty("visibility", "visible", "important");
    clone.style.setProperty("position", "static", "important");
    clone.style.setProperty("margin", "0", "important");
    clone.style.setProperty("max-width", "none", "important");

    const frame = document.createElement("iframe");
    frame.title = fileName || "مستند للطباعة";
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;left:-100000px;top:0;width:100vw;height:100vh;border:0;pointer-events:none;";
    document.body.appendChild(frame);
    const printWindow = frame.contentWindow;
    const printDoc = frame.contentDocument;
    if (!printWindow || !printDoc) {
      frame.remove();
      throw new Error("تعذر فتح نافذة تجهيز المستند للطباعة.");
    }

    printDoc.open();
    printDoc.write("<!doctype html><html dir=\"rtl\"><head><meta charset=\"utf-8\"><title>" +
      String(fileName || document.title).replace(/[&<>"]/g, "") +
      "</title></head><body></body></html>");
    printDoc.close();
    const style = printDoc.createElement("style");
    style.textContent = "@page{size:auto;margin:8mm}html,body{margin:0;padding:0;width:100%;min-height:0;background:#fff;color:#111}body{font-family:Arial,Tahoma,sans-serif}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}img{max-width:100%}table{border-collapse:collapse;max-width:100%}";
    printDoc.head.appendChild(style);
    printDoc.body.appendChild(clone);

    await Promise.all(Array.from(printDoc.images).map((image) => image.decode().catch(() => undefined)));
    const cleanup = () => window.setTimeout(() => frame.remove(), 1000);
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    window.setTimeout(cleanup, 60000);
    printWindow.focus();
    printWindow.print();
  } finally {
    if (host) {
      if (previousHostStyle === null) host.removeAttribute("style");
      else host.setAttribute("style", previousHostStyle);
    }
    if (previousSourceStyle === null) source.removeAttribute("style");
    else source.setAttribute("style", previousSourceStyle);
  }
}

export type VoucherPrintTarget = "payment-voucher" | "supplier-voucher" | "expense-voucher";

/**
 * Print only the visible voucher document, not the surrounding ERP page or modal.
 * The temporary print stylesheet stays in place until the PDF dialog/print job completes.
 */
/** Open the native Windows/browser print dialog for an isolated voucher. */
export async function printVoucherDocument(target: VoucherPrintTarget): Promise<void> {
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
  style.textContent = `\n    @media print {\n      @page { size: A4; margin: 0; }\n      html, body { width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }\n      body * { visibility: hidden !important; }\n      ${selector}, ${selector} * { visibility: visible !important; }\n      ${selector} { display: block !important; position: absolute !important; inset: 0 auto auto 0 !important; z-index: 2147483647 !important; box-sizing: border-box !important; width: 100% !important; max-width: none !important; min-height: 0 !important; margin: 0 !important; padding: 12mm !important; overflow: visible !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; color: #111 !important; print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }\n    }\n  `;
  document.head.appendChild(style);
  try {
    await printDocument("a4");
  } finally {
    style.remove();
  }
}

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
