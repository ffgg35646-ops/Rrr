"use client";

import { useMemo, useState, type FormEvent, type ReactNode, type ButtonHTMLAttributes } from "react";
import ErpModal from "@/components/erp-modal";
import { getUserFacingError } from "@/lib/user-facing-error";
import { formatMoney, type CRMLead, type CRMActivity, type ERPProject, type ERPTask, type ShopSnapshot } from "@/lib/shop-data";

type Props = {
  page: string;
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  username: string;
};

const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "rrr-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const LEAD_STAGES: CRMLead["stage"][] = ["جديدة", "تم التواصل", "مؤهلة", "عرض سعر", "تفاوض", "تم كسبها", "مفقودة"];
const LEAD_SOURCES = ["إعلان", "موقع إلكتروني", "واتساب", "اتصال", "زيارة مباشرة", "ترشيح", "وسائل التواصل", "أخرى"];
const TASK_STATUSES: ERPTask["status"][] = ["جديدة", "قيد التنفيذ", "بانتظار", "مكتملة", "ملغاة"];
const TASK_PRIORITIES: ERPTask["priority"][] = ["منخفضة", "متوسطة", "عالية", "عاجلة"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="erp-field"><span>{label}</span>{children}</label>;
}
function Action({ children, kind = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "danger" }) {
  return <button {...props} className={"erp-action " + kind + (props.className ? " " + props.className : "")}>{children}</button>;
}
function Summary({ items }: { items: Array<[string, string | number]> }) {
  return <div className="erp-summary-grid">{items.map(([label, value]) => <article className="erp-summary" key={label}><small>{label}</small><strong>{value}</strong></article>)}</div>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="erp-panel"><header className="erp-panel-heading"><h2>{title}</h2></header>{children}</section>;
}
function Empty({ text }: { text: string }) {
  return <tr><td className="erp-empty" colSpan={10}>{text}</td></tr>;
}

