"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { ShopSnapshot } from "@/lib/shop-data";
import { formatMoney } from "@/lib/shop-data";

type Rule = {
  id: string; name: string; beneficiaryType: "seller" | "employee" | "representative" | "broker";
  beneficiaryId: string; beneficiaryName: string; calcType: "sale_percent" | "profit_percent" | "fixed_item" | "fixed_invoice";
  value: number; scope: "all" | "category" | "item"; targetId: string; priority: number;
  tiers: Array<{ upTo: number | null; rate: number }>; accrualAt: "sale" | "collection";
  branchId: string; active: boolean; createdAt: string;
};
type Entry = {
  id: string; invoiceId: string; invoiceCode: string; date: string; branchId: string;
  sellerId: string; beneficiaryType: string; beneficiaryId: string; beneficiaryName: string;
  ruleId: string; ruleName: string; ruleSnapshot: Rule; baseAmount: number; amount: number;
  accruedAmount: number; invoiceNetAmount?: number; status: "معلقة" | "مستحقة" | "معتمدة" | "مدفوعة" | "ملغاة" | "مضافة للراتب" | "مخصومة من مستحق لاحق";
  kind?: "sale" | "return"; sourceEntryId?: string; payoutExpenseId?: string; payrollId?: string;
};
type Props = { snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; selectedBranchId?: string; username?: string };
const id = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "commission-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
const round = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const emptyRule = (): Partial<Rule> => ({ name: "", beneficiaryType: "seller", beneficiaryId: "", beneficiaryName: "", calcType: "sale_percent", value: 5, scope: "all", targetId: "", priority: 10, tiers: [], accrualAt: "sale", branchId: "", active: true });

