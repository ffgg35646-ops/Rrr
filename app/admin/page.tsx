"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import SystemLogo from "@/components/system-logo";
import ScaleDiagnosticsScreen from "@/components/scale-diagnostics-screen";
import { DEFAULT_PLATFORM_CATALOG, PAGE_GROUPS, removeCustomSystem, removePageFromEverywhere, removePageFromSystem, type PlatformAppearance, type PlatformCatalog } from "@/lib/platform-catalog";

type Device = {
  deviceId: string;
  platform: "web" | "windows";
  name: string;
  username: string;
  activationCodeId: string | null;
  linkStatus: string | null;
  accountId: string | null;
  storeId: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  trialEndsAt: string;
  activatedAt: string | null;
  status: "trial" | "active" | "activation_required" | "blocked";
  blockedAt: string | null;
  blockedReason: string;
  userAgent: string;
};
type ManagedAccount = { accountId: string; storeId: string; blocked: boolean; ownerName: string; admins: Array<{id:string;username:string;fullName:string;email:string;phone:string;role:string;active:boolean;createdAt:string|null}>; createdAt: string | null };
type CodeRecord = {
  id: string;
  lastFour: string;
  createdAt: string;
  status: string;
  web: { username: string; deviceId: string; usedAt: string } | null;
  windows: { username: string; deviceId: string; usedAt: string } | null;
};

const panel: CSSProperties = {
  background: "#fff",
  border: "1px solid #e7ddfa",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 8px 30px rgba(15,35,60,.04)"
};
const input: CSSProperties = {
  width: "100%", minWidth: 0, padding: "12px 14px", border: "1px solid #d5deea",
  borderRadius: 9, background: "#fff", color: "#14263d", outlineColor: "#315d91"
};
const primary: CSSProperties = {
  border: 0, borderRadius: 12, padding: "11px 16px", background: "var(--owner-primary, #6d28d9)",
  color: "var(--owner-primary-ink, #fff)", fontWeight: 700, cursor: "pointer"
};
const secondary: CSSProperties = {
  border: "1px solid var(--owner-secondary-border, #d8c8f3)", borderRadius: 12, padding: "10px 14px",
  background: "var(--owner-secondary, #f5f0ff)", color: "var(--owner-secondary-ink, #54229b)", fontWeight: 700, cursor: "pointer"
};

function dateText(value?: string | null) {
  return value ? new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "—";
}
function statusLabel(status: Device["status"]) {
  if (status === "blocked") return "محظور";
  if (status === "active") return "مفعل";
  if (status === "activation_required") return "بانتظار التفعيل";
  return "فترة تجريبية";
}

