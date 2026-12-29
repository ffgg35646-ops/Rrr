"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type ScaleEvent = {
  type?: string;
  port?: string;
  baudRate?: number;
  parity?: string;
  dataBits?: number;
  stopBits?: number;
  raw?: string;
  rawHex?: string;
  byteCount?: number;
  weightText?: string;
  unit?: string;
  result?: string;
  dataReceived?: boolean;
  weightRecognized?: boolean;
  message?: string;
  timestamp?: string;
};
type Device = {
  name?: string;
  manufacturer?: string;
  pnpDeviceId?: string;
  deviceId?: string;
  pnpClass?: string;
  configManagerErrorCode?: number;
  status?: string;
  service?: string;
  classGuid?: string;
  hardwareIds?: string[];
  compatibleIds?: string[];
};
type SerialPortDevice = {
  name?: string;
  deviceId?: string;
  pnpDeviceId?: string;
  maxBaudRate?: number;
  status?: string;
};
type Diagnostics = {
  checkedAt: string;
  appVersion: string;
  platform: string;
  runtime: Record<string, string>;
  system: null | {
    windowsCaption?: string;
    windowsVersion?: string;
    windowsBuild?: string;
    windowsArchitecture?: string;
    windowsServicePack?: number;
    comPorts?: string[];
    serialPortApiAvailable?: boolean;
    devices?: Device[];
    serialPorts?: SerialPortDevice[];
  };
  systemError?: string | null;
  scale?: ScaleEvent;
  latestRawData?: ScaleEvent | null;
  latestWeightData?: ScaleEvent | null;
  recentEvents?: ScaleEvent[];
  scaleSettings: {
    baudRate: number;
    parity: string;
    dataBits: number;
    stopBits: number;
    format: string;
    encoding?: string;
    source?: string;
  };
  cableReference: {
    connector: string;
    pins: Record<string, string>;
    note: string;
  };
};
type Bridge = {
  getScaleDiagnostics: () => Promise<Diagnostics>;
  getScaleStatus: () => Promise<ScaleEvent>;
  exportScaleDiagnostics: (details: { model: string; cable: string; adapter: string }) => Promise<{ canceled: boolean; filePath?: string }>;
  onScale?: (callback: (event: ScaleEvent) => void) => () => void;
};
const getBridge = () => (window as Window & { rrrDesktop?: Bridge }).rrrDesktop;

function Field({ label, value }: { label: string; value: unknown }) {
  return (
    <div style={{ background: "var(--rrr-theme-bg, #f5f3fb)", borderRadius: 10, padding: "12px 14px", minWidth: 0 }}>
      <small style={{ display: "block", opacity: 0.7, marginBottom: 5 }}>{label}</small>
      <strong style={{ display: "block", overflowWrap: "anywhere", fontSize: 14 }}>
        {value === undefined || value === null || value === "" ? "غير متاح" : String(value)}
      </strong>
    </div>
  );
}

function eventLabelText(entry: ScaleEvent) {
  switch (entry.type) {
    case "scan": return "فحص منافذ الاتصال";
    case "port-open": return "فتح منفذ الاتصال";
    case "raw-data": return "استقبال بيانات خام";
    case "connected": return "تم الاتصال بالميزان";
    case "data": return "قراءة وزن جديدة";
    case "port-closed": return "إغلاق منفذ الاتصال";
    case "port-error": return "خطأ في الاتصال";
    case "disconnected": return "انقطاع الاتصال";
    default: return "تحديث حالة الاتصال";
  }
}

