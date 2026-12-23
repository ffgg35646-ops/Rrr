"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { getSavedPrinterName, getPrintProfile, savePrinterName } from "@/lib/desktop-print";

type PosDevice = { id: string; name: string; active?: boolean };
type PrinterInfo = { name: string; displayName: string; description?: string; isDefault: boolean; status?: number };
type DesktopLogEntry = { at: string; level: string; message: string; details?: unknown };
type PrintProfile = { receiptPrinter:string; a4Printer:string; labelPrinter:string; kitchenPrinter:string; paper:"58"|"80"|"A4"; copies:string; marginTop:string; marginBottom:string; marginLeft:string; marginRight:string; autoPrint:boolean; preview:boolean; shopName:string; address:string; phone:string; taxNumber:string; footer:string; returnPolicy:string; qrFooterContent:string; fontFamily:string; fontSize:string; rtl:boolean; qrFooter:boolean; drawerAuto:boolean; drawerManual:boolean; autoCut:boolean; labelSize:"38x25"|"40x25"|"50x25"|"custom"; labelWidth:string; labelHeight:string; labelExpiry:boolean; labelExpiryDate:string; scaleBarcodeEnabled:boolean; scaleBarcodePrefix:string; scaleItemCodeLength:string; scaleValueLength:string; scaleValueMode:"weight"|"price"; scaleValueDecimals:string; isCopy?:boolean };
const PROFILE_KEY = "rrr.print-profile.v1";
const DEFAULT_PROFILE:PrintProfile = {receiptPrinter:"",a4Printer:"",labelPrinter:"",kitchenPrinter:"",paper:"80",copies:"1",marginTop:"2",marginBottom:"2",marginLeft:"2",marginRight:"2",autoPrint:true,preview:false,shopName:"",address:"",phone:"",taxNumber:"",footer:"شكرًا لتعاملكم معنا",returnPolicy:"",qrFooterContent:"",fontFamily:"Arial",fontSize:"12",rtl:true,qrFooter:false,drawerAuto:false,drawerManual:true,autoCut:true,labelSize:"40x25",labelWidth:"40",labelHeight:"25",labelExpiry:false,labelExpiryDate:"",scaleBarcodeEnabled:false,scaleBarcodePrefix:"20",scaleItemCodeLength:"5",scaleValueLength:"5",scaleValueMode:"weight",scaleValueDecimals:"3"};
function printerState(status=0) { const v=Number(status)||0; if(v&16)return "الورق خلص"; if(v&8)return "انحشار ورق"; if(v&128)return "غير متصلة"; if(v&2)return "خطأ"; if(v&1)return "متوقفة مؤقتًا"; if(v&4194304)return "الغطاء مفتوح"; return "متصلة"; }
type Bridge = {
  offlineOnly?: boolean;
  getPrinters?: () => Promise<PrinterInfo[]>;
  printCurrentPage?: (options?: { printerName?: string; silent?: boolean; purpose?: string; settings?: PrintProfile }) => Promise<{ ok: boolean; error?: string; code?: string; queued?: boolean; jobId?: string }>;
  printPdf?: (payload: { printerName?: string; dataBase64: string; paperSize?: string | { width: number; height: number }; loadTimeoutMs?: number; purpose?: string; settings?: PrintProfile }) => Promise<{ ok: boolean; error?: string; code?: string; pageWidthMicrons?: number; pageHeightMicrons?: number }>;
  saveCurrentPagePdf?: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string }>;
  printRaw?: (payload: { printerName?: string; dataBase64: string }) => Promise<{ ok: boolean; error?: string }>;
  openCashDrawer?: (payload: { printerName?: string; pin?: 0 | 1; onTime?: number; offTime?: number }) => Promise<{ ok: boolean; error?: string; code?: string }>;
  getPrintQueue?: () => Promise<{ pending: Array<{id:string;printerName:string;purpose:string;queuedAt:string;attempts:number;lastError:string}>; recent: Array<Record<string,unknown>> }>;
  retryPrintJob?: (jobId:string) => Promise<{ok:boolean;error?:string}>;
  removePrintJob?: (jobId:string) => Promise<{ok:boolean;error?:string}>;
  getAppVersion?: () => Promise<string>;
  getScaleStatus?: () => Promise<{ type?: string; port?: string; raw?: string }>;
  getLogs?: () => Promise<DesktopLogEntry[]>;
  onLog?: (callback: (entry: DesktopLogEntry) => void) => () => void;
  onError?: (callback: (entry: DesktopLogEntry) => void) => () => void;
  onScale?: (callback: (entry: { type?: string; port?: string; baudRate?: number; raw?: string }) => void) => () => void;
};

function api(): Bridge | undefined {
  return (window as Window & { rrrDesktop?: Bridge }).rrrDesktop;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return window.btoa(binary);
}