export default function ManagementWorkspaces({ page, snapshot, onCommit, username }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const crm = page === "إدارة العملاء والصفقات";
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("الكل");
  const [editingLeadId, setEditingLeadId] = useState("");
  const [leadFormOpen, setLeadFormOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [activityText, setActivityText] = useState("");
  const [activityType, setActivityType] = useState<CRMActivity["type"]>("اتصال");
  const [leadDraft, setLeadDraft] = useState({
    name: "", company: "", phone: "", email: "", source: "اتصال", stage: "جديدة" as CRMLead["stage"],
    owner: username, expectedValue: "0", nextFollowUp: "", notes: ""
  });
  const [projectDraft, setProjectDraft] = useState({
    code: "", name: "", clientId: "", manager: username, description: "",
    startDate: today(), dueDate: "", budget: "0", status: "مخطط" as ERPProject["status"]
  });
  const [editingProjectId, setEditingProjectId] = useState("");
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState(snapshot.projects[0]?.id || "");
  const [taskDraft, setTaskDraft] = useState({
    title: "", description: "", assignee: username, priority: "متوسطة" as ERPTask["priority"],
    status: "جديدة" as ERPTask["status"], startDate: today(), dueDate: "", estimateHours: "0"
  });
  const [editingTaskId, setEditingTaskId] = useState("");
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [commentTask, setCommentTask] = useState<ERPTask | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessageState] = useState("");
  const setMessage = (value: string) => {
    setMessageState(value);
    if (typeof window !== "undefined") {
      const tone = /تعذر|لا يمكن|خطأ|غير صحيح|غير متاح|مرفوض|فشل|مطلوب|يلزم|لا يكفي/.test(value) ? "error" : "success";
      window.dispatchEvent(new CustomEvent("ree:feedback", { detail: value ? { text: value, tone } : null }));
    }
  };

  const selectedLead = snapshot.crmLeads.find((lead) => lead.id === selectedLeadId) || null;
  const visibleLeads = useMemo(() => snapshot.crmLeads.filter((lead) => {
    const text = [lead.name, lead.company, lead.phone, lead.email, lead.owner].join(" ").toLowerCase();
    return (!query || text.includes(query.toLowerCase())) && (stageFilter === "الكل" || lead.stage === stageFilter);
  }), [snapshot.crmLeads, query, stageFilter]);
  const selectedProject = snapshot.projects.find((project) => project.id === selectedProjectId) || null;
  const projectTasks = snapshot.projectTasks.filter((task) => task.projectId === selectedProjectId);
  const overdueTasks = snapshot.projectTasks.filter((task) => task.dueDate && task.dueDate < today() && !["مكتملة", "ملغاة"].includes(task.status));
  const activeProjects = snapshot.projects.filter((project) => !["مكتمل", "ملغي"].includes(project.status));
  const openTasks = snapshot.projectTasks.filter((task) => !["مكتملة", "ملغاة"].includes(task.status));

  const resetLead = () => {
    setLeadDraft({ name: "", company: "", phone: "", email: "", source: "اتصال", stage: "جديدة", owner: username, expectedValue: "0", nextFollowUp: "", notes: "" });
    setEditingLeadId("");
    setLeadFormOpen(false);
  };
  const saveLead = async (event: FormEvent) => {
    event.preventDefault();
    const expectedValue = Number(leadDraft.expectedValue || 0);
    if (!leadDraft.name.trim()) return setMessage("اسم العميل المحتمل مطلوب.");
    if (!Number.isFinite(expectedValue) || expectedValue < 0) return setMessage("القيمة المتوقعة غير صحيحة.");
    if (leadDraft.nextFollowUp && leadDraft.nextFollowUp < today() && leadDraft.stage !== "تم كسبها" && leadDraft.stage !== "مفقودة") {
      return setMessage("تاريخ المتابعة القادمة لا يمكن أن يكون في الماضي.");
    }
    setBusy(true); setMessage("");
    try {
      const existing = snapshot.crmLeads.find((lead) => lead.id === editingLeadId);
      const lead: CRMLead = {
        id: editingLeadId || makeId(),
        ...leadDraft,
        name: leadDraft.name.trim(),
        company: leadDraft.company.trim(),
        phone: leadDraft.phone.trim(),
        email: leadDraft.email.trim().toLowerCase(),
        owner: leadDraft.owner.trim(),
        expectedValue,
        activities: existing?.activities || [],
        ...(existing?.partyId ? { partyId: existing.partyId } : {}),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await onCommit("crm.lead.save", { lead });
      resetLead();
      setMessage("تم حفظ بيانات العميل المحتمل.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ العميل المحتمل.")); }
    finally { setBusy(false); }
  };
  const editLead = (lead: CRMLead) => {
    setEditingLeadId(lead.id);
    setLeadDraft({
      name: lead.name, company: lead.company, phone: lead.phone, email: lead.email,
      source: lead.source, stage: lead.stage, owner: lead.owner,
      expectedValue: String(lead.expectedValue), nextFollowUp: lead.nextFollowUp, notes: lead.notes
    });
    setSelectedLeadId(lead.id);
    setMessage("");
    setLeadFormOpen(true);
  };
  const addActivity = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedLead || !activityText.trim()) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("crm.activity.add", {
        leadId: selectedLead.id,
        activity: { id: makeId(), type: activityType, date: new Date().toISOString(), text: activityText.trim(), user: username }
      });
      setActivityText("");
      setMessage("تم تسجيل المتابعة في سجل العميل.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ المتابعة.")); }
    finally { setBusy(false); }
  };
  const convertLead = async (lead: CRMLead) => {
    if (!window.confirm("تحويل هذا العميل المحتمل إلى حساب عميل في دليل العملاء؟")) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("crm.lead.convert", { leadId: lead.id });
      setMessage("تم تحويل الصفقة إلى حساب عميل وربط السجلين.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تحويل العميل.")); }
    finally { setBusy(false); }
  };
  const deleteLead = async (lead: CRMLead) => {
    if (!window.confirm("حذف العميل المحتمل وسجل المتابعات الخاص به؟")) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("crm.lead.delete", { leadId: lead.id });
      if (selectedLeadId === lead.id) setSelectedLeadId("");
      if (editingLeadId === lead.id) resetLead();
      setMessage("تم حذف العميل المحتمل.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حذف العميل.")); }
    finally { setBusy(false); }
  };

  const resetProject = () => {
    setProjectDraft({ code: "", name: "", clientId: "", manager: username, description: "", startDate: today(), dueDate: "", budget: "0", status: "مخطط" });
    setEditingProjectId("");
    setProjectFormOpen(false);
  };
  const saveProject = async (event: FormEvent) => {
    event.preventDefault();
    const budget = Number(projectDraft.budget || 0);
    if (!projectDraft.name.trim()) return setMessage("اسم المشروع مطلوب.");
    if (!Number.isFinite(budget) || budget < 0) return setMessage("ميزانية المشروع غير صحيحة.");
    setBusy(true); setMessage("");
    try {
      const existing = snapshot.projects.find((project) => project.id === editingProjectId);
      const project: ERPProject = {
        id: editingProjectId || makeId(), ...projectDraft, name: projectDraft.name.trim(),
        code: projectDraft.code.trim(), budget,
        ...(projectDraft.clientId ? { clientId: projectDraft.clientId } : {}),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await onCommit("project.save", { project });
      setSelectedProjectId(project.id);
      resetProject();
      setMessage("تم حفظ بيانات المشروع.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ المشروع.")); }
    finally { setBusy(false); }
  };
  const editProject = (project: ERPProject) => {
    setEditingProjectId(project.id);
    setProjectDraft({
      code: project.code, name: project.name, clientId: project.clientId || "", manager: project.manager,
      description: project.description, startDate: project.startDate, dueDate: project.dueDate,
      budget: String(project.budget), status: project.status
    });
    setSelectedProjectId(project.id);
    setProjectFormOpen(true);
  };
  const deleteProject = async (project: ERPProject) => {
    if (!window.confirm("حذف المشروع؟ يجب إغلاق أو إلغاء جميع مهامه المفتوحة أولًا.")) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("project.delete", { projectId: project.id });
      if (selectedProjectId === project.id) setSelectedProjectId("");
      if (editingProjectId === project.id) resetProject();
      setMessage("تم حذف المشروع.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حذف المشروع.")); }
    finally { setBusy(false); }
  };
  const resetTask = () => {
    setTaskDraft({ title: "", description: "", assignee: username, priority: "متوسطة", status: "جديدة", startDate: today(), dueDate: "", estimateHours: "0" });
    setEditingTaskId("");
    setTaskFormOpen(false);
  };
  const saveTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedProject) return setMessage("اختر مشروعًا أولًا.");
    const estimateHours = Number(taskDraft.estimateHours || 0);
    if (!taskDraft.title.trim()) return setMessage("عنوان المهمة مطلوب.");
    if (!Number.isFinite(estimateHours) || estimateHours < 0) return setMessage("الساعات التقديرية غير صحيحة.");
    setBusy(true); setMessage("");
    try {
      const existing = snapshot.projectTasks.find((task) => task.id === editingTaskId);
      const task: ERPTask = {
        id: editingTaskId || makeId(), projectId: selectedProject.id, ...taskDraft,
        title: taskDraft.title.trim(), estimateHours, actualHours: Number(existing?.actualHours || 0),
        comments: existing?.comments || [], createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await onCommit("project.task.save", { task });
      resetTask();
      setMessage("تم حفظ المهمة وربطها بالمشروع.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ المهمة.")); }
    finally { setBusy(false); }
  };
  const editTask = (task: ERPTask) => {
    setEditingTaskId(task.id);
    setTaskDraft({
      title: task.title, description: task.description, assignee: task.assignee,
      priority: task.priority, status: task.status, startDate: task.startDate,
      dueDate: task.dueDate, estimateHours: String(task.estimateHours)
    });
    setTaskFormOpen(true);
  };
  const changeTaskStatus = async (task: ERPTask, status: ERPTask["status"]) => {
    setBusy(true); setMessage("");
    try { await onCommit("project.task.status", { taskId: task.id, status }); }
    catch (error) { setMessage(getUserFacingError(error, "تعذر تحديث حالة المهمة.")); }
    finally { setBusy(false); }
  };
  const addTaskComment = (task: ERPTask) => {
    setCommentTask(task);
    setCommentDraft("");
    setMessage("");
  };
  const saveTaskComment = async (event: FormEvent) => {
    event.preventDefault();
    const text = commentDraft.trim();
    if (!commentTask || !text) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("project.task.comment", { taskId: commentTask.id, comment: { id: makeId(), text, user: username, createdAt: new Date().toISOString() } });
      setCommentTask(null);
      setCommentDraft("");
      setMessage("تم إضافة تحديث المهمة.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر إضافة تحديث المهمة.")); }
    finally { setBusy(false); }
  };
  const deleteTask = async (task: ERPTask) => {
    if (!window.confirm("حذف المهمة وسجل تحديثاتها؟")) return;
    setBusy(true); setMessage("");
    try { await onCommit("project.task.delete", { taskId: task.id }); if (editingTaskId === task.id) resetTask(); }
    catch (error) { setMessage(getUserFacingError(error, "تعذر حذف المهمة.")); }
    finally { setBusy(false); }
  };

  return <div className="erp-workspace">
    {message && <div className="erp-message" role="status">{message}</div>}
    {crm ? <>
      <Summary items={[
        ["إجمالي العملاء المحتملين", snapshot.crmLeads.length],
        ["صفقات نشطة", snapshot.crmLeads.filter((lead) => !["تم كسبها", "مفقودة"].includes(lead.stage)).length],
        ["قيمة الفرص النشطة", money(snapshot.crmLeads.filter((lead) => !["تم كسبها", "مفقودة"].includes(lead.stage)).reduce((sum, lead) => sum + lead.expectedValue, 0))],
        ["متابعات مستحقة", snapshot.crmLeads.filter((lead) => lead.nextFollowUp && lead.nextFollowUp <= today() && !["تم كسبها", "مفقودة"].includes(lead.stage)).length]
      ]} />
      <Panel title="إدارة العملاء المحتملين والصفقات">
        <Action type="button" onClick={() => { resetLead(); setLeadFormOpen(true); }}>＋ إضافة عميل محتمل</Action>
      </Panel>
      {leadFormOpen && <ErpModal title={editingLeadId ? "تعديل عميل محتمل" : "إضافة عميل محتمل"} onClose={resetLead} wide>
        <form className="erp-form-grid" onSubmit={saveLead}>
          <Field label="اسم العميل / جهة الاتصال"><input value={leadDraft.name} onChange={(event) => setLeadDraft({ ...leadDraft, name: event.target.value })} required /></Field>
          <Field label="الشركة"><input value={leadDraft.company} onChange={(event) => setLeadDraft({ ...leadDraft, company: event.target.value })} /></Field>
          <Field label="رقم الهاتف"><input value={leadDraft.phone} onChange={(event) => setLeadDraft({ ...leadDraft, phone: event.target.value })} /></Field>
          <Field label="البريد الإلكتروني"><input type="email" value={leadDraft.email} onChange={(event) => setLeadDraft({ ...leadDraft, email: event.target.value })} /></Field>
          <Field label="مصدر العميل"><select value={leadDraft.source} onChange={(event) => setLeadDraft({ ...leadDraft, source: event.target.value })}>{LEAD_SOURCES.map((source) => <option key={source}>{source}</option>)}</select></Field>
          <Field label="مرحلة الصفقة"><select value={leadDraft.stage} onChange={(event) => setLeadDraft({ ...leadDraft, stage: event.target.value as CRMLead["stage"] })}>{LEAD_STAGES.map((stage) => <option key={stage}>{stage}</option>)}</select></Field>
          <Field label="المسؤول عن المتابعة"><input value={leadDraft.owner} onChange={(event) => setLeadDraft({ ...leadDraft, owner: event.target.value })} required /></Field>
          <Field label="القيمة المتوقعة"><input type="number" min="0" step="0.01" value={leadDraft.expectedValue} onChange={(event) => setLeadDraft({ ...leadDraft, expectedValue: event.target.value })} /></Field>
          <Field label="موعد المتابعة القادمة"><input type="date" value={leadDraft.nextFollowUp} onChange={(event) => setLeadDraft({ ...leadDraft, nextFollowUp: event.target.value })} /></Field>
          <Field label="ملاحظات"><input value={leadDraft.notes} onChange={(event) => setLeadDraft({ ...leadDraft, notes: event.target.value })} /></Field>
          <div className="erp-form-actions"><Action type="submit" disabled={busy}>{editingLeadId ? "حفظ التعديلات" : "إضافة عميل محتمل"}</Action><Action kind="secondary" type="button" disabled={busy} onClick={resetLead}>مسح النموذج</Action></div>
        </form>
      </ErpModal>}
      <Panel title="قائمة العملاء ومسار الصفقات">
        <div className="erp-toolbar">
          <Field label="بحث بالاسم أو الشركة أو الهاتف"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="اسم أو شركة أو هاتف..." /></Field>
          <Field label="تصفية المرحلة"><select value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}><option>الكل</option>{LEAD_STAGES.map((stage) => <option key={stage}>{stage}</option>)}</select></Field>
        </div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>العميل</th><th>الشركة</th><th>الاتصال</th><th>المرحلة</th><th>المسؤول</th><th>القيمة المتوقعة</th><th>المتابعة</th><th>الإجراءات</th></tr></thead><tbody>
          {visibleLeads.length ? visibleLeads.map((lead) => <tr key={lead.id} onClick={() => setSelectedLeadId(lead.id)} className={selectedLeadId === lead.id ? "selected" : ""}>
            <td><b>{lead.name}</b>{lead.partyId && <small className="erp-muted"> · مرتبط بحساب عميل</small>}</td><td>{lead.company || "—"}</td><td>{lead.phone || lead.email || "—"}</td><td>{lead.stage}</td><td>{lead.owner || "—"}</td><td>{money(lead.expectedValue)}</td><td>{lead.nextFollowUp || "—"}</td>
            <td className="erp-actions"><Action kind="secondary" disabled={busy} onClick={(event) => { event.stopPropagation(); editLead(lead); }}>تعديل</Action>{!lead.partyId && !["جديدة", "مفقودة"].includes(lead.stage) && <Action disabled={busy} onClick={(event) => { event.stopPropagation(); void convertLead(lead); }}>تحويل لعميل</Action>}<Action kind="danger" disabled={busy || Boolean(lead.partyId)} onClick={(event) => { event.stopPropagation(); void deleteLead(lead); }}>حذف</Action></td>
          </tr>) : <Empty text="لا توجد نتائج مطابقة." />}
        </tbody></table></div>
      </Panel>
      {selectedLead && <Panel title={"سجل المتابعة: " + selectedLead.name}>
        <div className="erp-summary-grid">
          <article className="erp-summary"><small>مصدر العميل</small><strong>{selectedLead.source || "—"}</strong></article>
          <article className="erp-summary"><small>عدد المتابعات</small><strong>{selectedLead.activities.length}</strong></article>
          <article className="erp-summary"><small>الصفقة المرتبطة</small><strong>{selectedLead.partyId ? snapshot.parties.find((party) => party.id === selectedLead.partyId)?.n || "حساب عميل" : "لم تتحول بعد"}</strong></article>
        </div>
        <form className="erp-form-grid" onSubmit={addActivity}>
          <Field label="نوع التواصل"><select value={activityType} onChange={(event) => setActivityType(event.target.value as CRMActivity["type"])}><option>اتصال</option><option>اجتماع</option><option>بريد</option><option>ملاحظة</option></select></Field>
          <Field label="تفاصيل المتابعة"><input value={activityText} onChange={(event) => setActivityText(event.target.value)} placeholder="نتيجة التواصل، الاتفاق، الخطوة التالية..." required disabled={Boolean(selectedLead.partyId)} /></Field>
          <div className="erp-form-actions"><Action type="submit" disabled={busy || Boolean(selectedLead.partyId)}>تسجيل المتابعة</Action></div>
        </form>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاريخ</th><th>النوع</th><th>المسؤول</th><th>التفاصيل</th></tr></thead><tbody>
          {selectedLead.activities.length ? selectedLead.activities.map((activity) => <tr key={activity.id}><td>{new Date(activity.date).toLocaleString("ar-EG")}</td><td>{activity.type}</td><td>{activity.user || "—"}</td><td>{activity.text}</td></tr>) : <Empty text="لم يتم تسجيل تواصل حتى الآن." />}
        </tbody></table></div>
      </Panel>}
    </> : <>
      <Summary items={[
        ["المشروعات النشطة", activeProjects.length],
        ["إجمالي المهام المفتوحة", openTasks.length],
        ["مهام متأخرة", overdueTasks.length],
        ["ميزانيات المشروعات النشطة", money(activeProjects.reduce((sum, project) => sum + project.budget, 0))]
      ]} />
      <Panel title="المشروعات">
        <Action type="button" onClick={() => { resetProject(); setProjectFormOpen(true); }}>＋ إضافة مشروع</Action>
      </Panel>
      {projectFormOpen && <ErpModal title={editingProjectId ? "تعديل المشروع" : "إضافة مشروع"} onClose={resetProject} wide>
        <form className="erp-form-grid" onSubmit={saveProject}>
          <Field label="كود المشروع"><input value={projectDraft.code} onChange={(event) => setProjectDraft({ ...projectDraft, code: event.target.value })} /></Field>
          <Field label="اسم المشروع"><input value={projectDraft.name} onChange={(event) => setProjectDraft({ ...projectDraft, name: event.target.value })} required /></Field>
          <Field label="العميل"><select value={projectDraft.clientId} onChange={(event) => setProjectDraft({ ...projectDraft, clientId: event.target.value })}><option value="">بدون عميل مرتبط</option>{snapshot.parties.filter((party) => party.c === 1 && !party.off).map((party) => <option key={party.id} value={party.id}>{party.n}</option>)}</select></Field>
          <Field label="مدير المشروع"><input value={projectDraft.manager} onChange={(event) => setProjectDraft({ ...projectDraft, manager: event.target.value })} required /></Field>
          <Field label="تاريخ البداية"><input type="date" value={projectDraft.startDate} onChange={(event) => setProjectDraft({ ...projectDraft, startDate: event.target.value })} /></Field>
          <Field label="تاريخ التسليم"><input type="date" value={projectDraft.dueDate} onChange={(event) => setProjectDraft({ ...projectDraft, dueDate: event.target.value })} /></Field>
          <Field label="الميزانية"><input type="number" min="0" step="0.01" value={projectDraft.budget} onChange={(event) => setProjectDraft({ ...projectDraft, budget: event.target.value })} /></Field>
          <Field label="حالة المشروع"><select value={projectDraft.status} onChange={(event) => setProjectDraft({ ...projectDraft, status: event.target.value as ERPProject["status"] })}>{["مخطط", "نشط", "متوقف", "مكتمل", "ملغي"].map((status) => <option key={status}>{status}</option>)}</select></Field>
          <Field label="وصف ونطاق المشروع"><input value={projectDraft.description} onChange={(event) => setProjectDraft({ ...projectDraft, description: event.target.value })} /></Field>
          <div className="erp-form-actions"><Action type="submit" disabled={busy}>{editingProjectId ? "حفظ التعديلات" : "إنشاء المشروع"}</Action><Action kind="secondary" type="button" disabled={busy} onClick={resetProject}>مشروع جديد</Action></div>
        </form>
      </ErpModal>}
      <Panel title="قائمة المشروعات">
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الكود</th><th>المشروع</th><th>العميل</th><th>المدير</th><th>الحالة</th><th>الإنجاز</th><th>المهام</th><th>التسليم</th><th>الإجراءات</th></tr></thead><tbody>
          {snapshot.projects.length ? snapshot.projects.map((project) => {
            const tasks = snapshot.projectTasks.filter((task) => task.projectId === project.id);
            const completed = tasks.filter((task) => task.status === "مكتملة").length;
            const progress = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
            return <tr key={project.id} onClick={() => setSelectedProjectId(project.id)} className={selectedProjectId === project.id ? "selected" : ""}>
              <td>{project.code || "—"}</td><td><b>{project.name}</b></td><td>{snapshot.parties.find((party) => party.id === project.clientId)?.n || "—"}</td><td>{project.manager}</td><td>{project.status}</td><td>{progress}%</td><td>{completed}/{tasks.length}</td><td>{project.dueDate || "—"}</td>
              <td className="erp-actions"><Action kind="secondary" onClick={(event) => { event.stopPropagation(); editProject(project); }}>تعديل</Action><Action kind="danger" disabled={busy} onClick={(event) => { event.stopPropagation(); void deleteProject(project); }}>حذف</Action></td>
            </tr>;
          }) : <Empty text="لم تتم إضافة مشروعات حتى الآن." />}
        </tbody></table></div>
      </Panel>
      {selectedProject && <Panel title={"مهام المشروع: " + selectedProject.name}>
        <Action type="button" onClick={() => { resetTask(); setTaskFormOpen(true); }}>＋ إضافة مهمة</Action>
        {taskFormOpen && <ErpModal title={editingTaskId ? "تعديل المهمة" : "إضافة مهمة"} onClose={resetTask} wide>
        <form className="erp-form-grid" onSubmit={saveTask}>
          <Field label="عنوان المهمة"><input value={taskDraft.title} onChange={(event) => setTaskDraft({ ...taskDraft, title: event.target.value })} required /></Field>
          <Field label="المسؤول عن التنفيذ"><input value={taskDraft.assignee} onChange={(event) => setTaskDraft({ ...taskDraft, assignee: event.target.value })} required /></Field>
          <Field label="الأولوية"><select value={taskDraft.priority} onChange={(event) => setTaskDraft({ ...taskDraft, priority: event.target.value as ERPTask["priority"] })}>{TASK_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select></Field>
          <Field label="حالة المهمة"><select value={taskDraft.status} onChange={(event) => setTaskDraft({ ...taskDraft, status: event.target.value as ERPTask["status"] })}>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></Field>
          <Field label="تاريخ البداية"><input type="date" value={taskDraft.startDate} onChange={(event) => setTaskDraft({ ...taskDraft, startDate: event.target.value })} /></Field>
          <Field label="تاريخ الاستحقاق"><input type="date" value={taskDraft.dueDate} onChange={(event) => setTaskDraft({ ...taskDraft, dueDate: event.target.value })} /></Field>
          <Field label="الساعات التقديرية"><input type="number" min="0" step="0.25" value={taskDraft.estimateHours} onChange={(event) => setTaskDraft({ ...taskDraft, estimateHours: event.target.value })} /></Field>
          <Field label="تفاصيل المهمة"><input value={taskDraft.description} onChange={(event) => setTaskDraft({ ...taskDraft, description: event.target.value })} /></Field>
          <div className="erp-form-actions"><Action type="submit" disabled={busy}>{editingTaskId ? "حفظ المهمة" : "إضافة مهمة"}</Action><Action kind="secondary" type="button" disabled={busy} onClick={resetTask}>مسح النموذج</Action></div>
        </form>
        </ErpModal>}
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>المهمة</th><th>المسؤول</th><th>الأولوية</th><th>الحالة</th><th>الاستحقاق</th><th>التحديثات</th><th>الإجراءات</th></tr></thead><tbody>
          {projectTasks.length ? projectTasks.map((task) => <tr key={task.id}>
            <td><b>{task.title}</b><small className="erp-muted">{task.description}</small></td><td>{task.assignee}</td><td>{task.priority}</td>
            <td><select value={task.status} disabled={busy} onChange={(event) => void changeTaskStatus(task, event.target.value as ERPTask["status"])}>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></td>
            <td>{task.dueDate || "—"}{task.dueDate && task.dueDate < today() && !["مكتملة", "ملغاة"].includes(task.status) && <small className="erp-message error">متأخرة</small>}</td><td>{task.comments.length}</td>
            <td className="erp-actions"><Action kind="secondary" onClick={() => editTask(task)}>تعديل</Action><Action kind="secondary" onClick={() => void addTaskComment(task)}>إضافة تحديث</Action><Action kind="danger" disabled={busy} onClick={() => void deleteTask(task)}>حذف</Action></td>
          </tr>) : <Empty text="لا توجد مهام في المشروع. أضف أول مهمة من النموذج." />}
        </tbody></table></div>
        {projectTasks.some((task) => task.comments.length) && <div className="erp-panel"><h3>سجل تحديثات المهام</h3>{projectTasks.flatMap((task) => task.comments.map((comment) => ({ ...comment, taskTitle: task.title }))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((comment) => <p key={comment.id}><b>{comment.taskTitle}</b> · {comment.user} · {new Date(comment.createdAt).toLocaleString("ar-EG")}<br/>{comment.text}</p>)}</div>}
      </Panel>}
    </>}
    {commentTask && <ErpModal title="إضافة تحديث للمهمة" description={"المهمة: " + commentTask.title + " · أضف آخر المستجدات أو العائق الحالي."} onClose={() => { if (!busy) { setCommentTask(null); setCommentDraft(""); } }}>
      <form className="erp-form-grid" onSubmit={saveTaskComment}>
        <Field label="نص التحديث"><textarea rows={5} value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} required autoFocus /></Field>
        <div className="erp-form-actions">
          <Action type="button" kind="secondary" disabled={busy} onClick={() => { setCommentTask(null); setCommentDraft(""); }}>إلغاء</Action>
          <Action type="submit" disabled={busy || !commentDraft.trim()}>{busy ? "جارٍ الحفظ..." : "حفظ التحديث"}</Action>
        </div>
      </form>
    </ErpModal>}
  </div>;
}