export default function OwnerAdminPage() {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [adminName, setAdminName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("ffgg35646@gmail.com");
  const [nextOwnerEmail, setNextOwnerEmail] = useState("ffgg35646@gmail.com");
  const [currentOwnerPassword, setCurrentOwnerPassword] = useState("");
  const [newOwnerPassword, setNewOwnerPassword] = useState("");
  const [confirmOwnerPassword, setConfirmOwnerPassword] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [codes, setCodes] = useState<CodeRecord[]>([]);
  const [managedAccounts, setManagedAccounts] = useState<ManagedAccount[]>([]);
  const [whatsapp, setWhatsapp] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [trialValue, setTrialValue] = useState(7);
  const [trialUnit, setTrialUnit] = useState<"hours" | "days">("days");
  const [systemCatalog, setSystemCatalog] = useState<PlatformCatalog>(DEFAULT_PLATFORM_CATALOG);
  const [newDomainName, setNewDomainName] = useState("");
  const [newSystemName, setNewSystemName] = useState("");
  const [newSystemTarget, setNewSystemTarget] = useState("");
  const [newPageLabel, setNewPageLabel] = useState("");
  const [newPageTarget, setNewPageTarget] = useState("");
  const [newPageUrl, setNewPageUrl] = useState("");
  const [newPageDomainTarget, setNewPageDomainTarget] = useState("");
  const [newPageGroup, setNewPageGroup] = useState("صفحات مخصصة");
  const [contentLabelKey, setContentLabelKey] = useState("");
  const [contentLabelValue, setContentLabelValue] = useState("");
  const [newCode, setNewCode] = useState("");
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [catalogSaveState, setCatalogSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [trainingVideos, setTrainingVideos] = useState<Array<{id:string;title:string;filename:string;size:number;createdAt:string}>>([]);
  const [trainingTitle, setTrainingTitle] = useState("");
  const [trainingFile, setTrainingFile] = useState<File | null>(null);
  const [trainingProgress, setTrainingProgress] = useState(0);
  const savedCatalogJsonRef = useRef("");
  const latestCatalogJsonRef = useRef("");
  const catalogReadyRef = useRef(false);
  const catalogSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const domainNameEditStartRef = useRef<Record<string, string>>({});

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + token);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "حدث خطأ أثناء تنفيذ الطلب.");
    return data;
  }, [token]);

  const refresh = useCallback(async (includeCatalog = true) => {
    const [deviceData, codeData, settingsData, profileData] = await Promise.all([
      api("/api/owner-admin/devices"),
      api("/api/owner-admin/codes"),
      includeCatalog ? api("/api/owner-admin/settings") : Promise.resolve(null),
      api("/api/owner-admin/profile")
    ]);
    setOwnerEmail(profileData.email || "");
    setNextOwnerEmail(profileData.email || "");
    setDevices(deviceData.devices || []);
    setCodes(codeData.codes || []);
    try { const accountData = await api("/api/owner-admin/accounts"); setManagedAccounts(accountData.accounts || []); } catch { setManagedAccounts([]); }
    if (settingsData) {
      setWhatsapp(settingsData.whatsapp || "");
      setFacebookUrl(settingsData.facebookUrl || "");
      setTrialValue(Number(settingsData.trialDuration?.value) || 7);
      setTrialUnit(settingsData.trialDuration?.unit === "hours" ? "hours" : "days");
      try { const videosData = await api("/api/owner-admin/training-videos"); setTrainingVideos(Array.isArray(videosData.videos) ? videosData.videos : []); } catch { /* keep current video list */ }
      const nextCatalog = settingsData.systemCatalog || DEFAULT_PLATFORM_CATALOG;
      const nextCatalogJson = JSON.stringify(nextCatalog);
      savedCatalogJsonRef.current = nextCatalogJson;
      latestCatalogJsonRef.current = nextCatalogJson;
      catalogReadyRef.current = true;
      setCatalogSaveState("saved");
      setSystemCatalog(nextCatalog);
    }
  }, [api]);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("rrr-owner-admin-token") || "";
    if (saved) {
      setToken(saved);
      setLoggedIn(true);
      setAdminName(window.sessionStorage.getItem("rrr-owner-admin-name") || "المالك");
    }
  }, []);

  useEffect(() => {
    if (!loggedIn || !token) return;
    void refresh().catch((error) => {
      setMessage(error instanceof Error ? error.message : "تعذر تحميل لوحة الإدارة.");
      if (/غير مصرح|انتهت/.test(error instanceof Error ? error.message : "")) {
        window.sessionStorage.removeItem("rrr-owner-admin-token");
        setToken(""); setLoggedIn(false);
      }
    });
  }, [loggedIn, token, refresh]);

  const persistCatalogSnapshot = useCallback(async (snapshotJson: string) => {
    const queuedSave = catalogSaveQueueRef.current.catch(() => undefined).then(async () => {
      if (snapshotJson === savedCatalogJsonRef.current) return;
      const snapshot = JSON.parse(snapshotJson) as PlatformCatalog;
      const data = await api("/api/owner-admin/settings", {
        method: "PUT",
        body: JSON.stringify({ systemCatalog: snapshot })
      });
      const persisted = data.systemCatalog || snapshot;
      savedCatalogJsonRef.current = JSON.stringify(persisted);
      if (latestCatalogJsonRef.current === snapshotJson) {
        setSystemCatalog(persisted);
        setCatalogSaveState("saved");
        setMessage("تم حفظ تغييرات المجالات والصفحات تلقائيًا.");
      }
    });
    catalogSaveQueueRef.current = queuedSave.catch(() => undefined);
    await queuedSave;
  }, [api]);

  useEffect(() => {
    const snapshotJson = JSON.stringify(systemCatalog);
    latestCatalogJsonRef.current = snapshotJson;
    if (!loggedIn || !token || !catalogReadyRef.current || snapshotJson === savedCatalogJsonRef.current) return;
    const timeout = window.setTimeout(() => {
      setCatalogSaveState("saving");
      void persistCatalogSnapshot(snapshotJson).catch((error) => {
        if (latestCatalogJsonRef.current === snapshotJson) {
          setCatalogSaveState("error");
          setMessage(error instanceof Error ? error.message : "تعذر حفظ تغييرات المجالات والصفحات.");
        }
      });
    }, 550);
    return () => window.clearTimeout(timeout);
  }, [systemCatalog, loggedIn, token, api, persistCatalogSnapshot]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/owner-admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول.");
      window.sessionStorage.setItem("rrr-owner-admin-token", data.token);
      window.sessionStorage.setItem("rrr-owner-admin-name", data.username);
      setToken(data.token); setAdminName(data.username); setLoggedIn(true); setPassword("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول.");
    } finally { setBusy(false); }
  }

  async function toggleBlock(device: Device) {
    const block = device.status !== "blocked";
    const prompt = block ? "سبب الحظر (اختياري):" : "";
    const reason = block ? (window.prompt(prompt, "تم الحظر بواسطة مالك النظام.") || "تم الحظر بواسطة مالك النظام.") : "";
    if (block && !window.confirm("تأكيد حظر هذا الجهاز؟ سيتوقف عن استخدام النظام عند اتصاله بالإنترنت.")) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/owner-admin/devices", {
        method: "PATCH",
        body: JSON.stringify({ deviceId: device.deviceId, platform: device.platform, action: block ? "block" : "unblock", reason })
      });
      await refresh(false);
      setMessage(block ? "تم حظر الجهاز." : "تم رفع الحظر.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تحديث حالة الجهاز.");
    } finally { setBusy(false); }
  }

  async function toggleAccountBlock(account: ManagedAccount) {
    const block = !account.blocked;
    const reason = block ? (window.prompt("سبب إيقاف الحساب (اختياري):", "تم إيقاف الحساب بواسطة مالك النظام.") || "تم إيقاف الحساب بواسطة مالك النظام.") : "";
    if (!window.confirm(block ? "تأكيد إيقاف حساب المالك بالكامل؟ سيتم منع جميع مستخدميه من تسجيل الدخول." : "تأكيد إعادة فتح حساب المالك؟")) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/owner-admin/accounts", { method: "PATCH", body: JSON.stringify({ accountId: account.accountId, storeId: account.storeId, action: block ? "block" : "unblock", reason }) });
      await refresh(false);
      setMessage(block ? "تم إيقاف حساب المالك وجميع المستخدمين التابعين له." : "تمت إعادة فتح حساب المالك.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تحديث الحساب."); }
    finally { setBusy(false); }
  }

  async function toggleManagedAdmin(admin: ManagedAccount["admins"][number]) {
    const unblock = !admin.active;
    if (!window.confirm(unblock ? "إعادة تفعيل حساب المدير @" + admin.username + "؟" : "إيقاف حساب المدير @" + admin.username + "؟")) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/owner-admin/accounts", { method: "PATCH", body: JSON.stringify({ userId: admin.id, action: unblock ? "unblock-user" : "block-user" }) });
      await refresh(false);
      setMessage(unblock ? "تمت إعادة تفعيل حساب المدير." : "تم إيقاف حساب المدير.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تحديث حساب المدير."); }
    finally { setBusy(false); }
  }

  async function deleteManagedAdmin(admin: ManagedAccount["admins"][number]) {
    if (!window.confirm("حذف حساب المدير @" + admin.username + " نهائيًا؟ لن يتم حذف بيانات الحساب أو سجلاته.")) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/owner-admin/accounts", { method: "DELETE", body: JSON.stringify({ userId: admin.id }) });
      await refresh(false);
      setMessage("تم حذف حساب المدير دون حذف بيانات الحساب.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حذف المدير."); }
    finally { setBusy(false); }
  }

  async function generateCode() {
    setBusy(true); setMessage(""); setNewCode("");
    try {
      const data = await api("/api/owner-admin/codes", { method: "POST", body: JSON.stringify({}) });
      setNewCode(data.code || "");
      await refresh(false);
      setMessage("تم إنشاء كود جديد. انسخه الآن، فلن يظهر كاملًا مرة أخرى داخل سجل الأكواد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر إنشاء الكود.");
    } finally { setBusy(false); }
  }

  async function saveSystemCatalog() {
    setCatalogSaveState("saving");
    setMessage("");
    try {
      await persistCatalogSnapshot(JSON.stringify(systemCatalog));
    } catch (error) {
      setCatalogSaveState("error");
      setMessage(error instanceof Error ? error.message : "تعذر حفظ إعدادات الأنظمة.");
    }
  }

  function updateAppearance(key: keyof PlatformAppearance, value: string) {
    setSystemCatalog(current => ({ ...current, appearance: { ...current.appearance, [key]: value } }));
  }

  function toggleSystemPage(systemKey: string, pageId: string, checked: boolean) {
    if (!checked) {
      setSystemCatalog(current => removePageFromSystem(current, systemKey, pageId));
      return;
    }
    setSystemCatalog(current => ({ ...current, systems: current.systems.map(system => system.key === systemKey
      ? { ...system, pageIds: [...new Set([...system.pageIds, pageId])] }
      : system) }));
  }

  function updateSystemPageLabel(systemKey: string, pageId: string, value: string) {
    const label = value.trim().slice(0, 80);
    setSystemCatalog(current => ({ ...current, systems: current.systems.map(system => {
      if (system.key !== systemKey) return system;
      const pageLabels = { ...(system.pageLabels || {}) };
      if (label) pageLabels[pageId] = label; else delete pageLabels[pageId];
      return { ...system, pageLabels };
    }) }));
  }

  function updateDomainPageLabel(domainId: string, pageId: string, value: string) {
    const label = value.trim().slice(0, 80);
    setSystemCatalog(current => ({ ...current, customDomains: current.customDomains.map(domain => {
      if (domain.id !== domainId) return domain;
      const pageLabels = { ...(domain.pageLabels || {}) };
      if (label) pageLabels[pageId] = label; else delete pageLabels[pageId];
      return { ...domain, pageLabels };
    }) }));
  }

  function deleteCustomSystem(systemKey: string) {
    const system = systemCatalog.systems.find(entry => entry.key === systemKey);
    if (!system || !systemKey.startsWith("custom-")) return;
    if (!window.confirm("حذف النظام المخصص «" + system.name + "» من قائمة الأنظمة؟ لن تُحذف بيانات الصفحات أو العمليات المحفوظة.")) return;
    setSystemCatalog(current => removeCustomSystem(current, systemKey));
    setMessage("تم حذف النظام المخصص من القائمة. بيانات الصفحات والعمليات الأصلية لم تُحذف.");
  }

  function removePageGlobally(pageId: string) {
    const page = systemCatalog.pages.find(entry => entry.id === pageId);
    if (!page) return;
    const custom = page.id.startsWith("custom-page:");
    const prompt = custom
      ? "حذف الصفحة المخصصة من الكتالوج وإزالة ربطها من جميع الأنظمة والمجالات؟"
      : "إزالة الصفحة من جميع الأنظمة والمجالات وإخفاؤها؟ لن تُحذف الشاشة الأصلية أو بياناتها وسجلاتها.";
    if (!window.confirm(prompt)) return;
    setSystemCatalog(current => removePageFromEverywhere(current, pageId));
    setMessage(custom
      ? "تم حذف تعريف الصفحة المخصصة وإزالة كل روابطها."
      : "تم إخفاء الصفحة وإزالة ربطها من كل الأنظمة. بياناتها الأصلية ما زالت محفوظة.");
  }

  function toggleDomainPage(domainId: string, pageId: string, checked: boolean) {
    setSystemCatalog(current => ({ ...current, customDomains: current.customDomains.map(domain => domain.id === domainId
      ? { ...domain, pageIds: checked ? [...new Set([...domain.pageIds, pageId])] : domain.pageIds.filter(id => id !== pageId) }
      : domain) }));
  }

  function addCustomSystem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newSystemName.trim();
    const targetPage = newSystemTarget;
    if (!name || !targetPage) return;
    const key = "custom-" + Date.now();
    const targetId = "page:" + targetPage;
    setSystemCatalog(current => ({ ...current, systems: [...current.systems, { key, name, targetPage, enabled: true, pageIds: [targetId], dashboardCards: [] }] }));
    setNewSystemName(""); setNewSystemTarget("");
  }

  function addCustomDomain(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newDomainName.trim();
    if (!name) return;
    if (systemCatalog.customDomains.some(domain =>
      domain.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase() ||
      (domain.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === name.toLocaleLowerCase())
    )) {
      setMessage("اسم المجال مستخدم حاليًا أو محفوظ كاسم سابق لمجال آخر. اختر اسمًا مختلفًا.");
      return;
    }
    setSystemCatalog(current => ({ ...current, customDomains: [...current.customDomains, { id: "domain-" + Date.now(), name, enabled: true, pageIds: [] }] }));
    setNewDomainName("");
    setMessage("تمت إضافة المجال. سيُحفظ تلقائيًا خلال لحظات.");
  }

  function addCustomPage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = newPageLabel.trim();
    const targetPage = newPageTarget === "__external__" ? "external:" + newPageUrl.trim() : newPageTarget;
    if (!label || !targetPage) return;
    if (newPageTarget === "__external__") {
      let validExternalUrl = false;
      try {
        const parsedUrl = new URL(newPageUrl.trim());
        validExternalUrl = (parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:") && Boolean(parsedUrl.hostname);
      } catch {
        validExternalUrl = false;
      }
      if (!validExternalUrl) {
        setMessage("أدخل رابطًا صحيحًا يبدأ بـ https:// أو http:// ويحتوي على اسم موقع صالح.");
        return;
      }
    }
    const pageId = "custom-page:" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    const group = newPageGroup.trim() || "صفحات مخصصة";
    const newPage = { id: pageId, label, targetPage, group, enabled: true, kind: newPageTarget === "__external__" ? "external" as const : "internal" as const, sortOrder: systemCatalog.pages.length, contentLabels: {} };
    setSystemCatalog(current => ({
      ...current,
      pages: [...current.pages, newPage],
      groupOrder: current.groupOrder.includes(group) ? current.groupOrder : [...current.groupOrder, group],
      groupIcons: current.groupIcons[group] ? current.groupIcons : { ...current.groupIcons, [group]: "📁" },
      customDomains: current.customDomains.map(domain => newPageDomainTarget === "domain:" + domain.id
        ? { ...domain, pageIds: [...new Set([...domain.pageIds, pageId])] }
        : domain),
      systems: current.systems.map(system => newPageDomainTarget === "system:" + system.key
        ? { ...system, pageIds: [...new Set([...system.pageIds, pageId])] }
        : system)
    }));
    setNewPageLabel(""); setNewPageTarget(""); setNewPageUrl(""); setNewPageDomainTarget(""); setNewPageGroup("صفحات مخصصة");
    setMessage("تمت إضافة الصفحة وربطها بالمجال المحدد. جارٍ الحفظ تلقائيًا.");
  }

  async function uploadTrainingVideo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trainingFile || !trainingTitle.trim()) { setMessage("اكتب اسم الدرس واختر ملف الفيديو."); return; }
    setBusy(true); setMessage("");
    try {
      const uploadId = crypto.randomUUID();
      const chunkSize = 3 * 1024 * 1024;
      const totalChunks = Math.ceil(trainingFile.size / chunkSize);
      let uploadedVideo: {id:string;title:string;filename:string;size:number;createdAt:string} | null = null;
      for (let index = 0; index < totalChunks; index++) {
        const chunk = trainingFile.slice(index * chunkSize, Math.min(trainingFile.size, (index + 1) * chunkSize), trainingFile.type);
        const body = new FormData();
        body.set("title", trainingTitle.trim()); body.set("uploadId", uploadId); body.set("filename", trainingFile.name);
        body.set("contentType", trainingFile.type); body.set("totalBytes", String(trainingFile.size));
        body.set("chunkIndex", String(index)); body.set("totalChunks", String(totalChunks)); body.set("chunk", chunk, trainingFile.name);
        const response = await fetch("/api/owner-admin/training-videos", { method: "POST", headers: { Authorization: "Bearer " + token }, body });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر رفع الفيديو.");
        setTrainingProgress(Math.round(((index + 1) / totalChunks) * 100));
        if (data.video) uploadedVideo = data.video;
      }
      if (!uploadedVideo) throw new Error("لم يكتمل حفظ الفيديو.");
      setTrainingVideos(current => [uploadedVideo!, ...current]); setTrainingTitle(""); setTrainingFile(null);
      const fileInput = document.getElementById("owner-training-file") as HTMLInputElement | null; if (fileInput) fileInput.value = "";
      setMessage("تم رفع الفيديو وإضافته إلى قائمة الدروس.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر رفع الفيديو."); }
    finally { setBusy(false); setTrainingProgress(0); }
  }
  async function deleteTrainingVideo(id: string) {
    if (!window.confirm("هل تريد حذف هذا الدرس؟")) return;
    setBusy(true);
    try { const response = await fetch("/api/owner-admin/training-videos?id=" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + token } }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "تعذر حذف الفيديو."); setTrainingVideos(current => current.filter(video => video.id !== id)); setMessage("تم حذف الدرس."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حذف الفيديو."); }
    finally { setBusy(false); }
  }

  async function saveTrialDuration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const data = await api("/api/owner-admin/settings", { method: "PUT", body: JSON.stringify({ trialDuration: { value: trialValue, unit: trialUnit } }) });
      setTrialValue(data.trialDuration.value); setTrialUnit(data.trialDuration.unit);
      setMessage("تم حفظ مدة التجربة. سيُعاد احتساب المتبقي للأجهزة التي لم تُفعّل بعد.");
      await refresh(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ مدة التجربة.");
    } finally { setBusy(false); }
  }

  async function saveSupportLinks(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const data = await api("/api/owner-admin/settings", { method: "PUT", body: JSON.stringify({ whatsapp, facebookUrl }) });
      setWhatsapp(data.whatsapp ?? whatsapp.replace(/\D/g, ""));
      setFacebookUrl(data.facebookUrl ?? facebookUrl.trim());
      setMessage("تم حفظ روابط التواصل مع الدعم.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ روابط التواصل.");
    } finally { setBusy(false); }
  }

  async function saveOwnerProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newOwnerPassword && newOwnerPassword !== confirmOwnerPassword) {
      setMessage("تأكيد كلمة المرور الجديدة غير متطابق.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const data = await api("/api/owner-admin/profile", {
        method: "PUT",
        body: JSON.stringify({
          currentPassword: currentOwnerPassword,
          email: nextOwnerEmail,
          newPassword: newOwnerPassword || undefined
        })
      });
      window.sessionStorage.setItem("rrr-owner-admin-token", data.token);
      window.sessionStorage.setItem("rrr-owner-admin-name", data.email);
      setToken(data.token);
      setAdminName(data.email);
      setOwnerEmail(data.email);
      setNextOwnerEmail(data.email);
      setCurrentOwnerPassword("");
      setNewOwnerPassword("");
      setConfirmOwnerPassword("");
      setMessage("تم تحديث البريد وكلمة المرور بنجاح.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تحديث حساب المالك.");
    } finally { setBusy(false); }
  }

  function logout() {
    window.sessionStorage.removeItem("rrr-owner-admin-token");
    window.sessionStorage.removeItem("rrr-owner-admin-name");
    setToken(""); setLoggedIn(false); setAdminName(""); setDevices([]); setCodes([]);
    catalogReadyRef.current = false; savedCatalogJsonRef.current = ""; latestCatalogJsonRef.current = ""; setCatalogSaveState("saved");
  }

  const filtered = devices.filter((device) => {
    const search = query.trim().toLowerCase();
    const matchesQuery = !search || [device.name, device.username, device.deviceId, device.accountId || "", device.storeId || ""].some(value => value.toLowerCase().includes(search));
    const matchesPlatform = platformFilter === "all" || device.platform === platformFilter;
    const matchesStatus = statusFilter === "all" || device.status === statusFilter;
    return matchesQuery && matchesPlatform && matchesStatus;
  });
  const stats = {
    total: devices.length,
    web: devices.filter(x => x.platform === "web").length,
    windows: devices.filter(x => x.platform === "windows").length,
    blocked: devices.filter(x => x.status === "blocked").length
  };
  const ownerNavigation = [
    { id: "overview", label: "نظرة عامة", icon: "⌂" },
    { id: "profile", label: "حساب المالك", icon: "👤" },
    { id: "catalog", label: "الأنظمة والألوان", icon: "🧩" },
    { id: "trial", label: "مدة التجربة", icon: "⏱" },
    { id: "training", label: "الفيديوهات التعليمية", icon: "▶" },
    { id: "support", label: "التواصل مع الدعم", icon: "💬" },
    { id: "codes", label: "أكواد التفعيل", icon: "🔑" },
    { id: "devices", label: "الأجهزة", icon: "💻" },
    { id: "scale", label: "قراءة الميزان", icon: "⚖️" },
    { id: "accounts", label: "حسابات المالكين والمديرين", icon: "🏢" }
  ];

  return (
    <main className="owner-admin-shell" dir="rtl" style={{ minHeight: "100vh", background: "#f7f3ff", color: "#24163d", padding: "26px 18px", fontFamily: "Tahoma,Arial,sans-serif" }}>
      <div className="owner-admin-content" style={{ maxWidth: 1320, margin: "0 auto", display: "grid", gap: 18 }}>
        {!loggedIn ? (
          <section style={{ ...panel, maxWidth: 460, width: "100%", margin: "8vh auto 0", padding: 28 }}>
            <div className="owner-brand-lockup"><span className="owner-brand-mark"><SystemLogo /></span><span><strong>السيستم</strong><small>لوحة إدارة المالك</small></span></div>
            <h1 style={{ margin: "18px 0 6px", fontSize: 25 }}>لوحة المالك</h1>
            <p style={{ color: "#68798e", lineHeight: 1.8, margin: "0 0 22px" }}>إدارة المجالات والأنظمة والصفحات والأجهزة والتراخيص من مكان واحد.</p>
            <form onSubmit={login} style={{ display: "grid", gap: 13 }}>
              <label style={{ display: "grid", gap: 6 }}>البريد الإلكتروني / اسم الدخول الحالي<input style={input} autoComplete="username" placeholder="ffgg35646@gmail.com" value={username} onChange={e => setUsername(e.target.value)} required /></label>
              <label style={{ display: "grid", gap: 6 }}>كلمة المرور<input style={input} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
              <button style={{ ...primary, minHeight: 46 }} disabled={busy}>{busy ? "جارٍ التحقق..." : "دخول لوحة المالك"}</button>
            </form>
            {message && <p role="alert" style={{ color: "#b42318", lineHeight: 1.8 }}>{message}</p>}
          </section>
        ) : (
          <>
            <header className="owner-admin-header" style={{ ...panel, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div className="owner-brand-lockup"><span className="owner-brand-mark"><SystemLogo /></span><span><strong>السيستم</strong><small>لوحة المالك · {adminName}</small></span></div>
              <a href="/admin/email" style={{ ...secondary, textDecoration: "none", display: "inline-block" }}>إعدادات Gmail</a>
              <button style={secondary} onClick={logout}>تسجيل خروج المالك</button>
            </header>

            <nav aria-label="أقسام لوحة المالك" className="owner-admin-nav">
              {ownerNavigation.map(section => (
                <button
                  key={section.id}
                  type="button"
                  className={activeSection === section.id ? "active" : ""}
                  aria-current={activeSection === section.id ? "page" : undefined}
                  onClick={() => setActiveSection(section.id)}
                >
                  <span>{section.icon}</span>{section.label}
                </button>
              ))}
            </nav>
            <div className="owner-admin-page-heading">
              <span>لوحة تحكم المالك</span>
              <h1>{ownerNavigation.find(section => section.id === activeSection)?.label || "نظرة عامة"}</h1>
            </div>

{activeSection === "profile" && (
            <section id="owner-profile" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 12 }}>
              <div>
                <h2 style={{ margin: "0 0 5px" }}>بيانات حساب المالك</h2>
                <p style={{ margin: 0, color: "#718096" }}>البريد الحالي: {ownerEmail}. يمكنك تغييره أو تعيين كلمة مرور جديدة. يلزم إدخال كلمة المرور الحالية لتأكيد أي تعديل.</p>
              </div>
              <form onSubmit={saveOwnerProfile} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, alignItems: "end" }}>
                <label style={{ display: "grid", gap: 6 }}>البريد الإلكتروني الجديد
                  <input style={input} type="email" autoComplete="email" value={nextOwnerEmail} onChange={e => setNextOwnerEmail(e.target.value)} required />
                </label>
                <label style={{ display: "grid", gap: 6 }}>كلمة المرور الحالية
                  <input style={input} type="password" autoComplete="current-password" value={currentOwnerPassword} onChange={e => setCurrentOwnerPassword(e.target.value)} required />
                </label>
                <label style={{ display: "grid", gap: 6 }}>كلمة المرور الجديدة (اختياري)
                  <input style={input} type="password" autoComplete="new-password" minLength={12} maxLength={128} value={newOwnerPassword} onChange={e => setNewOwnerPassword(e.target.value)} />
                </label>
                <label style={{ display: "grid", gap: 6 }}>تأكيد كلمة المرور الجديدة
                  <input style={input} type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirmOwnerPassword} onChange={e => setConfirmOwnerPassword(e.target.value)} />
                </label>
                <button style={{ ...primary, minHeight: 44 }} disabled={busy}>حفظ بيانات حساب المالك</button>
              </form>
            </section>
)}

