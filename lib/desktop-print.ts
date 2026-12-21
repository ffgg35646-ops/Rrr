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
  printCurrentPage?: (options?: { printerName?: string; silent?: boolean }) => Promise<{ ok: boolean; error?: string; printerName?: string }>;
  saveCurrentPagePdf?: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string }>;
  printRaw?: (payload: { printerName?: string; dataBase64: string }) => Promise<{ ok: boolean; error?: string; printerName?: string }>;
};

function desktopBridge(): DesktopPrintBridge | undefined {
  return (window as Window & { rrrDesktop?: DesktopPrintBridge }).rrrDesktop;
}

export type PrintPurpose = "receipt" | "a4" | "label" | "kitchen";
export function getSavedPrinterName(purpose: PrintPurpose = "a4"): string {
  try {
    const profile = JSON.parse(window.localStorage.getItem("rrr.print-profile.v1") || "{}") as Record<string, unknown>;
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

export async function printDocument(purpose: PrintPurpose = "a4"): Promise<void> {
  const bridge = desktopBridge();
  if (!bridge?.printCurrentPage) {
    window.print();
    return;
  }
  const result = await bridge.printCurrentPage({ printerName: getSavedPrinterName(purpose), silent: true });
  if (!result.ok) window.alert(result.error || "تعذرت الطباعة. راجع تعريف الطابعة.");
}

export async function saveDocumentPdf(): Promise<void> {
  const bridge = desktopBridge();
  if (!bridge?.saveCurrentPagePdf) {
    window.print();
    return;
  }
  const result = await bridge.saveCurrentPagePdf();
  if (!result.ok && !result.canceled) window.alert(result.error || "تعذر حفظ ملف PDF.");
}