export default function ScaleDiagnosticsScreen() {
  const [report, setReport] = useState<Diagnostics | null>(null);
  const [event, setEvent] = useState<ScaleEvent>({ type: "disconnected" });
  const [events, setEvents] = useState<ScaleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [model, setModel] = useState("");
  const [cable, setCable] = useState("");
  const [adapter, setAdapter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const api = getBridge();
      if (!api) throw new Error("واجهة تشخيص Windows غير متاحة.");
      const [diagnostics, status] = await Promise.all([api.getScaleDiagnostics(), api.getScaleStatus()]);
      setReport(diagnostics);
      const history = diagnostics.recentEvents || [];
      setEvents(history);
      setEvent(history[history.length - 1] || diagnostics.latestRawData || status || diagnostics.scale || { type: "scan" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "تعذر تحميل بيانات التشخيص.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const unsubscribe = getBridge()?.onScale?.((nextEvent) => {
      setEvent(nextEvent);
      setEvents((previous) => [...previous, nextEvent].slice(-100));
    });
    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [load]);

  const status = useMemo(() => {
    if (event.type === "data" || event.type === "connected") {
      return {
        label: "الميزان متصل ويرسل قراءة وزن مفهومة",
        detail: "وصلت بيانات وطابقت صيغة الوزن التي يتعرف عليها البرنامج."
      };
    }
    if (event.type === "raw-data") {
      return {
        label: "المنفذ يستقبل بيانات، لكن صيغة الوزن غير معروفة",
        detail: "هذه أهم عينة لضبط بروتوكول الميزان. أرسل التقرير بما فيه النص الخام وHex."
      };
    }
    if (event.type === "port-open") {
      return {
        label: "تم فتح منفذ COM، ولم يثبت وصول بيانات الميزان بعد",
        detail: "فتح المنفذ يثبت إمكانية الوصول إليه فقط، ولا يثبت وحده أن الميزان متصل أو يرسل."
      };
    }
    if (event.type === "port-error") {
      return {
        label: "تعذر فتح منفذ COM",
        detail: event.message || "قد يكون المنفذ مستخدمًا من برنامج آخر أو أن تعريف المحول به مشكلة."
      };
    }
    if (event.type === "port-closed") {
      if (event.result === "weight-recognized") {
        return {
          label: "تم استقبال قراءة وزن معروفة من هذا المنفذ",
          detail: "الميزان أرسل بيانات مطابقة للصيغة الحالية أثناء آخر فحص."
        };
      }
      if (event.result === "data-received-unrecognized") {
        return {
          label: "وصلت بيانات عبر المنفذ لكن لم نتعرف على صيغة الوزن",
          detail: "تم الاحتفاظ بالبيانات الخام في التقرير حتى نحدد إعدادات وبروتوكول هذا الموديل."
        };
      }
      return {
        label: "تم فحص المنفذ ولم تصل بيانات",
        detail: "المنفذ فتح بنجاح، لكن لم تصل منه بيانات خلال فترة الفحص."
      };
    }
    if (event.type === "disconnected") {
      return {
        label: "لا تصل قراءة وزن حاليًا",
        detail: "آخر اتصال معروف توقف عن إرسال قراءات جديدة."
      };
    }
    if (event.type === "scan") {
      return {
        label: (event as ScaleEvent & { ports?: string[] }).ports?.length ? "تم العثور على منافذ COM" : "لا توجد منافذ COM ظاهرة",
        detail: "وجود منفذ COM وحده لا يعني أن الميزان متصل؛ راجع نتيجة فتح المنفذ ووصول البيانات."
      };
    }
    const ports = report?.system?.comPorts || [];
    return ports.length
      ? { label: "منافذ COM موجودة — لم يتم تأكيد اتصال الميزان", detail: "انتظر نتيجة فحص المنفذ أو أعد الفحص." }
      : { label: "لا توجد منافذ COM ظاهرة", detail: "تحقق من توصيل محول USB/Serial وتعريفه في Windows." };
  }, [event, report]);

  const latestRaw = [...events].reverse().find((entry) => entry.type === "raw-data") || (event.type === "raw-data" ? event : report?.latestRawData);
  const latestWeight = [...events].reverse().find((entry) => entry.type === "data") || report?.latestWeightData;
  const os = report?.system;
  const scaleDevices = (os?.devices || []).filter((device) =>
    /COM[0-9]+/i.test(device.name || "") || /USB|VID_|PID_|SERIAL/i.test(device.pnpDeviceId || "")
  );

  const exportReport = async () => {
    try {
      const result = await getBridge()?.exportScaleDiagnostics({ model, cable, adapter });
      if (result?.canceled) return;
      setMessage(result?.filePath ? "تم حفظ تقرير التشخيص ببيانات المنفذ والبيانات الخام وأجهزة USB/Serial." : "تعذر حفظ التقرير.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "تعذر تصدير التقرير.");
    }
  };

  const eventDescription = (entry: ScaleEvent) => {
    switch (entry.type) {
      case "scan": return "تم البحث عن منافذ الاتصال المتاحة.";
      case "port-open": return "تم فتح منفذ الاتصال وبدأ انتظار بيانات الميزان.";
      case "raw-data": return "وصلت بيانات من الجهاز، لكن صيغة الوزن تحتاج مراجعة.";
      case "connected": return "تم استقبال قراءة وزن والتعرف عليها بنجاح.";
      case "data": return "استقبل البرنامج قراءة وزن جديدة.";
      case "port-closed": return entry.result === "weight-recognized"
        ? "انتهى الفحص بعد استقبال قراءة وزن مفهومة."
        : entry.result === "data-received-unrecognized"
          ? "انتهى الفحص بعد استقبال بيانات تحتاج تحليلًا."
          : "انتهى فحص المنفذ دون استقبال بيانات.";
      case "port-error": return "تعذر فتح منفذ الاتصال.";
      case "disconnected": return "توقف استقبال قراءات جديدة من الميزان.";
      default: return "تم تسجيل تحديث في حالة الاتصال.";
    }
  };
  const sectionStyle = { background: "#fff", border: "1px solid #e6edf5", borderRadius: 16, padding: 18, minWidth: 0, boxShadow: "0 4px 18px rgba(15,23,42,.035)" } as const;
  const sectionTitle = { margin: "0 0 14px", fontSize: 16, fontWeight: 800, color: "#172b4d" } as const;
  const subtle = { color: "#64748b", lineHeight: 1.8, margin: "5px 0 0", fontSize: 13 } as const;
  const isConnected = event.type === "data" || event.type === "connected";
  const statusTone = isConnected ? "#15803d" : event.type === "port-error" ? "#b42318" : "#b7791f";
  const statusBackground = isConnected ? "#f0fdf4" : event.type === "port-error" ? "#fff5f5" : "#fffbeb";

  return (
    <div className="dashboard-content" dir="rtl" style={{ display: "grid", gap: 16, color: "#172b4d", maxWidth: 1180, margin: "0 auto", width: "100%" }}>
      <section style={{ ...sectionStyle, padding: 22, background: "linear-gradient(135deg,#ffffff 0%,#f2f9ff 100%)", borderColor: "#d8eaf8" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 13, minWidth: 0 }}>
            <div aria-hidden="true" style={{ width: 48, height: 48, flex: "0 0 48px", display: "grid", placeItems: "center", borderRadius: 14, background: "#e0f2fe", color: "#0369a1", fontSize: 25 }}>⚖</div>
            <div>
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 850 }}>قراءة الميزان وتشخيص الاتصال</h2>
              <p style={subtle}>متابعة حالة الجهاز وقراءات الوزن ومعلومات التوصيل في مكان واحد.</p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="erp-action secondary" type="button" onClick={() => void load()} disabled={loading}>
              {loading ? "جارٍ الفحص..." : "↻ إعادة فحص الجهاز"}
            </button>
            <button className="erp-action" type="button" onClick={() => void exportReport()}>تصدير تقرير التشخيص</button>
          </div>
        </div>
        {error && <div role="alert" style={{ marginTop: 14, padding: 11, borderRadius: 10, background: "#fff1f2", color: "#b42318" }}>{error}</div>}
        {message && <div role="status" style={{ marginTop: 14, padding: 11, borderRadius: 10, background: "#f0fdf4", color: "#166534" }}>{message}</div>}
      </section>

      <section style={{ ...sectionStyle, borderRight: "4px solid " + statusTone, background: statusBackground }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <span aria-hidden="true" style={{ width: 38, height: 38, flex: "0 0 38px", display: "grid", placeItems: "center", borderRadius: 12, background: "#ffffff", color: statusTone, fontSize: 20 }}>{isConnected ? "✓" : event.type === "port-error" ? "!" : "…"}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 850, color: statusTone }}>{loading && !report ? "جارٍ جمع بيانات الجهاز..." : status.label}</div>
            <p style={{ ...subtle, color: "#475569" }}>{status.detail}</p>
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <h3 style={sectionTitle}>ملخص الاتصال والقراءة</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 10 }}>
          <Field label="منفذ الاتصال" value={event.port || latestRaw?.port || latestWeight?.port} />
          <Field label="آخر قراءة وزن" value={latestWeight ? (latestWeight.weightText || latestWeight.raw) + (latestWeight.unit ? " " + latestWeight.unit : "") : "لم تصل قراءة معروفة بعد"} />
          <Field label="المنافذ المكتشفة" value={os?.comPorts?.length ? os.comPorts.join("، ") : "لا توجد منافذ COM"} />
          <Field label="آخر تحديث" value={event.timestamp ? new Date(event.timestamp).toLocaleString("ar-EG") : "لا توجد أحداث بعد"} />
        </div>
      </section>

      <section style={sectionStyle}>
        <h3 style={sectionTitle}>إعدادات الاتصال الحالية</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
          <Field label="سرعة الاتصال" value={(latestRaw?.baudRate || latestWeight?.baudRate || report?.scaleSettings.baudRate || "—") + " baud"} />
          <Field label="Parity" value={latestRaw?.parity || report?.scaleSettings.parity} />
          <Field label="Data bits" value={latestRaw?.dataBits || report?.scaleSettings.dataBits} />
          <Field label="Stop bits" value={latestRaw?.stopBits || report?.scaleSettings.stopBits} />
        </div>
        <details style={{ marginTop: 13, border: "1px solid #e6edf5", borderRadius: 11, padding: 12, background: "#f8fafc" }}>
          <summary style={{ cursor: "pointer", fontWeight: 750, color: "#334155" }}>تفاصيل فنية إضافية</summary>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginTop: 12 }}>
            <Field label="ترميز البيانات" value={report?.scaleSettings.encoding || "غير متاح"} />
            <Field label="صيغة الوزن المدعومة" value={report?.scaleSettings.format || "غير متاحة"} />
            <Field label="مصدر الاتصال" value={report?.scaleSettings.source || "غير متاح"} />
          </div>
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "#fff", border: "1px solid #e6edf5" }}>
            <strong style={{ fontSize: 13 }}>آخر عينة بيانات خام (للدعم الفني فقط)</strong>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "8px 0", fontSize: 12, color: "#475569", direction: "ltr", textAlign: "left" }}>{latestRaw?.raw || "لا توجد عينة بيانات حتى الآن."}</pre>
            <small style={{ display: "block", overflowWrap: "anywhere", color: "#64748b", direction: "ltr", textAlign: "left" }}>HEX: {latestRaw?.rawHex || "غير متاح"}</small>
          </div>
        </details>
      </section>

      <section style={sectionStyle}>
        <h3 style={sectionTitle}>معلومات الجهاز ونظام Windows</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 10 }}>
          <Field label="نظام التشغيل" value={os?.windowsCaption} />
          <Field label="إصدار Windows" value={(os?.windowsVersion || "—") + " / " + (os?.windowsBuild || "—")} />
          <Field label="معمارية النظام" value={os?.windowsArchitecture} />
          <Field label="إصدار البرنامج" value={report?.appVersion} />
        </div>
        <details style={{ marginTop: 13, border: "1px solid #e6edf5", borderRadius: 11, padding: 12, background: "#f8fafc" }}>
          <summary style={{ cursor: "pointer", fontWeight: 750, color: "#334155" }}>تفاصيل محول USB / Serial وتعريفات الجهاز</summary>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 10, marginTop: 12 }}>
            <Field label="Electron" value={report?.runtime?.electron} />
            <Field label="واجهة SerialPort" value={os?.serialPortApiAvailable ? "متاحة" : "غير متاحة"} />
          </div>
          {scaleDevices.length > 0 ? scaleDevices.map((device, index) => (
            <div key={device.pnpDeviceId || index} style={{ marginTop: 12, padding: 12, border: "1px solid #e6edf5", borderRadius: 11, background: "#fff" }}>
              <strong>{device.name || "جهاز USB/Serial غير مسمى"}</strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 8, marginTop: 10 }}>
                <Field label="الشركة المصنعة" value={device.manufacturer} />
                <Field label="تصنيف الجهاز" value={device.pnpClass} />
                <Field label="حالة التعريف" value={device.status} />
                <Field label="Driver / Service" value={device.service} />
                <Field label="كود مشكلة التعريف" value={device.configManagerErrorCode} />
                <Field label="PNP Device ID" value={device.pnpDeviceId} />
                <Field label="Hardware IDs / VID / PID" value={device.hardwareIds?.join(" | ")} />
                <Field label="Compatible IDs" value={device.compatibleIds?.join(" | ")} />
              </div>
            </div>
          )) : <p style={subtle}>لم يعرض Windows بيانات جهاز USB/Serial متطابقة مع منافذ الاتصال حتى الآن.</p>}
          {(os?.serialPorts || []).length > 0 && (
            <div style={{ marginTop: 12 }}>
              <h4 style={{ margin: "0 0 8px" }}>المنافذ التسلسلية المتاحة</h4>
              {(os?.serialPorts || []).map((device, index) => (
                <div key={device.pnpDeviceId || device.deviceId || index} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 8, padding: 10, marginTop: 8, border: "1px solid #e6edf5", borderRadius: 10, background: "#fff" }}>
                  <Field label="المنفذ / الوصف" value={device.name} />
                  <Field label="Device ID" value={device.deviceId} />
                  <Field label="أقصى سرعة يعلنها التعريف" value={device.maxBaudRate} />
                  <Field label="PNP Device ID" value={device.pnpDeviceId} />
                </div>
              ))}
            </div>
          )}
        </details>
      </section>

      <section style={sectionStyle}>
        <h3 style={sectionTitle}>بيانات الميزان والكابل</h3>
        <p style={subtle}>سجّل بيانات الموديل والكابل كما تظهر على الجهاز أو التوصيلة. لا يمكن تحديد موديل أغلب الموازين تلقائيًا من منفذ الاتصال.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12, marginTop: 12 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>موديل الميزان
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="الشركة والموديل" />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>نوع الكابل / التوصيل
            <input value={cable} onChange={(e) => setCable(e.target.value)} placeholder="DB9 مباشر / Null modem / USB..." />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>موديل محول USB / Serial
            <input value={adapter} onChange={(e) => setAdapter(e.target.value)} placeholder="اسم الشركة أو الموديل" />
          </label>
        </div>
        <details style={{ marginTop: 14, border: "1px solid #e6edf5", borderRadius: 11, padding: 12, background: "#f8fafc" }}>
          <summary style={{ cursor: "pointer", fontWeight: 750 }}>مرجع توصيل RS-232 الشائع</summary>
          <p style={{ margin: "10px 0 5px", fontWeight: 750 }}>{report?.cableReference.connector || "RS-232 DB9"}</p>
          <p style={subtle}>Pin 2: RXD · Pin 3: TXD · Pin 5: GND</p>
          <small style={{ color: "#64748b" }}>{report?.cableReference.note}</small>
        </details>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
          <button className="erp-action" type="button" onClick={() => void exportReport()}>حفظ وتصدير بيانات التشخيص</button>
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <h3 style={{ ...sectionTitle, marginBottom: 3 }}>سجل الاتصال</h3>
            <p style={{ ...subtle, margin: 0 }}>أحدث الأحداث بشكل مبسط دون عرض رسائل النظام الداخلية.</p>
          </div>
          <span style={{ padding: "5px 10px", borderRadius: 20, background: "#eff6ff", color: "#1d4ed8", fontSize: 12, fontWeight: 800 }}>{events.length} حدث</span>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {events.slice(-15).reverse().map((entry, index) => (
            <div key={(entry.timestamp || "event") + "-" + index} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 12px", border: "1px solid #edf1f6", borderRadius: 11, background: "#fbfdff", minWidth: 0 }}>
              <span aria-hidden="true" style={{ width: 32, height: 32, flex: "0 0 32px", display: "grid", placeItems: "center", borderRadius: 10, background: entry.type === "data" || entry.type === "connected" ? "#dcfce7" : entry.type === "port-error" ? "#fee2e2" : "#e0f2fe", color: entry.type === "port-error" ? "#b42318" : "#0369a1", fontWeight: 900 }}>
                {entry.type === "data" || entry.type === "connected" ? "✓" : entry.type === "port-error" ? "!" : "•"}
              </span>
              <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>{eventLabelText(entry)}</div>
                <div style={{ color: "#64748b", fontSize: 12, marginTop: 3, lineHeight: 1.6 }}>{eventDescription(entry)}</div>
              </div>
              <div style={{ flex: "0 0 auto", textAlign: "left", color: "#64748b", fontSize: 11, direction: "ltr" }}>
                {entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString("ar-EG") : "—"}
                {entry.port && <div style={{ marginTop: 3, fontWeight: 750 }}>{entry.port}</div>}
              </div>
            </div>
          ))}
          {events.length === 0 && <div style={{ padding: 22, textAlign: "center", border: "1px dashed #cbd5e1", borderRadius: 12, color: "#64748b" }}>لا توجد أحداث مسجلة حتى الآن. اترك البرنامج مفتوحًا والميزان موصلًا ثم أعد الفحص.</div>}
        </div>
      </section>
      {report?.systemError && <div role="alert" style={{ ...sectionStyle, color: "#b42318" }}>تعذر جمع بعض معلومات Windows: {report.systemError}</div>}
      <div style={{ textAlign: "left", color: "#94a3b8", fontSize: 11 }}>آخر فحص: {report?.checkedAt ? new Date(report.checkedAt).toLocaleString("ar-EG") : "لم يتم الفحص بعد"}</div>
    </div>
  );
}
