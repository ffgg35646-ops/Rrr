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

function EventLabel({ event }: { event: ScaleEvent }) {
  const labels: Record<string, string> = {
    scan: "فحص المنافذ",
    "port-open": "تم فتح منفذ COM",
    "raw-data": "وصلت بيانات خام",
    connected: "تم التعرف على قراءة وزن",
    data: "قراءة وزن",
    "port-closed": "تم إغلاق المنفذ بعد الفحص",
    "port-error": "تعذر فتح المنفذ",
    disconnected: "توقف وصول قراءات الوزن"
  };
  return <strong>{labels[event.type || ""] || event.type || "حدث غير معروف"}</strong>;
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

  return (
    <div className="dashboard-content" dir="rtl" style={{ display: "grid", gap: 16 }}>
      <section className="panel" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: "0 0 6px" }}>تشخيص قراءة الميزان</h2>
            <p style={{ margin: 0, opacity: 0.75 }}>
              فحص اتصال المنفذ واستقبال البيانات الفعلية وتفاصيل محول USB/Serial، دون تغيير قراءة الكاشير.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="erp-action secondary" type="button" onClick={() => void load()} disabled={loading}>
              {loading ? "جارٍ الفحص..." : "إعادة فحص الجهاز"}
            </button>
            <button className="erp-action" type="button" onClick={() => void exportReport()}>
              تصدير تقرير التشخيص
            </button>
          </div>
        </div>
        {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
        {message && <p role="status" style={{ color: "#24784d" }}>{message}</p>}

        <div style={{ marginTop: 18, padding: 14, borderRadius: 12, border: "1px solid var(--rrr-border, #ddd)" }}>
          <strong>{loading && !report ? "جارٍ جمع بيانات الجهاز..." : status.label}</strong>
          <p style={{ margin: "6px 0 0", opacity: 0.75 }}>{status.detail}</p>
        </div>

        <h3>حالة الاتصال الفعلية</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
          <Field label="المنفذ" value={event.port || latestRaw?.port || latestWeight?.port} />
          <Field label="آخر حدث" value={event.timestamp ? new Date(event.timestamp).toLocaleString("ar-EG") : "لا توجد أحداث بعد"} />
          <Field label="المنافذ المكتشفة" value={os?.comPorts?.length ? os.comPorts.join("، ") : "لا توجد منافذ COM"} />
          <Field label="حالة فتح المنفذ" value={event.type === "port-open" || event.type === "raw-data" || event.type === "data" ? "مفتوح أثناء آخر قراءة" : event.type === "port-error" ? "فشل الفتح" : "غير مؤكد حاليًا"} />
        </div>

        <h3>بيانات الميزان التي وصلت فعليًا</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
          <Field label="آخر وزن تعرف عليه البرنامج" value={latestWeight ? (latestWeight.weightText || latestWeight.raw) + (latestWeight.unit ? " " + latestWeight.unit : "") : "لم تصل قراءة معروفة بعد"} />
          <Field label="سرعة الاتصال" value={(latestRaw?.baudRate || latestWeight?.baudRate || report?.scaleSettings.baudRate) + " baud"} />
          <Field label="Parity" value={latestRaw?.parity || report?.scaleSettings.parity} />
          <Field label="Data bits" value={latestRaw?.dataBits || report?.scaleSettings.dataBits} />
          <Field label="Stop bits" value={latestRaw?.stopBits || report?.scaleSettings.stopBits} />
          <Field label="ترميز التقاط البيانات" value={report?.scaleSettings.encoding || "غير متاح"} />
        </div>
        <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: "var(--rrr-theme-bg, #f5f3fb)" }}>
          <strong>آخر بيانات خام استقبلها المنفذ</strong>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "8px 0", fontSize: 13 }}>{latestRaw?.raw || "لم تصل بيانات خام حتى الآن."}</pre>
          <small style={{ display: "block", overflowWrap: "anywhere" }}>HEX: {latestRaw?.rawHex || "غير متاح"}</small>
        </div>
        <p style={{ opacity: 0.72 }}>
          صيغة الوزن التي يتعرف عليها البرنامج حاليًا: {report?.scaleSettings.format || "غير متاحة"}.
          سيتم تسجيل أي بيانات أخرى حتى لو لم تطابق الصيغة الحالية.
        </p>

        <h3>بيانات Windows ومحول USB/Serial</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
          <Field label="Windows" value={os?.windowsCaption} />
          <Field label="الإصدار / Build" value={(os?.windowsVersion || "—") + " / " + (os?.windowsBuild || "—")} />
          <Field label="معمارية النظام" value={os?.windowsArchitecture} />
          <Field label="إصدار RRR" value={report?.appVersion} />
          <Field label="Electron" value={report?.runtime?.electron} />
          <Field label="SerialPort API" value={os?.serialPortApiAvailable ? "متاحة" : "غير متاحة"} />
        </div>

        {scaleDevices.length > 0 ? scaleDevices.map((device, index) => (
          <div key={device.pnpDeviceId || index} style={{ marginTop: 10, padding: 12, border: "1px solid var(--rrr-border, #ddd)", borderRadius: 10 }}>
            <strong>{device.name || "جهاز USB/Serial غير مسمى"}</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 8, marginTop: 8 }}>
              <Field label="الشركة المصنعة" value={device.manufacturer} />
              <Field label="تصنيف Windows" value={device.pnpClass} />
              <Field label="الحالة" value={device.status} />
              <Field label="Driver / Service" value={device.service} />
              <Field label="كود مشكلة التعريف" value={device.configManagerErrorCode} />
              <Field label="PNP Device ID" value={device.pnpDeviceId} />
              <Field label="Hardware IDs / VID / PID" value={device.hardwareIds?.join(" | ")} />
              <Field label="Compatible IDs" value={device.compatibleIds?.join(" | ")} />
            </div>
          </div>
        )) : <p style={{ opacity: 0.72 }}>لم يعرض Windows بيانات جهاز USB/Serial متطابقة مع منافذ الاتصال حتى الآن.</p>}

        {(os?.serialPorts || []).length > 0 && (
          <>
            <h3>تعريفات المنافذ التسلسلية</h3>
            {(os?.serialPorts || []).map((device, index) => (
              <div key={device.pnpDeviceId || device.deviceId || index} style={{ marginTop: 8, padding: 10, borderRadius: 8, border: "1px solid var(--rrr-border, #ddd)" }}>
                <Field label="المنفذ / الوصف" value={device.name} />
                <Field label="Device ID" value={device.deviceId} />
                <Field label="أقصى سرعة يعلنها التعريف" value={device.maxBaudRate} />
                <Field label="PNP Device ID" value={device.pnpDeviceId} />
              </div>
            ))}
          </>
        )}

        <h3>موديل الميزان والكابل</h3>
        <p style={{ opacity: 0.75 }}>
          بيانات موديل الميزان تظهر تلقائيًا فقط إذا كان الميزان يرسل تعريفًا عبر المنفذ. أغلب الموازين لا تعلن الموديل،
          لذلك سجّل الموديل ونوع الكابل من الملصق أو الفحص المادي؛ بيانات محول USB/Serial ومعرّفاته تُقرأ تلقائيًا أعلاه.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
          <label>موديل الميزان كما هو مكتوب عليه<input value={model} onChange={(e) => setModel(e.target.value)} placeholder="الشركة والموديل" /></label>
          <label>نوع الكابل / التوصيل<input value={cable} onChange={(e) => setCable(e.target.value)} placeholder="DB9 مباشر / Null modem / USB..." /></label>
          <label>موديل محول USB/Serial إن كان ظاهرًا<input value={adapter} onChange={(e) => setAdapter(e.target.value)} placeholder="اسم الشركة أو الموديل" /></label>
        </div>
        <div style={{ marginTop: 12, padding: 12, background: "var(--rrr-theme-bg, #f5f3fb)", borderRadius: 10 }}>
          <strong>{report?.cableReference.connector || "RS-232 DB9"} — مرجع توصيل شائع وليس كشفًا للكابل الفعلي</strong>
          <p style={{ margin: "6px 0" }}>Pin 2: RXD · Pin 3: TXD · Pin 5: GND</p>
          <small>{report?.cableReference.note}</small>
        </div>

        <h3>سجل آخر أحداث الاتصال</h3>
        <div style={{ display: "grid", gap: 8 }}>
          {events.slice(-15).reverse().map((entry, index) => (
            <div key={(entry.timestamp || "event") + "-" + index} style={{ padding: 10, border: "1px solid var(--rrr-border, #ddd)", borderRadius: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <EventLabel event={entry} />
                <small style={{ opacity: 0.7 }}>{entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString("ar-EG") : "—"}</small>
              </div>
              <small style={{ display: "block", marginTop: 4, overflowWrap: "anywhere" }}>
                {entry.port || "—"} {entry.raw ? "· " + entry.raw : ""} {entry.message ? "· " + entry.message : ""}
              </small>
            </div>
          ))}
          {events.length === 0 && <p style={{ opacity: 0.7 }}>لم تُسجل أحداث بعد. اترك البرنامج مفتوحًا والميزان موصلًا ثم أعد الفحص.</p>}
        </div>
        {report?.systemError && <p role="alert" style={{ color: "#b42318" }}>فشل فحص معلومات Windows: {report.systemError}</p>}
        <p style={{ fontSize: 12, opacity: 0.7 }}>آخر فحص: {report?.checkedAt ? new Date(report.checkedAt).toLocaleString("ar-EG") : "—"}</p>
      </section>
    </div>
  );
}
