"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type InventoryReport = {
  deviceId: string;
  username: string;
  checkedAt: string;
  lastSeenAt: string;
  report: {
    appVersion?: string;
    platform?: string;
    system?: {
      windowsCaption?: string;
      windowsVersion?: string;
      windowsBuild?: string;
      windowsArchitecture?: string;
      computerSystem?: { Manufacturer?: string; Model?: string; SystemType?: string };
      comPorts?: string[];
      devices?: Array<Record<string, unknown>>;
      historicalDevices?: Array<Record<string, unknown>>;
      installedDrivers?: Array<Record<string, unknown>>;
      serialPorts?: Array<Record<string, unknown>>;
    } | null;
    systemError?: string | null;
    scale?: Record<string, unknown>;
    latestRawData?: Record<string, unknown> | null;
    latestWeightData?: Record<string, unknown> | null;
    recentEvents?: Array<Record<string, unknown>>;
    scaleSettings?: Record<string, unknown>;
    cableReference?: Record<string, unknown>;
  };
};

function date(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleString("ar-EG") : "غير متاح";
}
function pretty(value: unknown) {
  if (value === undefined || value === null || value === "") return "غير متاح";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export default function ScaleInventoryPanel({ token }: { token: string }) {
  const [reports, setReports] = useState<InventoryReport[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/scale-inventory/report", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحميل تقارير الميزان.");
      setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "تعذر تحميل تقارير الميزان.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const active = useMemo(() => reports.find((item) => item.deviceId === selected) || reports[0] || null, [reports, selected]);
  const system = active?.report.system;
  const devices = system?.devices || [];
  const drivers = system?.installedDrivers || [];
  const events = active?.report.recentEvents || [];
  const lastEvent = events[events.length - 1] || active?.report.scale || null;
  const raw = active?.report.latestRawData;
  const weight = active?.report.latestWeightData;
  const online = active ? Date.now() - new Date(active.lastSeenAt).getTime() < 20 * 60 * 1000 : false;

  return (
    <section id="owner-scale-inventory" className="owner-admin-section" style={{ background: "#fff", border: "1px solid #e7ddfa", borderRadius: 16, padding: 20, display: "grid", gap: 14, boxShadow: "0 8px 30px rgba(15,35,60,.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: "0 0 5px" }}>جرد الموازين وتعريفات Windows</h2>
          <p style={{ margin: 0, color: "#718096", lineHeight: 1.8 }}>بيانات الأجهزة التي رصدها Windows، بما فيها الأجهزة التي سبق تثبيتها ثم فُصلت، مع تفاصيل التعريفات ومعرّفات Hardware وVID/PID وآخر بيانات خام.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} style={{ border: "1px solid #d5deea", borderRadius: 9, padding: "10px 14px", background: "#fff", cursor: "pointer" }}>{loading ? "جارٍ التحديث..." : "تحديث التقارير"}</button>
      </div>
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {loading && !reports.length && <p>جارٍ تحميل التقارير...</p>}
      {!loading && !reports.length && <p style={{ color: "#718096" }}>لا توجد تقارير بعد. سيظهر الجهاز بعد تشغيل نسخة Windows المرتبطة بالترخيص واتصالها بالإنترنت.</p>}
      {reports.length > 0 && (
        <>
          <label style={{ display: "grid", gap: 6, maxWidth: 600 }}>اختر جهاز Windows
            <select value={active?.deviceId || ""} onChange={(event) => setSelected(event.target.value)} style={{ width: "100%", padding: 11, border: "1px solid #d5deea", borderRadius: 9, background: "#fff" }}>
              {reports.map((item) => <option key={item.deviceId} value={item.deviceId}>{item.username} · {item.deviceId}</option>)}
            </select>
          </label>
          {active && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 9 }}>
                <div style={{ padding: 12, background: "#f8f5ff", borderRadius: 10 }}><small>حالة برنامج Windows</small><strong style={{ display: "block", marginTop: 5 }}>{online ? "متصل الآن تقريبًا" : "غير متصل حاليًا"}</strong></div>
                <div style={{ padding: 12, background: "#f8f5ff", borderRadius: 10 }}><small>آخر إرسال تقرير</small><strong style={{ display: "block", marginTop: 5 }}>{date(active.lastSeenAt)}</strong></div>
                <div style={{ padding: 12, background: "#f8f5ff", borderRadius: 10 }}><small>آخر فحص Windows</small><strong style={{ display: "block", marginTop: 5 }}>{date(active.checkedAt)}</strong></div>
                <div style={{ padding: 12, background: "#f8f5ff", borderRadius: 10 }}><small>النظام / إصدار RRR</small><strong style={{ display: "block", marginTop: 5 }}>{system?.windowsCaption || "غير معروف"} · {active.report.appVersion || "—"}</strong></div>
              </div>
              <p style={{ margin: 0, color: "#718096", fontSize: 12 }}>حالة الاتصال هنا تخص برنامج Windows بالإنترنت، وليست حالة اتصال الميزان نفسه. حالة الميزان تعتمد على آخر حدث محفوظ؛ وإذا كان الميزان مفصولًا فالمعروض هو آخر جرد محفوظ له.</p>
              <h3 style={{ marginBottom: 0 }}>الأجهزة التي رصدها Windows</h3>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 850, borderCollapse: "collapse" }}>
                  <thead><tr>{["اسم الجهاز", "الشركة", "الفئة", "الحالة", "Hardware ID", "كود المشكلة"].map((label) => <th key={label} style={{ textAlign: "right", padding: 9, borderBottom: "1px solid #e5eaf0", whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
                  <tbody>{devices.map((device, index) => <tr key={String(device.pnpDeviceId || index)}>
                    {[device.name, device.manufacturer, device.pnpClass, device.status, device.pnpDeviceId, device.configManagerErrorCode].map((value, cell) => <td key={cell} style={{ padding: 9, borderBottom: "1px solid #edf1f5", fontSize: 12, overflowWrap: "anywhere" }}>{pretty(value)}</td>)}
                  </tr>)}</tbody>
                </table>
                {!devices.length && <p style={{ color: "#718096" }}>لم تُكتشف أجهزة USB/Serial مطابقة في هذا التقرير.</p>}
              </div>
              <h3 style={{ marginBottom: 0 }}>سجل الأجهزة السابقة من Registry (Windows)</h3>
              <p style={{ margin: 0, color: "#718096", fontSize: 12 }}>هذه سجلات تعريف/تعداد محفوظة في Windows؛ لا تثبت وحدها أن الجهاز ما زال متصلًا أو أن هذا السجل يخص الميزان تحديدًا.</p>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
                  <thead><tr>{["الاسم المحفوظ", "وصف الجهاز", "الشركة", "الخدمة", "GUID", "ملف التعريف / Driver Key", "Hardware IDs", "مسار السجل"].map((label) => <th key={label} style={{ textAlign: "right", padding: 9, borderBottom: "1px solid #e5eaf0", whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
                  <tbody>{(system?.historicalDevices || []).map((item, index) => <tr key={String(item.registryPath || index)}>
                    {[item.name, item.deviceDescription, item.manufacturer, item.service, item.classGuid, item.driverKey, item.hardwareIds, item.registryPath].map((value, cell) => <td key={cell} style={{ padding: 9, borderBottom: "1px solid #edf1f5", fontSize: 12, overflowWrap: "anywhere" }}>{pretty(value)}</td>)}
                  </tr>)}</tbody>
                </table>
                {!system?.historicalDevices?.length && <p style={{ color: "#718096" }}>لم يُرجع Windows سجلات تاريخية مطابقة.</p>}
              </div>
              <h3 style={{ marginBottom: 0 }}>التعريفات المثبتة (تشمل الأجهزة غير الموجودة حاليًا إذا أبلغ Windows عنها)</h3>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
                  <thead><tr>{["الجهاز / الموديل", "الشركة", "مزود التعريف", "إصدار التعريف", "تاريخ التعريف", "ملف INF", "Hardware IDs"].map((label) => <th key={label} style={{ textAlign: "right", padding: 9, borderBottom: "1px solid #e5eaf0", whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
                  <tbody>{drivers.map((driver, index) => <tr key={String(driver.deviceId || index)}>
                    {[driver.deviceName, driver.manufacturer, driver.driverProvider, driver.driverVersion, driver.driverDate, driver.infName, driver.hardwareIds].map((value, cell) => <td key={cell} style={{ padding: 9, borderBottom: "1px solid #edf1f5", fontSize: 12, overflowWrap: "anywhere" }}>{pretty(value)}</td>)}
                  </tr>)}</tbody>
                </table>
                {!drivers.length && <p style={{ color: "#718096" }}>لم يرجع Windows تعريفات مطابقة؛ راجع قسم البيانات الخام بالأسفل.</p>}
              </div>
              <h3 style={{ marginBottom: 0 }}>إعدادات الاتصال وآخر قراءة معروفة</h3>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#f8f5ff", padding: 12, borderRadius: 10, fontSize: 12 }}>{pretty({ computerSystem: system?.computerSystem, comPorts: system?.comPorts, serialPorts: system?.serialPorts, scaleSettings: active.report.scaleSettings, lastScaleEvent: lastEvent, latestRawData: raw, latestWeightData: weight, cableReference: active.report.cableReference, systemError: active.report.systemError })}</pre>
              <details>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>التقرير الكامل بصيغة JSON — لإرساله إلى ChatGPT لتحليل توافق الميزان</summary>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 600, overflow: "auto", background: "#171322", color: "#f3eaff", padding: 14, borderRadius: 10, fontSize: 11 }}>{JSON.stringify(active.report, null, 2)}</pre>
                <button type="button" onClick={() => void navigator.clipboard.writeText(JSON.stringify(active.report, null, 2))} style={{ marginTop: 8, border: "1px solid #d5deea", borderRadius: 8, padding: "9px 12px", background: "#fff" }}>نسخ تقرير الميزان كاملًا</button>
              </details>
            </>
          )}
        </>
      )}
    </section>
  );
}