{activeSection === "overview" && (
            <div id="owner-overview" className="owner-admin-stats" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
              {[
                ["كل الأجهزة", stats.total], ["أجهزة الويب", stats.web],
                ["أجهزة Windows", stats.windows], ["الأجهزة المحظورة", stats.blocked]
              ].map(([label, value]) => <div key={label} style={{ ...panel, padding: 17 }}><small style={{ color: "#718096" }}>{label}</small><strong style={{ display: "block", fontSize: 27, marginTop: 6 }}>{value}</strong></div>)}
            </div>
)}

{activeSection === "catalog" && (
            <section id="owner-catalog" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                <div className="owner-section-heading"><div><h2 style={{margin:"0 0 5px"}}>إدارة الأنظمة والصفحات والمجالات</h2><p style={{margin:0,color:"#718096",lineHeight:1.8}}>أضف المجالات التي تريد إظهارها للمستخدمين، وأنشئ صفحات داخلية أو روابط خارجية واربط كل صفحة بالمجال المناسب. التغييرات تُحفظ تلقائيًا وتظهر عند فتح اختيار المجال أو تحديثه.</p></div></div>
                <div className="owner-catalog-actions"><span className="owner-save-status" data-state={catalogSaveState} role="status">{catalogSaveState === "saving" ? "جارٍ الحفظ تلقائيًا…" : catalogSaveState === "error" ? "تعذر الحفظ — اضغط حفظ الآن" : "كل التغييرات محفوظة تلقائيًا"}</span><button style={primary} disabled={busy || catalogSaveState === "saving"} onClick={()=>void saveSystemCatalog()}>حفظ الآن</button></div>
              </div>
              <section style={{border:"1px solid #d9d0eb",borderRadius:13,padding:15,background:"#faf8fd",display:"grid",gap:12}}>
                <div>
                  <h3 style={{margin:"0 0 5px",color:"#49338f"}}>التحكم في ألوان البرنامج بالكامل</h3>
                  <p style={{margin:0,color:"#667085",fontSize:13,lineHeight:1.8}}>غيّر ألوان خلفية الصفحات والكروت والقائمة الجانبية والأزرار والسلايدر والعناصر النشطة. التعديلات تُحفظ تلقائيًا وتظهر في واجهة البرنامج للمستخدمين.</p>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
                  {([
                    ["background","خلفية البرنامج"],
                    ["surface","خلفية الكروت والنوافذ"],
                    ["sidebar","القائمة الجانبية"],
                    ["primary","الأزرار الرئيسية"],
                    ["accent","السلايدر والتحديد والتنبيهات"],
                    ["text","لون النصوص"],
                    ["button","لون الأزرار"],
                    ["successMessage","لون رسائل النجاح"]
                  ] as Array<[keyof PlatformAppearance,string]>).map(([key,label])=><label key={key} style={{display:"flex",alignItems:"center",gap:10,padding:10,border:"1px solid #e5e0ef",borderRadius:10,background:"#fff",fontSize:13,fontWeight:700}}>
                    <input type="color" aria-label={label} value={systemCatalog.appearance?.[key] || DEFAULT_PLATFORM_CATALOG.appearance[key]} onChange={e=>updateAppearance(key,e.target.value)} style={{width:43,height:38,padding:2,border:"1px solid #d8d2e3",borderRadius:8,background:"#fff",cursor:"pointer"}}/>
                    <span style={{flex:1}}>{label}<small style={{display:"block",fontSize:10,fontWeight:400,color:"#7a7487"}}>{systemCatalog.appearance?.[key] || DEFAULT_PLATFORM_CATALOG.appearance[key]}</small></span>
                  </label>)}
                </div>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                  <button type="button" style={secondary} onClick={()=>setSystemCatalog(current=>({...current,appearance:{...DEFAULT_PLATFORM_CATALOG.appearance}}))}>استعادة الألوان الافتراضية</button>
                  <span style={{fontSize:11,color:catalogSaveState==="error"?"#b42318":"#667085"}}>{catalogSaveState==="saving"?"جارٍ حفظ الألوان…":catalogSaveState==="error"?"تعذر حفظ الألوان": "الألوان تحفظ تلقائيًا"}</span>
                </div>
              </section>
              <div style={{display:"grid",gap:12}}>
                <h3 style={{margin:"8px 0 0"}}>إضافة نظام أو مجال جديد</h3>
                <form onSubmit={addCustomSystem} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:8}}>
                  <input style={input} placeholder="اسم النظام الجديد" value={newSystemName} onChange={e=>setNewSystemName(e.target.value)} required/>
                  <select style={input} value={newSystemTarget} onChange={e=>setNewSystemTarget(e.target.value)} required><option value="">اختر الشاشة الوظيفية الأساسية</option>{systemCatalog.pages.filter(page=>page.enabled&&!page.targetPage.startsWith("external:")).map(page=><option key={page.id} value={page.targetPage}>{page.label}</option>)}</select>
                  <button style={primary} type="submit">إضافة النظام</button>
                </form>
                <h3 style={{margin:"8px 0 0"}}>الأنظمة الجاهزة</h3>
                {systemCatalog.systems.map(system=><details className="owner-admin-detail" key={system.key} style={{border:"1px solid #e4eaf1",borderRadius:10,padding:12,background:"#fbfdff"}}>
                  <summary style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",fontWeight:700}}>
                    <input type="checkbox" checked={system.enabled} onChange={e=>setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,enabled:e.target.checked}:x)}))}/>
                    <span>{system.name}</span><small style={{color:"#718096",fontWeight:400}}>({system.pageIds.length} صفحة)</small>
                  </summary>
                  <label style={{display:"grid",gap:5,margin:"12px 0"}}>اسم النظام الظاهر<input style={input} value={system.name} aria-label={"اسم النظام الظاهر: "+system.name} onChange={e=>{const nextName=e.target.value;if(!nextName.trim())return;setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,name:nextName}:x)}));}}/></label>
                  <section style={{display:"grid",gap:9,padding:12,border:"1px solid #e4d7f5",borderRadius:10,background:"#faf8ff",marginBottom:12}}>
                    <label style={{display:"flex",alignItems:"center",gap:9,fontWeight:700}}>
                      <input type="checkbox" checked={system.maintenanceMode===true} onChange={e=>setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,maintenanceMode:e.target.checked}:x)}))}/>
                      إيقاف النظام مؤقتًا وإظهار رسالة للمستخدمين
                    </label>
                    <label style={{display:"grid",gap:5,fontSize:13,fontWeight:600}}>الرسالة التي تظهر للمستخدم
                      <textarea style={{...input,minHeight:76,resize:"vertical"}} value={system.maintenanceMessage||""} onChange={e=>setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,maintenanceMessage:e.target.value}:x)}))} placeholder="مثال: نظام الملابس غير متاح حاليًا، سنعود قريبًا." maxLength={300}/>
                    </label>
                    <small style={{color:"#6b5b82"}}>الإيقاف المؤقت لا يحذف النظام أو بياناته، ويمكن إعادة تشغيله في أي وقت.</small>
                  </section>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,margin:"10px 0 14px",padding:12,border:"1px solid #e8e2f0",borderRadius:10,background:"#fff"}}>
                    <label style={{display:"grid",gap:5,fontSize:12,fontWeight:700}}>اسم خانة اسم النشاط<input style={input} value={system.businessNameLabel || "اسم النشاط"} maxLength={60} onChange={e=>setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,businessNameLabel:e.target.value}:x)}))}/></label>
                    <label style={{display:"grid",gap:5,fontSize:12,fontWeight:700}}>اسم خانة التخصص<input style={input} value={system.businessSpecializationLabel || "التخصص"} maxLength={60} onChange={e=>setSystemCatalog(current=>({...current,systems:current.systems.map(x=>x.key===system.key?{...x,businessSpecializationLabel:e.target.value}:x)}))}/></label>
                  </div>
                  <p style={{margin:"4px 0 8px",fontSize:13,color:"#667085",lineHeight:1.8}}>اختر الصفحات التي تظهر داخل هذا النظام. ويمكنك كتابة اسم مخصص لكل صفحة هنا فقط؛ اترك الاسم فارغًا ليظل الاسم الافتراضي كما هو في باقي الأنظمة.</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(290px,1fr))",gap:8}}>
                    {systemCatalog.pages.filter(p=>p.enabled).map(page=>{
                      const assigned = system.pageIds.includes(page.id);
                      return <div key={page.id} style={{display:"grid",gridTemplateColumns:"minmax(120px,.8fr) minmax(150px,1fr)",gap:8,alignItems:"center",padding:"7px 8px",border:"1px solid #e8e2f0",borderRadius:9,background:"#fff"}}>
                        <label style={{display:"flex",alignItems:"center",gap:7,fontSize:13,minWidth:0}}><input type="checkbox" checked={assigned} onChange={e=>toggleSystemPage(system.key,page.id,e.target.checked)}/><span>{page.label}</span></label>
                        <input style={input} aria-label={"الاسم المخصص لصفحة "+page.label+" في "+system.name} value={system.pageLabels?.[page.id] || ""} placeholder={"الافتراضي: "+page.label} disabled={!assigned} maxLength={80} onChange={e=>updateSystemPageLabel(system.key,page.id,e.target.value)}/>
                      </div>;
                    })}
                  </div>
                  {system.key.startsWith("custom-")&&<div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button type="button" className="owner-danger-button" style={{...secondary,color:"#b42318"}} onClick={()=>deleteCustomSystem(system.key)}>حذف النظام المخصص</button></div>}
                </details>)}
                <h3 style={{margin:"8px 0 0"}}>المجالات التي تظهر للمستخدمين</h3>
                <form onSubmit={addCustomDomain} style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <input style={{...input,flex:"1 1 240px"}} placeholder="مثال: مركز صيانة أجهزة" value={newDomainName} onChange={e=>setNewDomainName(e.target.value)} required/>
                  <button style={primary} type="submit">إضافة مجال</button>
                </form>
                {systemCatalog.customDomains.map(domain=><details className="owner-admin-detail" key={domain.id} style={{border:"1px solid #e4eaf1",borderRadius:10,padding:12}}>
                  <summary style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",fontWeight:700}}>
                    <input type="checkbox" checked={domain.enabled} onChange={e=>setSystemCatalog(current=>({...current,customDomains:current.customDomains.map(x=>x.id===domain.id?{...x,enabled:e.target.checked}:x)}))}/>
                    {domain.name} <small style={{color:"#718096",fontWeight:400}}>({domain.pageIds.length} صفحة)</small>
                  </summary>
                  <div style={{display:"flex",gap:8,margin:"12px 0"}}>
                    <input style={input} value={domain.name} onFocus={() => { domainNameEditStartRef.current[domain.id] = domain.name; }} onChange={e=>{
                      const nextName = e.target.value;
                      if (!nextName.trim()) return;
                      if (systemCatalog.customDomains.some(other => other.id !== domain.id && (
                        other.name.trim().toLocaleLowerCase() === nextName.trim().toLocaleLowerCase() ||
                        (other.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === nextName.trim().toLocaleLowerCase())
                      ))) {
                        setMessage("اسم المجال مستخدم حاليًا أو محفوظ كاسم سابق لمجال آخر.");
                        return;
                      }
                      setSystemCatalog(current=>({...current,customDomains:current.customDomains.map(x=>x.id===domain.id?{...x,name:nextName}:x)}));
                    }} onBlur={() => {
                      const originalName = domainNameEditStartRef.current[domain.id]?.trim();
                      delete domainNameEditStartRef.current[domain.id];
                      if (!originalName || originalName.toLocaleLowerCase() === domain.name.trim().toLocaleLowerCase()) return;
                      setSystemCatalog(current=>({...current,customDomains:current.customDomains.map(x=>{
                        if (x.id !== domain.id) return x;
                        const aliases = [...new Set([...(x.aliases || []), originalName].filter(alias => alias && alias.toLocaleLowerCase() !== x.name.trim().toLocaleLowerCase()))].slice(-20);
                        return { ...x, aliases };
                      })}));
                    }}/>
                    <button type="button" className="owner-danger-button" style={{...secondary,color:"#b42318"}} onClick={()=>setSystemCatalog(current=>({...current,customDomains:current.customDomains.filter(x=>x.id!==domain.id)}))}>حذف</button>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,margin:"10px 0 14px",padding:12,border:"1px solid #e8e2f0",borderRadius:10,background:"#fff"}}>
                    <label style={{display:"grid",gap:5,fontSize:12,fontWeight:700}}>اسم خانة اسم النشاط<input style={input} value={domain.businessNameLabel || "اسم النشاط"} maxLength={60} onChange={e=>setSystemCatalog(current=>({...current,customDomains:current.customDomains.map(x=>x.id===domain.id?{...x,businessNameLabel:e.target.value}:x)}))}/></label>
                    <label style={{display:"grid",gap:5,fontSize:12,fontWeight:700}}>اسم خانة التخصص<input style={input} value={domain.businessSpecializationLabel || "التخصص"} maxLength={60} onChange={e=>setSystemCatalog(current=>({...current,customDomains:current.customDomains.map(x=>x.id===domain.id?{...x,businessSpecializationLabel:e.target.value}:x)}))}/></label>
                  </div>
                  <p style={{margin:"4px 0 8px",fontSize:13,color:"#667085",lineHeight:1.8}}>اكتب اسمًا مخصصًا للصفحات التابعة لهذا المجال فقط. اترك الخانة فارغة للاحتفاظ بالاسم الافتراضي.</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(290px,1fr))",gap:8}}>
                    {systemCatalog.pages.filter(p=>p.enabled).map(page=>{
                      const assigned = domain.pageIds.includes(page.id);
                      return <div key={page.id} style={{display:"grid",gridTemplateColumns:"minmax(120px,.8fr) minmax(150px,1fr)",gap:8,alignItems:"center",padding:"7px 8px",border:"1px solid #e8e2f0",borderRadius:9,background:"#fff"}}>
                        <label style={{display:"flex",alignItems:"center",gap:7,fontSize:13,minWidth:0}}><input type="checkbox" checked={assigned} onChange={e=>toggleDomainPage(domain.id,page.id,e.target.checked)}/><span>{page.label}</span></label>
                        <input style={input} aria-label={"الاسم المخصص لصفحة "+page.label+" في "+domain.name} value={domain.pageLabels?.[page.id] || ""} placeholder={"الافتراضي: "+page.label} disabled={!assigned} maxLength={80} onChange={e=>updateDomainPageLabel(domain.id,page.id,e.target.value)}/>
                      </div>;
                    })}
                  </div>
                </details>)}
                <h3 style={{margin:"8px 0 0"}}>ترتيب القوائم وأيقوناتها</h3>
                <p style={{margin:0,fontSize:13,color:"#667085"}}>حدّد رقم ترتيب كل مجموعة، ويمكنك أيضًا تغيير أيقونتها. الترتيب مستقل عن ترتيب الصفحات.</p>
                <div style={{display:"grid",gap:6}}>
                  {systemCatalog.groupOrder.map((group,index)=><div key={group} style={{display:"grid",gridTemplateColumns:"minmax(150px,1fr) 80px auto",gap:8,alignItems:"center",padding:7,border:"1px solid #e8e2f0",borderRadius:9,background:"#fff"}}>
                    <b style={{fontSize:13}}>{group}</b>
                    <input style={{...input,textAlign:"center"}} aria-label={"أيقونة مجموعة "+group} value={systemCatalog.groupIcons?.[group]||"📁"} maxLength={8} onChange={e=>setSystemCatalog(current=>({...current,groupIcons:{...current.groupIcons,[group]:e.target.value}}))}/>
                    <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12}}>الترتيب <input type="number" min={1} max={systemCatalog.groupOrder.length} step={1} style={{...input,width:68,textAlign:"center"}} value={index+1} aria-label={"ترتيب مجموعة "+group} onChange={e=>{const target=Number(e.target.value);if(!Number.isInteger(target)||target<1)return;setSystemCatalog(current=>{const next=[...current.groupOrder];const from=next.indexOf(group);if(from<0)return current;next.splice(from,1);next.splice(Math.min(target-1,next.length),0,group);return {...current,groupOrder:next};});}}/></label>
                  </div>)}
                </div>
                <h3 style={{margin:"8px 0 0"}}>إدارة الصفحات وربطها بالمجالات</h3>
                <form onSubmit={addCustomPage} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:8}}>
                  <input style={input} placeholder="اسم الصفحة الجديد" value={newPageLabel} onChange={e=>setNewPageLabel(e.target.value)} required/>
                  <input style={input} placeholder="اسم مجموعة القائمة (يمكن إنشاء مجموعة جديدة)" value={newPageGroup} onChange={e=>setNewPageGroup(e.target.value)} />
                  <select style={input} value={newPageTarget} onChange={e=>setNewPageTarget(e.target.value)} required><option value="">نوع الصفحة / الشاشة</option><option value="__external__">رابط موقع خارجي</option>{Object.values(PAGE_GROUPS).flat().filter((v,i,a)=>a.indexOf(v)===i).map(page=><option key={page} value={page}>{page}</option>)}</select>
                  {newPageTarget === "__external__" && <input style={{...input,direction:"ltr",textAlign:"left"}} type="url" placeholder="https://example.com" value={newPageUrl} onChange={e=>setNewPageUrl(e.target.value)} required/>}
                  <select style={input} value={newPageDomainTarget} onChange={e=>setNewPageDomainTarget(e.target.value)}><option value="">ربط الصفحة بمجال أو نظام (اختياري)</option>{systemCatalog.customDomains.length > 0 && <optgroup label="المجالات المخصصة">{systemCatalog.customDomains.map(domain=><option key={domain.id} value={"domain:"+domain.id}>{domain.name}</option>)}</optgroup>}<optgroup label="الأنظمة">{systemCatalog.systems.map(system=><option key={system.key} value={"system:"+system.key}>{system.name}</option>)}</optgroup></select>
                  <button style={primary} type="submit">إضافة وربط الصفحة</button>
                </form>
                <p style={{margin:"0 0 6px",fontSize:13,color:"#667085"}}>غيّر رقم ترتيب الصفحة من خانة الترتيب، وغيّر اسمها من حقل الاسم. زر الإزالة العامة يخفي الصفحة من كل الأنظمة والمجالات؛ أما إلغاء تحديدها داخل نظام بعينه فيزيلها من ذلك النظام فقط.</p>
                <div className="owner-admin-page-list" style={{display:"grid",gap:7}}>
                  {systemCatalog.pages.slice().sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0)).map((page,index,orderedPages)=><div className="owner-admin-page-row" key={page.id} style={{display:"grid",gridTemplateColumns:"auto minmax(130px,1fr) 64px minmax(140px,1fr) auto auto",gap:8,alignItems:"center",borderBottom:"1px solid #edf1f5",padding:"7px 0"}}>
                    <input aria-label={"تفعيل الصفحة: "+page.label} type="checkbox" checked={page.enabled} onChange={e=>setSystemCatalog(current=>({...current,pages:current.pages.map(x=>x.id===page.id?{...x,enabled:e.target.checked}:x)}))}/>
                    <input style={input} aria-label={"الاسم الظاهر للصفحة: "+page.label} placeholder="الاسم الظاهر في القائمة" value={page.label} onChange={e=>{const nextLabel=e.target.value;if(!nextLabel.trim())return;setSystemCatalog(current=>({...current,pages:current.pages.map(x=>x.id===page.id?{...x,label:nextLabel}:x)}));}}/>
                    <input style={{...input,textAlign:"center"}} aria-label={"أيقونة الصفحة: "+page.label} value={page.icon || ""} placeholder="📄" maxLength={8} onChange={e=>setSystemCatalog(current=>({...current,pages:current.pages.map(x=>x.id===page.id?{...x,icon:e.target.value}:x)}))}/>
                    <small style={{color:"#718096",direction:page.targetPage.startsWith("external:")?"ltr":"rtl",textAlign:page.targetPage.startsWith("external:")?"left":"right"}}>{page.targetPage.startsWith("external:") ? "رابط خارجي: " + page.targetPage.slice(9) : "تفتح الشاشة: " + page.targetPage}</small>
                    <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12,whiteSpace:"nowrap"}}>الترتيب <input type="number" min={1} max={orderedPages.length} step={1} style={{...input,width:68,textAlign:"center"}} value={index+1} aria-label={"ترتيب الصفحة "+page.label} onChange={e=>{const target=Number(e.target.value);if(!Number.isInteger(target)||target<1)return;setSystemCatalog(current=>{const ordered=current.pages.slice().sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0));const from=ordered.findIndex(item=>item.id===page.id);if(from<0)return current;const [moving]=ordered.splice(from,1);ordered.splice(Math.min(target-1,ordered.length),0,moving);const positions=new Map(ordered.map((item,i)=>[item.id,i+1]));return {...current,pages:current.pages.map(item=>({...item,sortOrder:positions.get(item.id)??item.sortOrder??0}))};});}}/></label>
                    <button type="button" className="owner-danger-button" style={{...secondary,color:"#b42318",whiteSpace:"nowrap"}} onClick={()=>removePageGlobally(page.id)}>{page.id.startsWith("custom-page:")?"حذف الصفحة المخصصة":"إزالة من جميع الأنظمة"}</button>
                    <details style={{gridColumn:"1 / -1",background:"#faf8fd",borderRadius:9,padding:10}}>
                      <summary style={{cursor:"pointer",fontWeight:700}}>تخصيص النصوص داخل هذه الصفحة فقط</summary>
                      <p style={{fontSize:12,color:"#667085",margin:"8px 0"}}>اكتب النص الأصلي كما يظهر في عنوان أو تسمية حقل أو رأس جدول، ثم اكتب البديل. سيظهر التغيير في هذه الصفحة فقط.</p>
                      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:7,marginBottom:8}}>
                        <input style={input} value={contentLabelKey} onChange={e=>setContentLabelKey(e.target.value)} placeholder="النص الأصلي كما يظهر"/>
                        <input style={input} value={contentLabelValue} onChange={e=>setContentLabelValue(e.target.value)} placeholder="النص البديل"/>
                        <button type="button" style={primary} disabled={!contentLabelKey.trim()||!contentLabelValue.trim()} onClick={()=>{setSystemCatalog(current=>({...current,pages:current.pages.map(item=>item.id===page.id?{...item,contentLabels:{...(item.contentLabels||{}),[contentLabelKey.trim()]:contentLabelValue.trim()}}:item)}));setContentLabelKey("");setContentLabelValue("");}}>إضافة / حفظ التسمية</button>
                      </div>
                      {Object.entries(page.contentLabels||{}).map(([from,to])=><div key={from} style={{display:"flex",gap:8,alignItems:"center",justifyContent:"space-between",padding:"5px 0",borderTop:"1px solid #e8e2f0"}}><span style={{fontSize:12}}>{from} ← <b>{to}</b></span><button type="button" style={{...secondary,color:"#b42318"}} onClick={()=>setSystemCatalog(current=>({...current,pages:current.pages.map(item=>item.id===page.id?{...item,contentLabels:Object.fromEntries(Object.entries(item.contentLabels||{}).filter(([key])=>key!==from))}:item)}))}>إزالة</button></div>)}
                    </details>
                  </div>)}
                </div>
              </div>
            </section>
)}

