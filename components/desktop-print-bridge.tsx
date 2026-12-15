"use client";

import { useCallback, useEffect, useState } from "react";

type NativePrintResult = { ok: boolean; canceled?: boolean; error?: string };
type DesktopPrinter = {
  deviceName: string;
  displayName: string;
  isDefault: boolean;
  status: number;
};
type DesktopPrintBridgeApi = {
  offlineOnly?: boolean;
  getPrinters?: () => Promise<DesktopPrinter[]>;
  printCurrentPage?: (options?: { silent?: boolean; deviceName?: string }) => Promise<NativePrintResult>;
  saveCurrentPagePdf?: () => Promise<NativePrintResult>;
  printRaw?: (printerName: string, data: Uint8Array) => Promise<{ ok: boolean; bytesWritten?: number; error?: string }>;
};

declare global {
  interface Window {
    rrrDesktop?: DesktopPrintBridgeApi;
  }
}

export default function DesktopPrintBridge() {
  const [desktop, setDesktop] = useState(false);
  const [open, setOpen] = useState(false);
  const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const loadPrinters = useCallback(async () => {
    const bridge = window.rrrDesktop;
    if (!bridge?.getPrinters) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.getPrinters();
      setPrinters(result);
      setSelectedPrinter((current) => {
        if (current && result.some((printer) => printer.deviceName === current)) return current;
        return result.find((printer) => printer.isDefault)?.deviceName || result[0]?.deviceName || "";
      });
      if (!result.length) setMessage("لا توجد طابعات مثبتة في Windows.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر قراءة قائمة الطابعات.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const bridge = window.rrrDesktop;
    if (!bridge?.offlineOnly) return;
    setDesktop(true);

    const browserPrint = window.print.bind(window);
    window.print = () => {
      const printCurrentPage = bridge.printCurrentPage;
      if (!printCurrentPage) {
        window.alert("خدمة الطباعة غير متاحة في هذه النسخة.");
        return;
      }
      void printCurrentPage({ silent: false }).then((result) => {
        if (!result.ok) window.alert(result.error || "تعذرت الطباعة من السيستم.");
      }).catch(() => {
        window.alert("تعذر الاتصال بخدمة الطباعة في نسخة Windows.");
      });
    };

    return () => {
      window.print = browserPrint;
    };
  }, []);

  async function silentPrint() {
    const bridge = window.rrrDesktop;
    if (!selectedPrinter || !bridge?.printCurrentPage) {
      setMessage("اختر طابعة أولًا.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.printCurrentPage({ silent: true, deviceName: selectedPrinter });
      setMessage(result.ok ? "تم إرسال المستند إلى الطابعة." : result.error || "تعذرت الطباعة.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذرت الطباعة الصامتة.");
    } finally {
      setBusy(false);
    }
  }

  async function savePdf() {
    const bridge = window.rrrDesktop;
    if (!bridge?.saveCurrentPagePdf) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.saveCurrentPagePdf();
      if (result.canceled) return;
      setMessage(result.ok ? "تم حفظ ملف PDF." : result.error || "تعذر حفظ ملف PDF.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ ملف PDF.");
    } finally {
      setBusy(false);
    }
  }
  async function rawPrinterTest() {
    const bridge = window.rrrDesktop;
    if (!selectedPrinter || !bridge?.printRaw) {
      setMessage("اختر طابعة قبل اختبار RAW.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const text = new TextEncoder().encode("RRR RAW PRINTER TEST\\r\\n----------------------\\r\\nIf this text is readable, RAW printing is working.\\r\\n\\r\\n\\r\\n");
      const prefix = new Uint8Array([0x1b, 0x40]);
      const bytes = new Uint8Array(prefix.length + text.length);
      bytes.set(prefix, 0);
      bytes.set(text, prefix.length);
      const result = await bridge.printRaw(selectedPrinter, bytes);
      setMessage(result.ok ? "تم إرسال اختبار RAW إلى الطابعة." : result.error || "تعذر إرسال اختبار RAW.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "فشل اختبار الطباعة الخام.");
    } finally {
      setBusy(false);
    }
  }

  if (!desktop) return null;

  return (
    <>
      <style>{".rrr-desktop-print-toolbar{position:fixed;z-index:9998;right:16px;bottom:16px;font-family:inherit;color:#10213f}.rrr-desktop-print-toolbar button,.rrr-desktop-print-toolbar select{font:inherit}.rrr-desktop-print-panel{width:min(340px,calc(100vw - 32px));margin-bottom:8px;padding:14px;background:#fff;border:1px solid #d9e2ec;border-radius:12px;box-shadow:0 12px 36px #10213f20;display:grid;gap:10px}.rrr-desktop-print-panel select{width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#10213f}.rrr-desktop-print-actions{display:flex;gap:7px;flex-wrap:wrap}.rrr-desktop-print-actions button{flex:1;min-width:90px;padding:9px;border:1px solid #d3dce7;border-radius:8px;background:#f7f9fc;color:#10213f;cursor:pointer}.rrr-desktop-print-actions button.primary{background:#173653;border-color:#173653;color:#fff}.rrr-desktop-print-toggle{padding:10px 14px;border:0;border-radius:999px;background:#173653;color:#fff;font-weight:700;box-shadow:0 5px 18px #10213f30;cursor:pointer}@media print{.rrr-desktop-print-toolbar{display:none!important}}"}</style>
      <aside className="rrr-desktop-print-toolbar" dir="rtl">
        {open && (
          <section className="rrr-desktop-print-panel" aria-label="إعدادات الطباعة">
            <b>الطابعات والطباعة</b>
            <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
              الطابعة
              <select value={selectedPrinter} onChange={(event) => setSelectedPrinter(event.target.value)} disabled={busy}>
                {!printers.length && <option value="">لا توجد طابعات</option>}
                {printers.map((printer) => (
                  <option key={printer.deviceName} value={printer.deviceName}>
                    {printer.displayName}{printer.isDefault ? " · افتراضية" : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="rrr-desktop-print-actions">
              <button type="button" onClick={() => void loadPrinters()} disabled={busy}>تحديث القائمة</button>
              <button type="button" className="primary" onClick={() => void silentPrint()} disabled={busy || !selectedPrinter}>طباعة صامتة</button>
            </div>
            <div className="rrr-desktop-print-actions">
              <button type="button" onClick={() => window.print()} disabled={busy}>طباعة عادية</button>
              <button type="button" onClick={() => void savePdf()} disabled={busy}>حفظ PDF</button>
            </div>
            <button type="button" onClick={() => void rawPrinterTest()} disabled={busy || !selectedPrinter}>اختبار الطباعة الحرارية RAW</button>
            {message && <small role="status" style={{ lineHeight: 1.7, color: "#344054" }}>{message}</small>}
          </section>
        )}
        <button type="button" className="rrr-desktop-print-toggle" onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadPrinters();
        }}>
          {open ? "إغلاق الطباعة" : "الطابعات والطباعة"}
        </button>
      </aside>
    </>
  );
}