export default function CommissionManagementScreen({ snapshot, onCommit, selectedBranchId = "", username = "" }: Props) {
  const config = (snapshot.systemSettings.preferences?.commissions || {}) as { rules?: Rule[]; entries?: Entry[] };
  const rules = Array.isArray(config.rules) ? config.rules : [];
  const entries = Array.isArray(config.entries) ? config.entries : [];
  const [tab, setTab] = useState<"tracking" | "rules" | "payout">("tracking");
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<Partial<Rule>>({ ...emptyRule(), branchId: selectedBranchId });
  const [editingRuleId, setEditingRuleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [branch, setBranch] = useState("all");
  const [beneficiary, setBeneficiary] = useState("all");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [payAccount, setPayAccount] = useState("0");
  const [payTreasuryId, setPayTreasuryId] = useState("");
  const [tierLimit, setTierLimit] = useState("");
  const [tierRate, setTierRate] = useState("");
  const [payBranch, setPayBranch] = useState(selectedBranchId || snapshot.branches.find(x => !x.off)?.id || "");
  const [payMode, setPayMode] = useState<"cash" | "payroll">("cash");
  const [payMonth, setPayMonth] = useState(today().slice(0, 7));

  const people = useMemo(() => {
    const sellers = snapshot.sellers.filter(x => !x.off).map(x => ({ id: x.id, name: x.n, type: "seller" as const }));
    const employees = (snapshot.hrms?.employees || []).filter(x => (!x.status || x.status !== "موقوف") && x.isSeller === true && !snapshot.sellers.some(seller => seller.employeeId === x.id)).map(x => ({ id: x.id, name: String(x.name || x.code || "موظف") + " · موظف بائع", type: "employee" as const }));
    return [...sellers, ...employees];
  }, [snapshot.sellers, snapshot.hrms?.employees]);
  const set = (key: keyof Rule, value: unknown) => setDraft(old => ({ ...old, [key]: value }));
  const selectedPerson = people.find(x => x.id === draft.beneficiaryId);
  const resolvedBeneficiary = (entry: Entry) => {
    const type = String(entry.beneficiaryType || entry.ruleSnapshot?.beneficiaryType || "seller");
    const configuredId = String(entry.beneficiaryId || "");
    if (type === "seller") {
      const seller = snapshot.sellers.find(person => person.id === configuredId) || snapshot.sellers.find(person => person.id === String(entry.sellerId || ""));
      if (seller) return { id: seller.id, name: String(seller.n || "بائع") };
      const employee = (snapshot.hrms?.employees || []).find(person => person.id === String(entry.sellerId || "") && person.isSeller === true);
      if (employee) return { id: employee.id, name: String(employee.name || employee.code || "موظف بائع") };
    } else if (type === "employee") {
      const seller = snapshot.sellers.find(person => person.id === String(entry.sellerId || ""));
      const employee = (snapshot.hrms?.employees || []).find(person => person.id === configuredId && person.isSeller === true) ||
        (seller?.employeeId ? (snapshot.hrms?.employees || []).find(person => person.id === seller.employeeId && person.isSeller === true) : undefined);
      if (employee) return { id: employee.id, name: String(employee.name || employee.code || "موظف بائع") };
    }
    return { id: configuredId, name: String(entry.beneficiaryName || "مستفيد") };
  };
  const filtered = entries.filter(entry => (!from || entry.date >= from) && (!to || entry.date <= to) &&
    (branch === "all" || entry.branchId === branch) && (beneficiary === "all" || resolvedBeneficiary(entry).id === beneficiary) &&
    (status === "all" || entry.status === status));
  const eligible = entries.filter(entry => selected.includes(entry.id) && entry.status === "معتمدة" && Number(entry.accruedAmount || entry.amount) > 0);
  const totalSelected = round(eligible.reduce((sum, entry) => sum + Number(entry.accruedAmount || entry.amount), 0));
  const fmt = (value: number) => formatMoney(value, String(snapshot.systemSettings.preferences?.baseCurrency || "EGP"));
  const commit = async (type: string, payload: Record<string, unknown>, success: string) => {
    setBusy(true); setMessage("");
    try { await onCommit(type, payload); setMessage(success); return true; }
    catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حفظ العملية."); return false; }
    finally { setBusy(false); }
  };
  const saveRule = async (event: FormEvent) => {
    event.preventDefault();
    const name = String(draft.name || "").trim();
    const value = Number(draft.value);
    if (!name || !draft.beneficiaryType || !draft.beneficiaryId || (!selectedPerson && !["broker","representative"].includes(String(draft.beneficiaryType))) || !Number.isFinite(value) || value < 0 ||
      (draft.calcType?.includes("percent") && value > 100) || (draft.scope !== "all" && !draft.targetId) || Boolean(tierLimit && (!tierRate || Number(tierLimit) <= 0 || Number(tierRate) < 0 || Number(tierRate) > 100))) {
      setMessage("راجع اسم القاعدة والمستفيد والنسبة أو المبلغ ونطاق التطبيق."); return;
    }
    const beneficiaryName = selectedPerson?.name || String(draft.beneficiaryName || "").trim();
    const beneficiaryId = String(draft.beneficiaryId || ("manual:" + beneficiaryName));
    const rule: Rule = {
      id: editingRuleId || id(), name, beneficiaryType: draft.beneficiaryType as Rule["beneficiaryType"],
      beneficiaryId, beneficiaryName,
      calcType: (draft.calcType || "sale_percent") as Rule["calcType"], value,
      scope: (draft.scope || "all") as Rule["scope"], targetId: String(draft.targetId || ""),
      priority: Math.max(1, Math.trunc(Number(draft.priority) || 10)),
      tiers: tierLimit && tierRate && draft.calcType === "sale_percent" ? [{ upTo: Number(tierLimit), rate: value }, { upTo: null, rate: Number(tierRate) }] : [], accrualAt: (draft.accrualAt || "sale") as Rule["accrualAt"],
      branchId: String(draft.branchId || ""), active: true, createdAt: rules.find(x => x.id === editingRuleId)?.createdAt || new Date().toISOString()
    };
    if (await commit("commission.rule.save", { rule }, editingRuleId ? "تم تحديث قاعدة العمولة. القواعد المحفوظة على الفواتير القديمة لا تتغير." : "تمت إضافة قاعدة العمولة.")) {
      setDraft({ ...emptyRule(), branchId: selectedBranchId }); setTierLimit(""); setTierRate(""); setEditingRuleId(""); setShowForm(false);
    }
  };
  const startEdit = (rule: Rule) => { setDraft({ ...rule }); setTierLimit(String(rule.tiers?.[0]?.upTo ?? "")); setTierRate(String(rule.tiers?.[1]?.rate ?? "")); setEditingRuleId(rule.id); setShowForm(true); setTab("rules"); };
  const approve = async () => {
    if (!selected.length) { setMessage("حدد عمولة مستحقة واحدة على الأقل."); return; }
    const toApprove = entries.filter(entry => selected.includes(entry.id) && entry.status === "مستحقة").map(entry => entry.id);
    if (!toApprove.length) { setMessage("لا توجد عمولات مستحقة جديدة للاعتماد ضمن المحدد."); return; }
    await commit("commission.approve", { entryIds: toApprove, approvedBy: username }, "تم اعتماد العمولات المحددة. يمكنك صرفها الآن.");
  };
  const pay = async () => {
    if (!eligible.length) { setMessage("حدد عمولات مستحقة ومعتمدة للصرف."); return; }
    if (payMode === "cash") {
      if (!payTreasuryId) { setMessage("اختر الخزينة أو الحساب البنكي الذي سيتم الصرف منه."); return; }
      if (await commit("commission.payout", { entryIds: eligible.map(x => x.id), account: Number(payAccount), treasuryId: payTreasuryId, branchId: payBranch, date: today(), paidBy: username }, "تم إنشاء سند صرف العمولات وتحديث الخزينة والقيود."))
        setSelected([]);
    } else {
      if (await commit("commission.payroll", { entryIds: eligible.map(x => x.id), month: payMonth, createdBy: username }, "تم ترحيل العمولات إلى مسير الرواتب المحدد؛ تُصرف مع دفع المسير."))
        setSelected([]);
    }
  };
  const beneficiaries = Array.from(new Map(entries.map(entry => { const person = resolvedBeneficiary(entry); return [person.id, person.name]; })).entries());
  const scopeLabel = (rule: Rule) => rule.scope === "all" ? "كل الأصناف" : rule.scope === "category" ? "قسم: " + (snapshot.categories.includes(rule.targetId) ? rule.targetId : "قسم محذوف") : "صنف: " + (snapshot.items.find(x => x.id === rule.targetId)?.n || "صنف محذوف");
  const ruleLabel = (rule: Rule) => ({ sale_percent: "نسبة من صافي البيع", profit_percent: "نسبة من الربح", fixed_item: "مبلغ ثابت للقطعة", fixed_invoice: "مبلغ ثابت للفاتورة" }[rule.calcType]);
  const totals = {
    pending: filtered.filter(x => x.status === "معلقة").reduce((n,x) => n + Number(x.amount || 0), 0),
    due: filtered.filter(x => x.status === "مستحقة" || x.status === "معتمدة").reduce((n,x) => n + Number(x.accruedAmount || x.amount), 0),
    paid: filtered.filter(x => x.status === "مدفوعة" || x.status === "مضافة للراتب").reduce((n,x) => n + Number(x.amount || 0), 0)
  };
  return <div className="space-y-5" dir="rtl">
    <div className="erp-page-title"><div><span>إدارة المستحقات</span><h2>العمولات</h2><small>مين يستحق عمولة، قيمتها، وهل تم صرفها؟</small></div>
      <button type="button" className="erp-action primary" onClick={() => { setDraft({ ...emptyRule(), branchId: selectedBranchId }); setTierLimit(""); setTierRate(""); setEditingRuleId(""); setShowForm(true); setTab("rules"); }}>إضافة عمولة</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={"erp-action " + (tab === "tracking" ? "primary" : "secondary")} onClick={() => setTab("tracking")}>متابعة العمولات</button>
      <button className={"erp-action " + (tab === "rules" ? "primary" : "secondary")} onClick={() => setTab("rules")}>قواعد العمولات</button>
      <button className={"erp-action " + (tab === "payout" ? "primary" : "secondary")} onClick={() => setTab("payout")}>الاعتماد والصرف</button>
    </div>
    {message && <div className="erp-message" role="status">{message}</div>}
    {showForm && <section className="erp-panel">
      <div className="erp-panel-heading"><h3>{editingRuleId ? "تعديل قاعدة العمولة" : "إضافة عمولة"}</h3><small>تُحفظ نسخة من القاعدة داخل كل استحقاق جديد.</small></div>
      <form className="erp-form-grid" onSubmit={saveRule}>
        <label className="erp-field"><span>اسم القاعدة</span><input value={String(draft.name || "")} onChange={e => set("name", e.target.value)} required placeholder="عمولة البائعين" /></label>
        <label className="erp-field"><span>نوع المستفيد</span><select value={String(draft.beneficiaryType || "seller")} onChange={e => { set("beneficiaryType", e.target.value); set("beneficiaryId", ""); }}><option value="seller">بائع</option><option value="employee">موظف</option><option value="representative">مندوب</option><option value="broker">وسيط</option></select></label>
        <label className="erp-field"><span>{draft.beneficiaryType === "seller" ? "البائع" : draft.beneficiaryType === "employee" ? "الموظف" : draft.beneficiaryType === "representative" ? "المندوب المرتبط بالمبيعات" : "الوسيط المرتبط بالمبيعات"}</span><select value={String(draft.beneficiaryId || "")} onChange={e => { set("beneficiaryId", e.target.value); set("beneficiaryName", people.find(p => p.id === e.target.value)?.name || ""); }} required><option value="">اختر المستفيد</option>{people.filter(p => p.type === (draft.beneficiaryType === "seller" ? "seller" : "employee")).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="erp-field"><span>نوع العمولة</span><select value={String(draft.calcType || "sale_percent")} onChange={e => set("calcType", e.target.value)}><option value="sale_percent">نسبة من صافي البيع</option><option value="profit_percent">نسبة من الربح</option><option value="fixed_item">مبلغ ثابت لكل قطعة</option><option value="fixed_invoice">مبلغ ثابت لكل فاتورة</option></select></label>
        <label className="erp-field"><span>{String(draft.calcType || "").includes("percent") ? "النسبة %" : "المبلغ"}</span><input type="number" min="0" step="0.01" max={String(draft.calcType || "").includes("percent") ? 100 : undefined} value={String(draft.value ?? 0)} onChange={e => set("value", Number(e.target.value))} required /></label>
        <label className="erp-field"><span>نطاق التطبيق</span><select value={String(draft.scope || "all")} onChange={e => { set("scope", e.target.value); set("targetId", ""); }}><option value="all">كل الأصناف</option><option value="category">قسم محدد</option><option value="item">صنف محدد</option></select></label>
        {draft.scope === "category" && <label className="erp-field"><span>القسم</span><select value={String(draft.targetId || "")} onChange={e => set("targetId", e.target.value)}><option value="">اختر القسم</option>{snapshot.categories.map(x => <option key={x}>{x}</option>)}</select></label>}
        {draft.scope === "item" && <label className="erp-field"><span>الصنف</span><select value={String(draft.targetId || "")} onChange={e => set("targetId", e.target.value)}><option value="">اختر الصنف</option>{snapshot.items.filter(x => !x.off).map(x => <option key={x.id} value={x.id}>{x.n}</option>)}</select></label>}
        {draft.calcType === "sale_percent" && <><label className="erp-field"><span>حد الشريحة الأولى (اختياري)</span><input type="number" min="0" step="0.01" value={tierLimit} onChange={e => setTierLimit(e.target.value)} placeholder="مثال: 50000" /></label><label className="erp-field"><span>نسبة ما يزيد عن الحد %</span><input type="number" min="0" max="100" step="0.01" value={tierRate} onChange={e => setTierRate(e.target.value)} placeholder="مثال: 3" /></label></>}\n        <label className="erp-field"><span>الأولوية (الأقل يُطبق أولًا)</span><input type="number" min="1" step="1" value={String(draft.priority ?? 10)} onChange={e => set("priority", Number(e.target.value))} /></label>
        <label className="erp-field"><span>وقت الاستحقاق</span><select value={String(draft.accrualAt || "sale")} onChange={e => set("accrualAt", e.target.value)}><option value="sale">عند البيع</option><option value="collection">عند التحصيل</option></select></label>
        <label className="erp-field"><span>الفرع</span><select value={String(draft.branchId || "")} onChange={e => set("branchId", e.target.value)}><option value="">كل الفروع</option>{snapshot.branches.filter(x => !x.off).map(x => <option key={x.id} value={x.id}>{x.n}</option>)}</select></label>
        <div className="erp-form-actions"><button type="submit" className="erp-action primary" disabled={busy}>{editingRuleId ? "حفظ التعديلات" : "حفظ العمولة"}</button><button type="button" className="erp-action secondary" onClick={() => { setShowForm(false); setEditingRuleId(""); }}>إلغاء</button></div>
      </form>
      <p className="erp-muted">لربط المندوب أو الوسيط تلقائيًا بالفاتورة، اختر سجل الموظف المرتبط به؛ يجب أن يكون اسم المستخدم مرتبطًا بسجل البائع عند استخدام حساب بائع.</p>\n      <p className="erp-muted">الشرائح تُحسب على إجمالي صافي الفاتورة بعد الخصم ومن دون الضريبة؛ النسبة الأولى حتى الحد والثانية على الجزء الزائد فقط.</p>
    </section>}
    {tab === "rules" && <section className="erp-panel">
      <div className="erp-panel-heading"><h3>قواعد العمولات</h3><small>{rules.length} قاعدة محفوظة</small></div>
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>القاعدة</th><th>المستفيد</th><th>النوع</th><th>القيمة</th><th>النطاق</th><th>الأولوية</th><th>الاستحقاق</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>{rules.map(rule => <tr key={rule.id}><td>{rule.name}</td><td>{rule.beneficiaryName}</td><td>{ruleLabel(rule)}</td><td>{rule.value}{rule.calcType.includes("percent") ? "%" : " ج.م"}</td><td>{scopeLabel(rule)}</td><td>{rule.priority}</td><td>{rule.accrualAt === "sale" ? "عند البيع" : "عند التحصيل"}</td><td>{rule.active ? "نشطة" : "موقوفة"}</td><td><button className="erp-action secondary" onClick={() => startEdit(rule)}>تعديل</button> <button className="erp-action secondary" onClick={() => void commit("commission.rule.toggle", { ruleId: rule.id, active: !rule.active }, rule.active ? "تم إيقاف القاعدة." : "تم تفعيل القاعدة.")}>{rule.active ? "إيقاف" : "تفعيل"}</button></td></tr>)}{!rules.length && <tr><td colSpan={9} className="erp-empty">لا توجد قواعد عمولات. اضغط «إضافة عمولة» لإنشاء أول قاعدة.</td></tr>}</tbody></table></div>
    </section>}
    {tab === "tracking" && <>
      <div className="erp-summary-grid"><article className="erp-summary"><small>عمولات معلقة</small><b>{fmt(totals.pending)}</b></article><article className="erp-summary"><small>مستحق للاعتماد والصرف</small><b>{fmt(totals.due)}</b></article><article className="erp-summary"><small>تم صرفه / ترحيله للراتب</small><b>{fmt(totals.paid)}</b></article></div>
      <section className="erp-panel"><div className="erp-panel-heading"><h3>سجل العمولات</h3><small>{filtered.length} حركة</small></div>
        <div className="erp-form-grid">
          <label className="erp-field"><span>من تاريخ</span><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="erp-field"><span>إلى تاريخ</span><input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
          <label className="erp-field"><span>الفرع</span><select value={branch} onChange={e => setBranch(e.target.value)}><option value="all">كل الفروع</option>{snapshot.branches.map(x => <option key={x.id} value={x.id}>{x.n}</option>)}</select></label>
          <label className="erp-field"><span>البائع / المستفيد</span><select value={beneficiary} onChange={e => setBeneficiary(e.target.value)}><option value="all">الكل</option>{beneficiaries.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label className="erp-field"><span>الحالة</span><select value={status} onChange={e => setStatus(e.target.value)}><option value="all">كل الحالات</option>{["معلقة","مستحقة","معتمدة","مدفوعة","مضافة للراتب","مخصومة من مستحق لاحق","ملغاة"].map(x => <option key={x}>{x}</option>)}</select></label>
        </div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>المستفيد</th><th>رقم الفاتورة</th><th>التاريخ</th><th>قيمة البيع الصافية</th><th>القاعدة</th><th>العمولة</th><th>الحالة</th></tr></thead><tbody>{filtered.map(entry => <tr key={entry.id}><td>{resolvedBeneficiary(entry).name}</td><td>{entry.invoiceCode || (entry.kind === "return" ? "تسوية مرتجع" : "—")}</td><td>{entry.date}</td><td>{fmt(Number(entry.invoiceNetAmount ?? entry.baseAmount))}</td><td>{entry.ruleName}</td><td>{fmt(entry.kind === "return" ? Number((entry as Entry & { originalAmount?: number }).originalAmount ?? entry.amount) : entry.amount)}</td><td>{entry.status}</td></tr>)}{!filtered.length && <tr><td colSpan={7} className="erp-empty">لا توجد عمولات مطابقة للفلاتر المحددة.</td></tr>}</tbody></table></div>
      </section>
    </>}
    {tab === "payout" && <section className="erp-panel">
      <div className="erp-panel-heading"><h3>اعتماد وصرف العمولات</h3><small>لا يمكن صرف العمولة أو ترحيلها للراتب مرتين.</small></div>
      <div className="erp-form-grid">
        <label className="erp-field"><span>طريقة التسوية</span><select value={payMode} onChange={e => setPayMode(e.target.value as "cash" | "payroll")}><option value="cash">سند صرف من الخزينة / البنك</option><option value="payroll">إضافة إلى مسير الراتب</option></select></label>
        {payMode === "cash" ? <><label className="erp-field"><span>الحساب</span><select value={payAccount} onChange={e => { setPayAccount(e.target.value); setPayTreasuryId(""); }}><option value="0">الخزينة</option><option value="1">البنك</option></select></label><label className="erp-field"><span>الخزينة / البنك</span><select value={payTreasuryId} onChange={e => setPayTreasuryId(e.target.value)}><option value="">اختر الحساب</option>{snapshot.treasuries.filter(x => x.active && x.issue && x.type === (payAccount === "1" ? "bank" : "cash")).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="erp-field"><span>الفرع</span><select value={payBranch} onChange={e => setPayBranch(e.target.value)}>{snapshot.branches.filter(x => !x.off).map(x => <option key={x.id} value={x.id}>{x.n}</option>)}</select></label></> : <label className="erp-field"><span>شهر مسير الراتب</span><input type="month" value={payMonth} onChange={e => setPayMonth(e.target.value)} /></label>}
      </div>
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>اختيار</th><th>المستفيد</th><th>الفاتورة</th><th>المبلغ القابل للتسوية</th><th>الحالة</th></tr></thead><tbody>{entries.filter(x => ["مستحقة","معتمدة"].includes(x.status)).map(entry => <tr key={entry.id}><td><input type="checkbox" checked={selected.includes(entry.id)} onChange={e => setSelected(old => e.target.checked ? [...old,entry.id] : old.filter(x => x !== entry.id))} /></td><td>{entry.beneficiaryName}</td><td>{entry.invoiceCode}</td><td>{fmt(Number(entry.accruedAmount || entry.amount))}</td><td>{entry.status}</td></tr>)}{!entries.some(x => ["مستحقة","معتمدة"].includes(x.status)) && <tr><td colSpan={5} className="erp-empty">لا توجد عمولات مستحقة للصرف حاليًا.</td></tr>}</tbody></table></div>
      <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy || !selected.length} onClick={() => void approve()}>اعتماد المحدد</button><button type="button" className="erp-action primary" disabled={busy || !eligible.length} onClick={() => void pay()}>{payMode === "cash" ? "إنشاء سند صرف" : "ترحيل إلى الراتب"} · {fmt(totalSelected)}</button></div>
      <p className="erp-muted">العمولات السالبة الناتجة عن المرتجعات تُخصم من الاستحقاقات التالية ولا تُصرف كدفعة سالبة.</p>
    </section>}
  </div>;
}