{activeSection === "training" && (
            <section id="owner-training" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>إدارة الفيديوهات التعليمية</h2><p style={{ margin: 0, color: "#718096" }}>ارفع فيديو كل درس واكتب اسمه. ستظهر الدروس للزوار في صفحة تعليمية مرتبة تحت بعضها مثل الكورس.</p></div>
              <form onSubmit={uploadTrainingVideo} style={{ display: "grid", gridTemplateColumns: "minmax(180px,1fr) minmax(220px,1.4fr) auto", gap: 10, alignItems: "end" }}>
                <label style={{ display: "grid", gap: 6 }}>اسم الدرس<input style={input} value={trainingTitle} onChange={e=>setTrainingTitle(e.target.value)} maxLength={120} required placeholder="مثال: إنشاء أول فاتورة"/></label>
                <label style={{ display: "grid", gap: 6 }}>ملف الفيديو<input id="owner-training-file" style={input} type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime" onChange={e=>setTrainingFile(e.target.files?.[0]||null)} required/></label>
                <button style={primary} disabled={busy||!trainingFile||!trainingTitle.trim()}>{busy ? "جارٍ الرفع " + trainingProgress + "%" : "رفع الدرس"}</button>
              </form>
              <small style={{ color: "#718096" }}>يتم حفظ الفيديو في تخزين MongoDB GridFS، ويمكن رفع ملفات كبيرة دون وضع الفيديو داخل مستند واحد.</small>
              <div style={{ display: "grid", gap: 8 }}>
                {trainingVideos.map((video,index)=><div key={video.id} style={{ display:"flex",alignItems:"center",gap:12,padding:12,border:"1px solid #e5eaf0",borderRadius:10,background:"#fbfdff" }}>
                  <strong style={{width:30,height:30,display:"grid",placeItems:"center",borderRadius:9,background:"#edf3fb",color:"#315d91"}}>{index+1}</strong>
                  <span style={{flex:1,minWidth:0}}><b>{video.title}</b><small style={{display:"block",color:"#718096"}}>{video.filename} · {(video.size/1024/1024).toFixed(1)} MB</small></span>
                  <a href={"/api/training-videos/"+video.id} target="_blank" rel="noreferrer" style={{...secondary,textDecoration:"none"}}>معاينة</a>
                  <button type="button" style={{...secondary,color:"#b42318"}} disabled={busy} onClick={()=>void deleteTrainingVideo(video.id)}>حذف</button>
                </div>)}
                {!trainingVideos.length&&<p style={{color:"#718096"}}>لا توجد دروس مرفوعة حتى الآن.</p>}
              </div>
            </section>
)}
{activeSection === "trial" && (
            <section id="owner-trial" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>مدة الفترة التجريبية</h2><p style={{ margin: 0, color: "#718096" }}>حدد مدة التجربة الافتراضية للأجهزة الجديدة. يمكنك اختيار الساعات أو الأيام، والتغيير يسري أيضًا على الأجهزة التي لم تُفعّل بعد.</p></div>
              <form onSubmit={saveTrialDuration} style={{ display: "grid", gridTemplateColumns: "minmax(120px,1fr) minmax(140px,220px) auto", gap: 10 }}>
                <input style={input} type="number" min={1} max={876000} step={1} required value={trialValue} onChange={e => setTrialValue(Math.max(1, Math.min(876000, Number(e.target.value) || 1)))} />
                <select style={input} value={trialUnit} onChange={e => setTrialUnit(e.target.value as "hours" | "days")}><option value="hours">ساعة / ساعات</option><option value="days">يوم / أيام</option></select>
                <button style={primary} disabled={busy}>حفظ مدة التجربة</button>
              </form>
              <small style={{ color: "#718096" }}>المدة الافتراضية الحالية: {trialValue} {trialUnit === "hours" ? "ساعة" : "يوم"}. الحد الأعلى 876000.</small>
            </section>
)}