function QzTrayWebSettings() {
  const [printers, setPrinters] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("نسخة الويب تتصل بالطابعات عبر QZ Tray المثبت محليًا على Windows.");
  const [status, setStatus] = useState("");
  const [queue, setQueue] = useState<{ pending: Array<{id:string;printerName:string;purpose:string;queuedAt:string;attempts:number;lastError:string}>; recent: Array<Record<string,unknown>> }>({ pending: [], recent: [] });
  const [profile, setProfile] = useState(() => getPrintProfile());
  const [lastPrinterCheck, setLastPrinterCheck] = useState("");
  useEffect(() => {
    const updateQueue = async () => {
      try { const { getWebPrintQueue, startWebQueueMonitor } = await import("@/lib/qz-web-print"); setQueue(getWebPrintQueue()); startWebQueueMonitor(); } catch {}
    };
    const onStatus = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail || {};
      setConnected(Boolean(detail.connected)); setStatus(String(detail.message || detail.statusText || ""));
    };
    const onQueue = () => { void updateQueue(); };
    window.addEventListener("rrr:qz-status", onStatus);
    window.addEventListener("rrr:qz-queue-update", onQueue);
    void updateQueue();
    return () => {
      window.removeEventListener("rrr:qz-status", onStatus);
      window.removeEventListener("rrr:qz-queue-update", onQueue);
    };
  }, []);
  function saveProfile<K extends keyof typeof profile>(key: K, value: (typeof profile)[K]) {
    const next = { ...profile, [key]: value }; setProfile(next);
    try { window.localStorage.setItem("rrr.print-profile.v1", JSON.stringify(next)); setMessage("تم حفظ ربط طابعات الويب على هذا المتصفح."); }
    catch { setMessage("تعذر حفظ إعدادات الطباعة على هذا المتصفح."); }
  }
  async function connect() {
    setBusy(true); setMessage("جارٍ الاتصال بـ QZ Tray وفحص الطابعات...");
    try {
      const { connectQzTray } = await import("@/lib/qz-web-print");
      const result = await connectQzTray();
      setPrinters(result.printers || []); setConnected(result.connected); setLastPrinterCheck(new Date().toLocaleTimeString());
      setMessage(result.connected ? "تم الاتصال. اختر طابعة مستقلة لكل نوع مستند واحفظ الإعدادات." : (result.error || "تعذر الاتصال بـ QZ Tray."));
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر الاتصال بـ QZ Tray."); }
    finally { setBusy(false); }
  }
  async function retry(jobId: string) {
    const { retryWebPrintJob, getWebPrintQueue } = await import("@/lib/qz-web-print");
    retryWebPrintJob(jobId); setQueue(getWebPrintQueue());
  }
  async function remove(jobId: string) {
    const { removeWebPrintJob, getWebPrintQueue } = await import("@/lib/qz-web-print");
    removeWebPrintJob(jobId); setQueue(getWebPrintQueue());
  }
  return <section dir="rtl" style={{display:"grid",gap:14,color:"#273449"}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",alignItems:"center"}}>
      <div><b>الطباعة المباشرة من الويب</b><div style={{fontSize:12,color:"#667085",marginTop:4}}>تتطلب تثبيت QZ Tray على جهاز Windows وشهادة توقيع موثوقة على الخادم.</div></div>
      <span style={{padding:"6px 10px",borderRadius:18,background:connected?"#eaf7ef":"#fff4e5",color:connected?"#176b3a":"#8a4b08",fontSize:12}}>{connected?"متصل بـ QZ Tray":"غير متصل"}</span>
    </div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" disabled={busy} onClick={()=>void connect()} style={{border:0,borderRadius:8,background:"#3b3396",color:"#fff",padding:"10px 14px",cursor:"pointer"}}>{busy?"جارٍ الاتصال...":"اتصال / تحديث الطابعات"}</button>
      <a href="https://qz.io/download/?os=windows" target="_blank" rel="noreferrer" style={{borderRadius:8,background:"#eef2ff",color:"#37308e",padding:"10px 14px",textDecoration:"none"}}>تحميل QZ Tray الرسمي</a>
    </div>
    <small style={{color:"#667085"}}>آخر فحص: {lastPrinterCheck || "لم يبدأ بعد"}{status ? " · " + status : ""}</small>
    <div style={{display:"grid",gap:9}}>
      {([
        ["receiptPrinter","طابعة إيصالات البيع"],["a4Printer","طابعة الفواتير ومستندات A4"],
        ["labelPrinter","طابعة ملصقات الباركود"],["kitchenPrinter","طابعة المطبخ"]
      ] as Array<[keyof typeof profile,string]>).map(([key,label])=><label key={key} style={{display:"grid",gap:5}}>{label}
        <select value={String(profile[key]||"")} onChange={event=>saveProfile(key,event.target.value)} disabled={!connected} style={{width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:8,background:"#fff"}}>
          <option value="">اختر الطابعة المحددة</option>{printers.map(name=><option key={name} value={name}>{name}</option>)}
        </select>
      </label>)}
    </div>
    <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:9}}>
      <b>إعدادات إخراج الطباعة من الويب</b>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
        <label>نوع الورق<select value={String(profile.paper||"80")} onChange={e=>saveProfile("paper",e.target.value as "58"|"80"|"A4")} style={{padding:8,border:"1px solid #cbd5e1",borderRadius:7}}><option value="58">58 مم</option><option value="80">80 مم</option><option value="A4">A4</option></select></label>
        <label>عدد النسخ<input type="number" min="1" max="10" value={String(profile.copies||"1")} onChange={e=>saveProfile("copies",e.target.value)} style={{padding:8,border:"1px solid #cbd5e1",borderRadius:7}}/></label>
        <label>الخط<select value={String(profile.fontFamily||"Arial")} onChange={e=>saveProfile("fontFamily",e.target.value)} style={{padding:8,border:"1px solid #cbd5e1",borderRadius:7}}><option>Arial</option><option>Tahoma</option><option>Segoe UI</option></select></label>
        <label>حجم الخط<input type="number" min="8" max="24" value={String(profile.fontSize||"12")} onChange={e=>saveProfile("fontSize",e.target.value)} style={{padding:8,border:"1px solid #cbd5e1",borderRadius:7}}/></label>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6}}>
        {([["marginTop","أعلى"],["marginBottom","أسفل"],["marginRight","يمين"],["marginLeft","يسار"]] as Array<["marginTop"|"marginBottom"|"marginRight"|"marginLeft",string]>).map(([key,label])=><label key={key} style={{fontSize:12}}>{label}<input type="number" min="0" max="30" value={String(profile[key]??"2")} onChange={e=>saveProfile(key,e.target.value)} style={{width:"100%",padding:6,border:"1px solid #cbd5e1",borderRadius:6}}/></label>)}
      </div>
      {([
        ["autoPrint","طباعة تلقائية بعد حفظ العملية"],
        ["preview","معاينة قبل الطباعة"],
        ["rtl","اتجاه عربي من اليمين لليسار"],
        ["autoCut","قص تلقائي للإيصال عند دعم الطابعة"],
        ["drawerAuto","فتح درج النقدية مع الدفع النقدي"],
        ["drawerManual","السماح بفتح الدرج يدويًا"],
        ["qrFooter","إظهار QR في تذييل الإيصال"]
      ] as Array<["autoPrint"|"preview"|"rtl"|"autoCut"|"drawerAuto"|"drawerManual"|"qrFooter",string]>).map(([key,label])=><label key={key} style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={Boolean(profile[key])} onChange={e=>saveProfile(key,e.target.checked)}/>{label}</label>)}
      <b>بيانات الترويسة والتذييل</b>
      {([
        ["shopName","اسم المحل"],["address","العنوان"],["phone","رقم الهاتف"],["taxNumber","الرقم الضريبي"],["footer","رسالة التذييل"],["returnPolicy","سياسة الاسترجاع"]
      ] as Array<["shopName"|"address"|"phone"|"taxNumber"|"footer"|"returnPolicy",string]>).map(([key,label])=><label key={key}>{label}<input value={String(profile[key]||"")} onChange={e=>saveProfile(key,e.target.value)} style={{width:"100%",padding:8,border:"1px solid #cbd5e1",borderRadius:7}}/></label>)}
      <b>مقاس الملصق</b>
      <label>المقاس<select value={String(profile.labelSize||"40x25")} onChange={e=>saveProfile("labelSize",e.target.value as "38x25"|"40x25"|"50x25"|"custom")} style={{padding:8,border:"1px solid #cbd5e1",borderRadius:7}}><option value="38x25">38 × 25 مم</option><option value="40x25">40 × 25 مم</option><option value="50x25">50 × 25 مم</option><option value="custom">مخصص</option></select></label>
      {profile.labelSize==="custom" && <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}><label>العرض (مم)<input type="number" min="10" max="200" value={String(profile.labelWidth||"40")} onChange={e=>saveProfile("labelWidth",e.target.value)}/></label><label>الارتفاع (مم)<input type="number" min="10" max="200" value={String(profile.labelHeight||"25")} onChange={e=>saveProfile("labelHeight",e.target.value)}/></label></div>}
      <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={Boolean(profile.labelExpiry)} onChange={e=>saveProfile("labelExpiry",e.target.checked)}/>إظهار تاريخ الصلاحية على الملصقات</label>
      <b>باركود الميزان</b>
      <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={Boolean(profile.scaleBarcodeEnabled)} onChange={e=>saveProfile("scaleBarcodeEnabled",e.target.checked)}/>تفعيل قراءة باركود الوزن/السعر</label>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
        <label>البادئة<input value={String(profile.scaleBarcodePrefix||"20")} onChange={e=>saveProfile("scaleBarcodePrefix",e.target.value.replace(/[^0-9]/g,"").slice(0,4))}/></label>
        <label>طول كود الصنف<input type="number" min="1" max="8" value={String(profile.scaleItemCodeLength||"5")} onChange={e=>saveProfile("scaleItemCodeLength",e.target.value)}/></label>
        <label>طول الوزن/السعر<input type="number" min="1" max="8" value={String(profile.scaleValueLength||"5")} onChange={e=>saveProfile("scaleValueLength",e.target.value)}/></label>
        <label>الخانات العشرية<input type="number" min="0" max="5" value={String(profile.scaleValueDecimals??"3")} onChange={e=>saveProfile("scaleValueDecimals",e.target.value)}/></label>
        <label>المحتوى<select value={String(profile.scaleValueMode||"weight")} onChange={e=>saveProfile("scaleValueMode",e.target.value as "weight"|"price")}><option value="weight">وزن بالكيلو</option><option value="price">إجمالي السعر</option></select></label>
      </div>
      <small style={{color:"#667085",lineHeight:1.7}}>صيغة باركود الميزان قابلة للضبط: بادئة + كود الصنف + وزن أو سعر + رقم تحقق EAN‑13.</small>
    </div>
    <div style={{borderTop:"1px solid #e5eaf1",paddingTop:12,display:"grid",gap:8}}>
      <b>قائمة انتظار الويب ({queue.pending.length})</b>
      {!queue.pending.length && <small style={{color:"#667085"}}>لا توجد مهام معلقة.</small>}
      {queue.pending.map(job=><div key={job.id} style={{border:"1px solid #e5eaf1",borderRadius:8,padding:10,display:"grid",gap:6}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{job.printerName}</b><small>{job.purpose} · {job.attempts} محاولات</small></div>
        {job.lastError && <small style={{color:"#a33"}}>{job.lastError}</small>}
        <div style={{display:"flex",gap:8}}>
          <button type="button" onClick={()=>void retry(job.id)} style={{border:0,borderRadius:7,padding:"7px 10px",background:"#eef2ff",color:"#37308e"}}>إعادة المحاولة</button>
          <button type="button" onClick={()=>void remove(job.id)} style={{border:0,borderRadius:7,padding:"7px 10px",background:"#fff1f0",color:"#a33"}}>حذف المهمة</button>
        </div>
      </div>)}
    </div>
    <div style={{padding:10,background:"#f7f8fa",borderRadius:8,lineHeight:1.8,fontSize:12}}>
      عند فصل الطابعة تبقى المهمة محفوظة في هذا المتصفح وتُعاد المحاولة. لن يستبدل النظام الطابعة المحددة تلقائيًا. شهادة التوقيع ليست مضمنة في الكود؛ يجب إضافة شهادة المؤسسة والمفتاح الخاص إلى إعدادات الخادم.
    </div>
    {message && <p role="status" style={{margin:0,padding:10,background:"#f2f6fb",borderRadius:8,lineHeight:1.7}}>{message}</p>}
  </section>;
}

