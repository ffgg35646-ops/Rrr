"use client";

import { useEffect, useState } from "react";
import { getSavedPrinterName, savePrinterName } from "@/lib/desktop-print";

type PrinterInfo = { name: string; displayName: string; description?: string; isDefault: boolean; status?: number };
type Bridge = {
  offlineOnly?: boolean;
  getPrinters?: () => Promise<PrinterInfo[]>;
  printCurrentPage?: (options?: { printerName?: string; silent?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  saveCurrentPagePdf?: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string }>;
  printRaw?: (payload: { printerName?: string; dataBase64: string }) => Promise<{ ok: boolean; error?: string }>;
};

function api(): Bridge | undefined {
  return (window as Window & { rrrDesktop?: Bridge }).rrrDesktop;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return window.btoa(binary);
}

export default function DesktopPrinterSettings() {
  const [desktop, setDesktop] = useState(false);
  const [open, setOpen] = useState(false);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setDesktop(Boolean(api()?.offlineOnly));
  }, []);

  async function printPage() {
    const bridge = api();
    if (!bridge?.printCurrentPage) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.printCurrentPage({ printerName: selected, silent: true });
      setMessage(result.ok ? "تم إرسال الصفحة إلى الطابعة." : result.error || "تعذرت الطباعة.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذرت الطباعة.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    const bridge = api();
    if (!bridge?.getPrinters) return;
    setBusy(true);
    setMessage("");
    try {
      const items = await bridge.getPrinters();
      setPrinters(items);
      const saved = getSavedPrinterName();
      setSelected(items.some((item) => item.name === saved) ? saved : (items.find((item) => item.isDefault)?.name || items[0]?.name || ""));
      if (!items.length) setMessage("لا توجد طابعات مثبتة على هذا الكمبيوتر.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر قراءة قائمة الطابعات.");
    } finally {
      setBusy(false);
    }
  }

  async function savePdf() {
    const bridge = api();
    if (!bridge?.saveCurrentPagePdf) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.saveCurrentPagePdf();
      if (result.ok) setMessage("تم حفظ ملف PDF.");
      else if (!result.canceled) setMessage(result.error || "تعذر حفظ ملف PDF.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ ملف PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function rawTest() {
    const bridge = api();
    if (!bridge?.printRaw || !selected) return;
    setBusy(true);
    setMessage("");
    try {
      const payload = new Uint8Array([
        0x1b, 0x40,
        0x52, 0x52, 0x52, 0x20, 0x54, 0x48, 0x45, 0x52, 0x4d, 0x41, 0x4c, 0x20, 0x54, 0x45, 0x53, 0x54,
        0x0a, 0x0a, 0x0a,
        0x1d, 0x56, 0x00
      ]);
      const result = await bridge.printRaw({ printerName: selected, dataBase64: base64(payload) });
      setMessage(result.ok ? "تم إرسال اختبار RAW إلى الطابعة." : (result.error || "فشل اختبار RAW."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "فشل اختبار RAW.");
    } finally {
      setBusy(false);
    }
  }

  if (!desktop) return null;

  return <>
    <button type="button" className="sync-button" onClick={() => { setOpen(true); void refresh(); }}>الطابعات والطباعة</button>
    {open && <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "#0b1c32a8", display: "grid", placeItems: "center", padding: 18 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="desktop-printer-title" dir="rtl" style={{ width: "min(520px, 100%)", maxHeight: "85vh", overflow: "auto", background: "#fff", color: "#10213f", borderRadius: 16, padding: 22, boxShadow: "0 24px 80px #0003", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 id="desktop-printer-title" style={{ margin: 0 }}>إعدادات الطابعات</h2>
          <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" style={{ border: 0, background: "#eef2f7", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ display: "grid", gap: 7 }}>
          <label htmlFor="rrr-printer-select">الطابعة الافتراضية للمستندات</label>
          <select id="rrr-printer-select" value={selected} onChange={(event) => { setSelected(event.target.value); savePrinterName(event.target.value); }} style={{ width: "100%", padding: 12, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
            {!printers.length && <option value="">لا توجد طابعات</option>}
            {printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName}{printer.isDefault ? " · الافتراضية في Windows" : ""}</option>)}
          </select>
          <button type="button" disabled={busy} onClick={() => void refresh()} style={{ justifySelf: "start", border: 0, background: "transparent", color: "#245a86", cursor: "pointer" }}>تحديث قائمة الطابعات</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={busy || !selected} onClick={() => { savePrinterName(selected); setMessage("تم حفظ الطابعة المختارة."); }} style={{ border: 0, borderRadius: 8, background: "#173653", color: "#fff", padding: "10px 14px", cursor: "pointer" }}>حفظ الاختيار</button>
          <button type="button" disabled={busy || !selected} onClick={() => void printPage()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>طباعة صامتة</button>
          <button type="button" disabled={busy} onClick={() => void savePdf()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>حفظ الصفحة PDF</button>
          <button type="button" disabled={busy || !selected} onClick={() => void rawTest()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>اختبار طباعة RAW</button>
        </div>
        <small style={{ color: "#667085", lineHeight: 1.8 }}>اختبار RAW يرسل أمر ESC/POS مباشرًا لطباعة نص اختباري باللغة الإنجليزية وقص الورق. الطباعة العادية تستخدم تعريف الطابعة وتدعم المستندات العربية.</small>
        {message && <p role="status" style={{ margin: 0, padding: 10, background: "#f2f6fb", borderRadius: 8, lineHeight: 1.7 }}>{message}</p>}
      </section>
    </div>}
  </>;
}