{activeSection === "support" && (
            <section id="owner-whatsapp" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>التواصل مع الدعم</h2><p style={{ margin: 0, color: "#718096" }}>أدخل رقم واتساب بمفتاح الدولة، وضع رابط صفحة فيسبوك. ستظهر الأيقونتان في الكارت الرئيسي للمستخدمين.</p></div>
              <form onSubmit={saveSupportLinks} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr)) auto", gap: 10, alignItems: "end" }}>
                <label style={{ display: "grid", gap: 6, color: "#526174", fontWeight: 700 }}>
                  رقم واتساب الدعم
                  <input style={{ ...input, direction: "ltr", textAlign: "left" }} inputMode="numeric" placeholder="مثال: 201xxxxxxxxx" value={whatsapp} onChange={e => setWhatsapp(e.target.value)} />
                </label>
                <label style={{ display: "grid", gap: 6, color: "#526174", fontWeight: 700 }}>
                  رابط صفحة فيسبوك
                  <input style={{ ...input, direction: "ltr", textAlign: "left" }} type="url" placeholder="https://www.facebook.com/yourpage" value={facebookUrl} onChange={e => setFacebookUrl(e.target.value)} />
                </label>
                <button style={primary} disabled={busy}>حفظ روابط التواصل</button>
              </form>
              {whatsapp && <a href={"https://wa.me/" + whatsapp.replace(/\D/g, "")} target="_blank" rel="noreferrer" style={{ color: "#087f5b", fontWeight: 700, width: "fit-content" }}>اختبار رابط واتساب</a>}
              {facebookUrl && <a href={facebookUrl} target="_blank" rel="noreferrer" style={{ color: "#2463b8", fontWeight: 700, width: "fit-content" }}>اختبار رابط فيسبوك</a>}
            </section>
)}