export default function DesktopPrinterSettings({ posDevices = [] }: { posDevices?: PosDevice[] }) {
  const [desktop, setDesktop] = useState(false);
  const [open, setOpen] = useState(false);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState("");
  const [logs, setLogs] = useState<DesktopLogEntry[]>([]);
  const [printQueue, setPrintQueue] = useState<{pending:Array<{id:string;printerName:string;purpose:string;queuedAt:string;attempts:number;lastError:string}>;recent:Array<Record<string,unknown>>}>({pending:[],recent:[]});
  const [devicePrinters, setDevicePrinters] = useState<Record<string, string>>({});
  const [pdfPaperSize, setPdfPaperSize] = useState("auto");
  const [customWidth, setCustomWidth] = useState("80000");
  const [customHeight, setCustomHeight] = useState("297000");
  const [loadTimeoutMs, setLoadTimeoutMs] = useState("20000");
  const [profile, setProfile] = useState<PrintProfile>(DEFAULT_PROFILE);
  const [lastPrinterCheck, setLastPrinterCheck] = useState("");
  const [scaleStatus, setScaleStatus] = useState<{ connected: boolean; port: string; weight: string }>({ connected: false, port: "", weight: "" });
  const [labelName, setLabelName] = useState("");
  const [labelCode, setLabelCode] = useState("");
  const [labelPrice, setLabelPrice] = useState("");

  useEffect(() => {
    try { const saved = JSON.parse(window.localStorage.getItem("rrr.pos-printer-map.v1") || "{}"); if (saved && typeof saved === "object" && !Array.isArray(saved)) setDevicePrinters(saved); } catch { setDevicePrinters({}); }
    try { const saved = JSON.parse(window.localStorage.getItem(PROFILE_KEY) || "null"); if (saved && typeof saved === "object") setProfile({ ...DEFAULT_PROFILE, ...saved }); } catch { setProfile(DEFAULT_PROFILE); }
    const bridge = api();
    const available = Boolean(bridge?.getPrinters);
    setDesktop(available);
    if (!bridge || !available) return;

    let active = true;
    const append = (entry: DesktopLogEntry) => {
      if (!active) return;
      setLogs((current) => [...current, entry].slice(-12));
    };
    const unsubscribeLog = bridge.onLog?.(append);
    const unsubscribeError = bridge.onError?.(append);
    const unsubscribeScale = bridge.onScale?.((entry) => {
      if (!active) return;
      if (entry.type === "connected") setScaleStatus((current) => ({ ...current, connected: true, port: String(entry.port || "") }));
      else if (entry.type === "disconnected") setScaleStatus({ connected: false, port: "", weight: "" });
      else if (entry.type === "data") setScaleStatus((current) => ({ ...current, connected: true, port: String(entry.port || current.port), weight: String(entry.raw || current.weight) }));
    });
    void bridge.getScaleStatus?.().then((entry) => {
      if (!active || !entry) return;
      if (entry.type === "connected") setScaleStatus((current) => ({ ...current, connected: true, port: String(entry.port || "") }));
      else if (entry.type === "disconnected") setScaleStatus({ connected: false, port: "", weight: "" });
      else if (entry.type === "data") setScaleStatus((current) => ({ ...current, connected: true, port: String(entry.port || current.port), weight: String(entry.raw || current.weight) }));
    }).catch(() => undefined);

    void bridge.getAppVersion?.().then((value) => {
      if (active) setVersion(String(value || ""));
    }).catch(() => undefined);
    void bridge.getLogs?.().then((items) => {
      if (active && Array.isArray(items)) {
        setLogs((current) => [...items, ...current].slice(-12));
      }
    }).catch(() => undefined);

    // Windows should populate its native printer list as soon as this screen mounts.
    void bridge.getPrintQueue?.().then((queue) => { if (active && queue) setPrintQueue(queue); }).catch(() => undefined);
    void refresh();

    return () => {
      active = false;
      unsubscribeLog?.();
      unsubscribeError?.();
      unsubscribeScale?.();
    };
  }, []);

  function updateProfile<K extends keyof PrintProfile>(key: K, value: PrintProfile[K]) {
    const next = { ...profile, [key]: value }; setProfile(next);
    try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); setMessage("تم حفظ إعدادات الطباعة على هذا الكمبيوتر."); }
    catch { setMessage("تعذر حفظ إعدادات الطباعة محليًا."); }
  }

  function bindDevicePrinter(deviceId: string, printerName: string) {
    const next = { ...devicePrinters };
    if (printerName) next[deviceId] = printerName; else delete next[deviceId];
    setDevicePrinters(next);
    try { window.localStorage.setItem("rrr.pos-printer-map.v1", JSON.stringify(next)); setMessage("تم حفظ ربط الطابعة بهذا الجهاز على الكمبيوتر الحالي."); }
    catch { setMessage("تعذر حفظ ربط الطابعة على هذا الكمبيوتر."); }
  }

  async function printPage() {
    const bridge = api();
    if (!bridge?.printCurrentPage) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await bridge.printCurrentPage({ printerName: selected, silent: true });
      setMessage(result.ok ? "تم إرسال الصفحة إلى الطابعة." : (result.error || "تعذرت الطباعة.") + (result.code ? " · " + result.code : ""));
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
      const preferred = items.find((item) => item.name === saved);
      const windowsDefault = items.find((item) => item.isDefault);
      const detected = preferred || windowsDefault || items[0];
      setSelected(detected?.name || "");
      if (detected?.name && saved !== detected.name) savePrinterName(detected.name);
      if (!items.length) setMessage("لا توجد طابعات مثبتة على هذا الكمبيوتر.");
      else if (detected) setMessage("تم اكتشاف الطابعة تلقائيًا: " + detected.displayName + (windowsDefault?.name === detected.name ? " · الطابعة الافتراضية في Windows" : ""));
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

  async function printPdfFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    const bridge = api();
    if (!file || !bridge?.printPdf) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setMessage("اختر ملف PDF فقط.");
      return;
    }
    if (file.size <= 0 || file.size > 20 * 1024 * 1024) {
      setMessage("حجم ملف PDF يجب ألا يتجاوز 20 ميجابايت.");
      return;
    }
    const width = Number(customWidth);
    const height = Number(customHeight);
    if (pdfPaperSize === "custom" &&
        (!Number.isInteger(width) || !Number.isInteger(height) || width < 1000 || height < 1000 || width > 2000000 || height > 2000000)) {
      setMessage("أبعاد الورق المخصصة يجب أن تكون أرقامًا صحيحة بالميكرون بين 1000 و2000000.");
      return;
    }
    const timeout = Number(loadTimeoutMs);
    if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 60000) {
      setMessage("مهلة تحميل PDF يجب أن تكون من 1000 إلى 60000 مللي ثانية.");
      return;
    }
    setBusy(true);
    setMessage("جارٍ فحص أبعاد PDF وإرساله للطابعة...");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await bridge.printPdf({
        printerName: selected,
        dataBase64: base64(bytes),
        paperSize: pdfPaperSize === "custom" ? { width, height } : pdfPaperSize,
        loadTimeoutMs: timeout
      });
      setMessage(result.ok
        ? "تم إرسال ملف PDF للطابعة " + selected + " بمقاس " + Math.round(Number(result.pageWidthMicrons || 0) / 1000) + " × " + Math.round(Number(result.pageHeightMicrons || 0) / 1000) + " مم."
        : (result.error || "تعذرت طباعة ملف PDF.") + (result.code ? " · " + result.code : ""));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذرت طباعة ملف PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function testCashDrawerOn(printerName: string) {
    const bridge = api();
    if (!bridge?.openCashDrawer || !printerName) return;
    setBusy(true);
    setMessage("جارٍ إرسال نبضة فتح درج النقدية...");
    try {
      const result = await bridge.openCashDrawer({ printerName, pin: 0, onTime: 25, offTime: 250 });
      setMessage(result.ok
        ? "تم إرسال أمر فتح الدرج إلى " + printerName + ". إذا لم يفتح، فتحقق من توافق الطابعة والتوصيل."
        : (result.error || "تعذر إرسال أمر فتح الدرج.") + (result.code ? " · " + result.code : ""));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر إرسال أمر فتح الدرج.");
    } finally {
      setBusy(false);
    }
  }

  async function testCashDrawer() { await testCashDrawerOn(selected); }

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

  if (!desktop) return <section dir="rtl" style={{display:"grid",gap:10,padding:18,border:"1px solid #fecaca",borderRadius:12,background:"#fff7f7",color:"#7f1d1d"}}>
    <b>خدمات أجهزة Windows غير متاحة</b>
    <p style={{margin:0,lineHeight:1.8}}>لم يتم تحميل جسر الأجهزة المحلية. أعد تشغيل برنامج Windows؛ وإذا استمرت الرسالة فهذه مشكلة في تشغيل مكوّن سطح المكتب وليست إعدادات طابعة الويب.</p>
  </section>;

  return <>
    <button type="button" className="sync-button" onClick={() => { setOpen(true); void refresh(); }}>الطابعات والطباعة</button>
    {open && <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "#0b1c32a8", display: "grid", placeItems: "center", padding: 18 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="desktop-printer-title" dir="rtl" style={{ width: "min(560px, 100%)", maxHeight: "88vh", overflow: "auto", background: "#fff", color: "#10213f", borderRadius: 16, padding: 22, boxShadow: "0 24px 80px #0003", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <h2 id="desktop-printer-title" style={{ margin: 0 }}>إعدادات الطابعات</h2>
            <small style={{ color: "#667085" }}>نسخة Windows المحلية · {version ? "الإصدار " + version : "قراءة الإصدار..."} · فحص تلقائي كل 8 ثوانٍ</small>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" style={{ border: 0, background: "#eef2f7", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ display: "grid", gap: 7 }}>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:9}}>
            <div style={{padding:12,borderRadius:10,border:"1px solid #e5eaf1",background:printers.length && printerState(printers.find((item)=>item.name===selected)?.status)==="متصلة"?"#f0fdf4":"#fff7ed"}}>
              <b style={{display:"block",fontSize:13}}>حالة الطابعة</b>
              <span style={{fontSize:13,color:printers.length && printerState(printers.find((item)=>item.name===selected)?.status)==="متصلة"?"#166534":"#9a3412"}}>{printers.length ? (printers.find((item)=>item.name===selected)?.displayName || "تم اكتشاف طابعة") + " · " + printerState(printers.find((item)=>item.name===selected)?.status) : "لا توجد طابعة مكتشفة"}</span>
            </div>
            <div style={{padding:12,borderRadius:10,border:"1px solid #e5eaf1",background:scaleStatus.connected?"#f0fdf4":"#f8fafc"}}>
              <b style={{display:"block",fontSize:13}}>حالة الميزان</b>
              <span style={{fontSize:13,color:scaleStatus.connected?"#166534":"#64748b"}}>{scaleStatus.connected ? "متصل · " + scaleStatus.port : "غير متصل · جاري البحث تلقائيًا"}</span>
              {scaleStatus.weight && <small style={{display:"block",marginTop:5}}>آخر قراءة: {scaleStatus.weight}</small>}
            </div>
          </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:8}}>
          <b>قائمة انتظار الطباعة ({printQueue.pending.length})</b>
          <small style={{color:"#667085"}}>المهام محفوظة على هذا الكمبيوتر وتُعاد محاولتها تلقائيًا دون تغيير الطابعة المحددة.</small>
          {!printQueue.pending.length && <small style={{color:"#667085"}}>لا توجد مهام معلقة.</small>}
          {printQueue.pending.map(job=><div key={job.id} style={{border:"1px solid #e5eaf1",borderRadius:8,padding:9,display:"grid",gap:5}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{job.printerName}</b><small>{job.purpose} · محاولات: {job.attempts}</small></div>
            {job.lastError && <small style={{color:"#a33"}}>{job.lastError}</small>}
            <div style={{display:"flex",gap:7}}>
              <button type="button" onClick={()=>void api()?.retryPrintJob?.(job.id).then(()=>api()?.getPrintQueue?.().then(setPrintQueue))} style={{border:0,borderRadius:7,padding:"6px 10px",background:"#eef2ff",color:"#37308e"}}>إعادة المحاولة</button>
              <button type="button" onClick={()=>void api()?.removePrintJob?.(job.id).then(()=>api()?.getPrintQueue?.().then(setPrintQueue))} style={{border:0,borderRadius:7,padding:"6px 10px",background:"#fff1f0",color:"#a33"}}>حذف المهمة</button>
            </div>
          </div>)}
        </div>
          <label htmlFor="rrr-printer-select">الطابعة الافتراضية للمستندات</label>
          <select id="rrr-printer-select" value={selected} onChange={(event) => { setSelected(event.target.value); savePrinterName(event.target.value); }} style={{ width: "100%", padding: 12, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
            <option value="">{printers.length ? "اختر الطابعة يدويًا" : "لا توجد طابعات"}</option>
            {printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName} · {printerState(printer.status)}{printer.isDefault ? " · الافتراضية في Windows" : ""}</option>)}
          </select>
          <button type="button" disabled={busy} onClick={() => void refresh()} style={{ justifySelf: "start", border: 0, background: "transparent", color: "#245a86", cursor: "pointer" }}>تحديث قائمة الطابعات</button>
        </div>
        {posDevices.filter((device) => device.active !== false).length > 0 && <div style={{ display: "grid", gap: 9, borderTop: "1px solid #e5eaf1", paddingTop: 13 }}>
          <b>ربط طابعة بكل جهاز نقاط بيع</b>
          <small style={{ color: "#667085", lineHeight: 1.7 }}>يُحفظ الربط محليًا على هذا الكمبيوتر؛ اختر الطابعة التي يتصل بها درج كل جهاز. كرر الإعداد على كل كمبيوتر POS.</small>
          {posDevices.filter((device) => device.active !== false).map((device) => <label key={device.id} style={{ display: "grid", gap: 5 }}>
            <span>{device.name}</span>
            <select value={devicePrinters[device.id] || ""} onChange={(event) => bindDevicePrinter(device.id, event.target.value)} disabled={busy} style={{ width: "100%", padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
              <option value="">غير مربوط</option>
              {printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName}</option>)}
            </select>
            <button type="button" disabled={busy || !devicePrinters[device.id]} onClick={() => void testCashDrawerOn(devicePrinters[device.id] || "")} style={{ justifySelf: "start", border: 0, borderRadius: 8, background: "#fff1d6", color: "#7a4b00", padding: "7px 11px", cursor: "pointer" }}>اختبار درج هذا الجهاز</button>
          </label>)}
        </div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div style={{ borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:9 }}>
          <b>حالة الطابعات والاتصال</b><small style={{color:"#667085"}}>آخر فحص: {lastPrinterCheck || "جارٍ الفحص"} · تتم إعادة المحاولة تلقائيًا كل 8 ثوانٍ. لا يتم التحويل لطابعة أخرى تلقائيًا.</small>
          {printers.map(printer=><div key={printer.name} style={{display:"flex",justifyContent:"space-between",padding:8,background:"#f7f8fa",borderRadius:7,fontSize:12}}><span>{printer.displayName}</span><b style={{color:printerState(printer.status)==="متصلة"?"#176b3a":"#a33"}}>{printerState(printer.status)}</b></div>)}
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:9}}>
          <b>توزيع الطابعات حسب الاستخدام</b><small style={{color:"#667085"}}>يُحفظ الاختيار محليًا على هذا الجهاز.</small>
          {([["receiptPrinter","إيصالات البيع"],["a4Printer","فواتير ومستندات A4"],["labelPrinter","ملصقات الباركود"],["kitchenPrinter","طلبات المطبخ"]] as Array<[keyof PrintProfile,string]>).map(([key,label])=><label key={key} style={{display:"grid",gap:4}}>{label}<select value={String(profile[key]||"")} onChange={e=>updateProfile(key,e.target.value)} style={{padding:9,border:"1px solid #cbd5e1",borderRadius:8}}><option value="">استخدم الطابعة الافتراضية</option>{printers.map(p=><option key={p.name} value={p.name}>{p.displayName}</option>)}</select></label>)}
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:9}}>
          <b>الورق والتشغيل والخط</b>
          <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
            <label>الورق<select value={profile.paper} onChange={e=>updateProfile("paper",e.target.value as PrintProfile["paper"])}><option value="58">58 مم</option><option value="80">80 مم</option><option value="A4">A4</option></select></label>
            <label>عدد النسخ<input type="number" min="1" max="10" value={profile.copies} onChange={e=>updateProfile("copies",e.target.value)}/></label>
            <label>نوع الخط<select value={profile.fontFamily} onChange={e=>updateProfile("fontFamily",e.target.value)}><option>Arial</option><option>Tahoma</option><option>Segoe UI</option></select></label>
            <label>حجم الخط<input type="number" min="8" max="24" value={profile.fontSize} onChange={e=>updateProfile("fontSize",e.target.value)}/></label>
          </div>
 
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6}}>
            {([["marginTop","هامش أعلى"],["marginBottom","هامش أسفل"],["marginRight","هامش يمين"],["marginLeft","هامش يسار"]] as Array<[keyof PrintProfile,string]>).map(([key,label])=><label key={key} style={{display:"grid",gap:4,fontSize:12}}>{label} (مم)<input type="number" min="0" max="30" value={String(profile[key]||"0")} onChange={e=>updateProfile(key,e.target.value)}/></label>)}
          </div>
         {([["autoPrint","طباعة تلقائية بعد الحفظ"],["preview","معاينة قبل الطباعة"],["rtl","طباعة عربية من اليمين"],["autoCut","قص تلقائي إذا كانت الطابعة تدعمه"],["drawerAuto","فتح الدرج مع الدفع النقدي"],["drawerManual","السماح بفتح الدرج يدويًا"],["qrFooter","إظهار QR في تذييل الإيصال"]] as Array<[keyof PrintProfile,string]>).map(([key,label])=><label key={key} style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={Boolean(profile[key])} onChange={e=>updateProfile(key,e.target.checked)}/>{label}</label>)}
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:8}}>
          <b>ترويسة وتذييل الإيصال</b>
          {([["shopName","اسم المحل"],["address","العنوان"],["phone","التليفون"],["taxNumber","الرقم الضريبي"]] as Array<[keyof PrintProfile,string]>).map(([key,label])=><label key={key}>{label}<input value={String(profile[key]||"")} onChange={e=>updateProfile(key,e.target.value)}/></label>)}
          <label>رسالة التذييل<input value={profile.footer} onChange={e=>updateProfile("footer",e.target.value)}/></label>
          <label>سياسة الاسترجاع<textarea rows={2} value={profile.returnPolicy} onChange={e=>updateProfile("returnPolicy",e.target.value)}/></label><label>محتوى QR أو الرابط<input value={profile.qrFooterContent} onChange={e=>updateProfile("qrFooterContent",e.target.value)} placeholder="رابط الموقع أو نص/مرجع الفاتورة"/></label>
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:8}}>
          <b>ملصقات الباركود</b>
          <label>المقاس<select value={profile.labelSize} onChange={e=>updateProfile("labelSize",e.target.value as PrintProfile["labelSize"])}><option value="38x25">38 × 25 مم</option><option value="40x25">40 × 25 مم</option><option value="50x25">50 × 25 مم</option><option value="custom">مخصص</option></select></label>
          {profile.labelSize==="custom"&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}><label>العرض<input type="number" min="10" max="200" value={profile.labelWidth} onChange={e=>updateProfile("labelWidth",e.target.value)}/></label><label>الارتفاع<input type="number" min="10" max="200" value={profile.labelHeight} onChange={e=>updateProfile("labelHeight",e.target.value)}/></label></div>}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}><label>اسم الصنف<input value={labelName} onChange={e=>setLabelName(e.target.value)}/></label><label>رقم الباركود<input value={labelCode} onChange={e=>setLabelCode(e.target.value)}/></label><label>السعر<input value={labelPrice} onChange={e=>setLabelPrice(e.target.value)}/></label></div>
          <div style={{padding:12,border:"1px dashed #98a2b3",borderRadius:8,textAlign:"center",background:"#fff",color:"#111"}}><b>{profile.shopName||"اسم المحل"}</b><div>{labelName||"اسم الصنف"}</div><strong>{labelPrice||"السعر"}</strong><code>{labelCode||"رقم الباركود"}</code></div>
          <small style={{color:"#667085"}}>معاينة الملصق تعرض اسم المنشأة والصنف والسعر والباركود وتاريخ الصلاحية عند إدخاله. اختَر طابعة الملصقات من توزيع الطابعات أعلاه.</small>
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:9}}>
          <b>باركود الميزان (الوزن أو السعر)</b>
          <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={profile.scaleBarcodeEnabled} onChange={e=>updateProfile("scaleBarcodeEnabled",e.target.checked)}/> تفعيل قراءة باركود الميزان</label>
          <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
            <label>بادئة الكود<input value={profile.scaleBarcodePrefix} onChange={e=>updateProfile("scaleBarcodePrefix",e.target.value.replace(/[^0-9]/g,"").slice(0,4))}/></label>
            <label>طول كود الصنف<input type="number" min="1" max="8" value={profile.scaleItemCodeLength} onChange={e=>updateProfile("scaleItemCodeLength",e.target.value)}/></label>
            <label>طول الوزن/السعر<input type="number" min="1" max="8" value={profile.scaleValueLength} onChange={e=>updateProfile("scaleValueLength",e.target.value)}/></label>
            <label>الخانات العشرية<input type="number" min="0" max="5" value={profile.scaleValueDecimals} onChange={e=>updateProfile("scaleValueDecimals",e.target.value)}/></label>
            <label>القيمة المضمنة<select value={profile.scaleValueMode} onChange={e=>updateProfile("scaleValueMode",e.target.value as "weight"|"price")}><option value="weight">وزن بالكيلو</option><option value="price">إجمالي السعر</option></select></label>
          </div>
          <small style={{color:"#667085",lineHeight:1.7}}>الصيغة: البادئة + كود الصنف + الوزن/السعر + رقم تحقق EAN‑13. مثال افتراضي: 20 + 5 أرقام كود صنف + 5 أرقام وزن + رقم التحقق. الكود يجب أن يطابق كود الصنف داخل المنتجات.</small>
        </div>
        <div style={{borderTop:"1px solid #e5eaf1",paddingTop:13,display:"grid",gap:5}}>
          <b>الطباعة من نسخة الويب</b><small style={{color:"#667085",lineHeight:1.7}}>تحتاج QZ Tray على Windows وشهادة توقيع موثوقة لتجنب طلب الموافقة المتكرر. لم تُضف شهادة غير موجودة أو مفاتيح توقيع تجريبية.</small>
        </div>
          <button type="button" disabled={busy || !selected} onClick={() => { savePrinterName(selected); setMessage("تم حفظ الطابعة المختارة على هذا الكمبيوتر."); }} style={{ border: 0, borderRadius: 8, background: "#173653", color: "#fff", padding: "10px 14px", cursor: "pointer" }}>حفظ الاختيار</button>
          <button type="button" disabled={busy || !selected} onClick={() => void printPage()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>طباعة صامتة للصفحة</button>
          <button type="button" disabled={busy} onClick={() => void savePdf()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>حفظ الصفحة PDF</button>
          <button type="button" disabled={busy || !selected} onClick={() => void rawTest()} style={{ border: 0, borderRadius: 8, background: "#e9eff6", color: "#173653", padding: "10px 14px", cursor: "pointer" }}>اختبار طباعة RAW</button>
          <button type="button" disabled={busy || !selected} onClick={() => void testCashDrawer()} style={{ border: 0, borderRadius: 8, background: "#fff1d6", color: "#7a4b00", padding: "10px 14px", cursor: "pointer" }}>اختبار فتح درج النقدية</button>
        </div>
        <div style={{ display: "grid", gap: 7, borderTop: "1px solid #e5eaf1", paddingTop: 13 }}>
          <b>طباعة ملف PDF مباشر</b>
          <small style={{ color: "#667085", lineHeight: 1.7 }}>اختر ملف PDF من الجهاز. يتم فحص مقاس الصفحة الأولى تلقائيًا ثم إرسال الملف للطابعة المحددة دون فتح نافذة طباعة Windows.</small>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 8 }}>
            <label style={{ display: "grid", gap: 5 }}>مقاس الورق
              <select value={pdfPaperSize} onChange={(event) => setPdfPaperSize(event.target.value)} disabled={busy} style={{ width: "100%", padding: 9, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
                <option value="auto">تلقائي حسب PDF</option>
                <option value="A4">A4</option>
                <option value="LETTER">LETTER</option>
                <option value="A3">A3</option>
                <option value="A5">A5</option>
                <option value="80MM">حراري 80 مم</option>
                <option value="58MM">حراري 58 مم</option>
                <option value="custom">مقاس مخصص</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5 }}>مهلة تحميل الملف (ms)
              <input type="number" min="1000" max="60000" step="1000" value={loadTimeoutMs} onChange={(event) => setLoadTimeoutMs(event.target.value)} disabled={busy} style={{ width: "100%", padding: 9, border: "1px solid #cbd5e1", borderRadius: 8 }} />
            </label>
          </div>
          {pdfPaperSize === "custom" && <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 8 }}>
            <label style={{ display: "grid", gap: 5 }}>العرض بالميكرون
              <input type="number" min="1000" max="2000000" value={customWidth} onChange={(event) => setCustomWidth(event.target.value)} disabled={busy} style={{ width: "100%", padding: 9, border: "1px solid #cbd5e1", borderRadius: 8 }} />
            </label>
            <label style={{ display: "grid", gap: 5 }}>الارتفاع بالميكرون
              <input type="number" min="1000" max="2000000" value={customHeight} onChange={(event) => setCustomHeight(event.target.value)} disabled={busy} style={{ width: "100%", padding: 9, border: "1px solid #cbd5e1", borderRadius: 8 }} />
            </label>
          </div>}
          <input type="file" accept="application/pdf,.pdf" disabled={busy || !selected} onChange={(event) => void printPdfFile(event)} />
        </div>
        <small style={{ color: "#667085", lineHeight: 1.8 }}>الطباعة الصامتة تستخدم تعريف Windows. وRAW مخصص للطابعات الحرارية المتوافقة؛ يجب أن تتوافق أوامر ESC/POS وترميز النص مع موديل الطابعة. اختبار فتح الدرج يرسل نبضة ESC/POS القياسية إلى درج موصل بمنفذ درج الطابعة؛ لا يعمل مع الأدراج المستقلة أو الطابعات غير الداعمة. الاختبار يدوي فقط ولا يفتح الدرج تلقائيًا عند البيع.</small>
        {message && <p role="status" style={{ margin: 0, padding: 10, background: "#f2f6fb", borderRadius: 8, lineHeight: 1.7 }}>{message}</p>}
        <div style={{ borderTop: "1px solid #e5eaf1", paddingTop: 12, display: "grid", gap: 7 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b>سجل التشغيل والأخطاء</b>
            <button type="button" disabled={busy} onClick={() => void api()?.getLogs?.().then((items) => setLogs((items || []).slice(-12)))} style={{ border: 0, background: "transparent", color: "#245a86", cursor: "pointer" }}>تحديث السجل</button>
          </div>
          <div aria-live="polite" style={{ display: "grid", gap: 6, maxHeight: 150, overflow: "auto" }}>
            {!logs.length && <small style={{ color: "#667085" }}>لا توجد أحداث مسجلة بعد.</small>}
            {logs.slice(-12).reverse().map((entry, index) => <div key={entry.at + entry.message + index} style={{ padding: 8, borderRadius: 7, background: entry.level === "error" ? "#fff1f0" : "#f5f7fa", color: entry.level === "error" ? "#9b1c1c" : "#344054", fontSize: 12, display: "grid", gap: 3 }}>
              <span><b>{entry.level === "error" ? "خطأ" : "سجل"}:</b> {entry.message}</span>
              <small dir="ltr" style={{ textAlign: "right", color: "#667085" }}>{entry.at}</small>
              {entry.details !== undefined && entry.details !== null && <code dir="ltr" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{typeof entry.details === "string" ? entry.details : JSON.stringify(entry.details)}</code>}
            </div>)}
          </div>
        </div>
      </section>
    </div>}
  </>;
}