{activeSection === "codes" && (
            <section id="owner-codes" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div><h2 style={{ margin: "0 0 5px" }}>أكواد التفعيل</h2><p style={{ margin: 0, color: "#718096" }}>كل كود يقبل تفعيل جهاز ويب واحد وجهاز Windows واحد فقط. لا يمكن تكرار الاستخدام على نفس النوع.</p></div>
                <button style={primary} disabled={busy} onClick={() => void generateCode()}>＋ إنشاء كود تفعيل</button>
              </div>
              {newCode && <div style={{ border: "1px dashed #8aa8c5", borderRadius: 12, padding: 15, background: "#f4f8fc", display: "grid", gap: 9 }}>
                <b>الكود الجديد — انسخه واحفظه الآن</b>
                <code style={{ direction: "ltr", textAlign: "center", fontSize: 21, letterSpacing: 2, color: "#14263d", overflowWrap: "anywhere" }}>{newCode}</code>
                <button style={secondary} onClick={() => void navigator.clipboard.writeText(newCode)}>نسخ الكود</button>
              </div>}
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 650 }}>
                  <thead><tr>{["الكود", "تاريخ الإنشاء", "استخدام الويب", "استخدام Windows", "الحالة"].map(x => <th key={x} style={{ textAlign: "right", padding: 11, color: "#63748a", borderBottom: "1px solid #e5eaf0" }}>{x}</th>)}</tr></thead>
                  <tbody>{codes.map(code => <tr key={code.id}>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontFamily: "monospace" }}>•••• {code.lastFour}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{dateText(code.createdAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.web ? "استُخدم · " + code.web.username + " · " + dateText(code.web.usedAt) : "متاح"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.windows ? "استُخدم · " + code.windows.username + " · " + dateText(code.windows.usedAt) : "متاح"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.status === "active" ? "فعال" : "ملغي"}</td>
                  </tr>)}</tbody>
                </table>
                {!codes.length && <p style={{ color: "#718096" }}>لا توجد أكواد حتى الآن.</p>}
              </div>
            </section>
)}

{activeSection === "accounts" && (
            <section id="owner-accounts" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{margin:"0 0 5px"}}>إدارة حسابات المالكين والمديرين</h2><p style={{margin:0,color:"#718096",lineHeight:1.8}}>يمكنك إيقاف حساب المالك بالكامل أو إعادة فتحه، وحذف حساب المدير فقط دون المساس ببيانات المؤسسة.</p></div>
              {managedAccounts.map(account => <article key={account.accountId+":"+account.storeId} style={{border:"1px solid #e5def0",borderRadius:13,padding:14,display:"grid",gap:10,background:"#fff"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                  <div><strong>{account.ownerName || "حساب بدون اسم مالك"}</strong><div style={{fontSize:12,color:"#718096",direction:"ltr",textAlign:"right"}}>{account.accountId} · {account.storeId}</div></div>
                  <strong style={{color:account.blocked?"#b42318":"#087f5b"}}>{account.blocked?"الحساب موقوف":"الحساب نشط"}</strong>
                </div>
                <div style={{display:"grid",gap:8}}>
                  {account.admins.map(admin => <div key={admin.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",padding:10,background:"#faf8fd",borderRadius:9}}>
                    <span style={{display:"grid",gap:4,minWidth:240,flex:"1 1 300px"}}><b>{admin.fullName || admin.username}</b><small style={{color:"#718096",direction:"ltr",textAlign:"right"}}>@{admin.username}</small><small style={{color:"#718096"}}>البريد الإلكتروني: {admin.email || "غير مسجل"}</small><small style={{color:"#718096"}}>رقم الهاتف: {admin.phone || "غير مسجل"}</small><small style={{color:"#718096"}}>الصلاحية: {admin.role}</small><small style={{color:"#718096"}}>تاريخ التسجيل: {admin.createdAt ? dateText(admin.createdAt) : "غير متاح للحسابات القديمة"}</small><small style={{color:admin.active?"#087f5b":"#b42318"}}>{admin.active?"الحساب نشط":"الحساب موقوف"}</small></span>
                    <button type="button" style={{...secondary,color:admin.active?"#b42318":"#087f5b",borderColor:admin.active?"#efc0c0":"#9bd5bd"}} disabled={busy} onClick={()=>void toggleManagedAdmin(admin)}>{admin.active?"إيقاف المدير":"إعادة تفعيل المدير"}</button>
                    <button type="button" style={{...secondary,color:"#b42318",borderColor:"#efc0c0"}} disabled={busy} onClick={()=>void deleteManagedAdmin(admin)}>حذف المدير</button>
                  </div>)}
                  {!account.admins.length && <small style={{color:"#718096"}}>لا يوجد مدير إضافي مسجل لهذا الحساب.</small>}
                </div>
                <div style={{display:"flex",justifyContent:"flex-end"}}><button type="button" style={{...secondary,color:account.blocked?"#087f5b":"#b42318",borderColor:account.blocked?"#9bd5bd":"#efc0c0"}} disabled={busy} onClick={()=>void toggleAccountBlock(account)}>{account.blocked?"إعادة فتح الحساب":"إيقاف حساب المؤسسة بالكامل"}</button></div>
              </article>)}
              {!managedAccounts.length && <p style={{color:"#718096"}}>لا توجد حسابات مؤسسات مسجلة حتى الآن.</p>}
            </section>
)}

{activeSection === "scale" && (
            <section id="owner-scale-diagnostics" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div>
                <h2 style={{ margin: "0 0 5px" }}>قراءة الميزان وتشخيص منافذ COM</h2>
                <p style={{ margin: 0, color: "#718096", lineHeight: 1.8 }}>
                  تعرض هذه الشاشة القراءة الفعلية التي تستقبلها خدمة الميزان في تطبيق Windows، بما فيها منفذ COM والبيانات الخام والوزن المتعرف عليه، دون فتح اتصال إضافي أو تعطيل قراءة الكاشير.
                  افتح لوحة المالك من داخل نسخة Windows المتصلة بالميزان لعرض البيانات المباشرة.
                </p>
              </div>
              <ScaleDiagnosticsScreen />
            </section>
)}

{activeSection === "devices" && (
            <section id="owner-devices" className="owner-admin-section" style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>الأجهزة التي استخدمت النظام</h2><p style={{ margin: 0, color: "#718096" }}>تظهر الأجهزة بعد تسجيل الدخول أو أول اتصال ناجح بالترخيص. الحظر يمنع الجهاز من المزامنة ويقفل واجهة النظام عند وصول التحديث إليه.</p></div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(180px,1fr) repeat(2,minmax(150px,190px))", gap: 9 }}>
                <input style={input} placeholder="بحث باسم المستخدم أو رقم الجهاز..." value={query} onChange={e => setQuery(e.target.value)} />
                <select style={input} value={platformFilter} onChange={e => setPlatformFilter(e.target.value)}><option value="all">كل الأنواع</option><option value="web">ويب</option><option value="windows">Windows</option></select>
                <select style={input} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">كل الحالات</option><option value="trial">تجربة</option><option value="active">مفعل</option><option value="activation_required">بانتظار التفعيل</option><option value="blocked">محظور</option></select>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
                  <thead><tr>{["النوع", "الاسم / اليوزر", "معرّف الجهاز", "أول تشغيل", "آخر ظهور", "تاريخ التفعيل / نهاية التجربة", "الربط", "الحالة", "الإجراء"].map(x => <th key={x} style={{ textAlign: "right", padding: 11, color: "#63748a", borderBottom: "1px solid #e5eaf0", whiteSpace: "nowrap" }}>{x}</th>)}</tr></thead>
                  <tbody>{filtered.map(device => <tr key={device.platform + ":" + device.deviceId}>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{device.platform === "windows" ? "Windows" : "ويب"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontWeight: 700 }}>{device.name !== device.username ? <>{device.name}<div style={{fontSize:12,color:"#718096",fontWeight:400}}>@{device.username}</div></> : device.username}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontFamily: "monospace", fontSize: 11, direction: "ltr" }}>{device.deviceId}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{dateText(device.firstSeenAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{dateText(device.lastSeenAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{device.activatedAt ? dateText(device.activatedAt) : dateText(device.trialEndsAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{device.linkStatus === "linked" ? "مرتبط بالويب وWindows" : device.linkStatus === "waiting_for_other_side" ? "بانتظار الطرف الآخر" : "—"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{statusLabel(device.status)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>
                      <button style={{ ...secondary, color: device.status === "blocked" ? "#087f5b" : "#b42318", borderColor: device.status === "blocked" ? "#9bd5bd" : "#efc0c0", whiteSpace: "nowrap" }} disabled={busy} onClick={() => void toggleBlock(device)}>{device.status === "blocked" ? "رفع الحظر" : device.linkStatus === "linked" ? "حظر المستخدم والطرفين" : "حظر المستخدم"}</button>
                    </td>
                  </tr>)}</tbody>
                </table>
                {!filtered.length && <p style={{ color: "#718096" }}>لا توجد أجهزة مطابقة للبحث.</p>}
              </div>
            </section>
)}
            {message && <p role="status" style={{ ...panel, margin: 0, color: "#175cd3" }}>{message}</p>}
            <button style={secondary} disabled={busy} onClick={() => void refresh().catch(e => setMessage(e.message))}>تحديث البيانات</button>
          </>
        )}
      </div>
    </main>
  );
}
