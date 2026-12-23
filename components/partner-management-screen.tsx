import { useMemo, useState, type ChangeEvent, type FormEvent, type CSSProperties, type ReactNode } from "react";
import ErpModal from "@/components/erp-modal";
import {
  formatMoney,
  getPartyBranchBalance,
  type AccountIndex,
  type BusinessPartner,
  type BusinessPartnerMovement,
  type BusinessPartnerMovementLine,
  type ShopSnapshot
} from "@/lib/shop-data";

type Props = {
  snapshot: ShopSnapshot;
  selectedBranchId?: string;
  username?: string;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
};

type PartnerAttachment = { name: string; type: string; size: number; dataUrl: string };
type PartnerKind = BusinessPartnerMovement["kind"];
const ACCOUNTS = ["الخزينة", "البنك", "المحفظة"] as const;
const PARTNER_KINDS: Array<{ value: PartnerKind; label: string }> = [
  { value: "بضاعة صادرة", label: "بضاعة صادرة إلى الشريك" },
  { value: "بضاعة واردة", label: "بضاعة واردة من الشريك" },
  { value: "رصيد افتتاحي لدى الشريك", label: "رصيد افتتاحي للبضاعة لدى الشريك" },
  { value: "رصيد افتتاحي نقدي", label: "رصيد نقدي افتتاحي للشريك" },
  { value: "أموال واردة", label: "أموال واردة من الشريك" },
  { value: "أموال صادرة", label: "أموال صادرة إلى الشريك" },
  { value: "سداد مورد بواسطة الشريك", label: "سداد مديونية مورد عن طريق الشريك" }
];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "partner-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const value = new Date();
  return value.getFullYear() + "-" + String(value.getMonth() + 1).padStart(2, "0") + "-" + String(value.getDate()).padStart(2, "0");
};
const moneyBalance = (partner: BusinessPartner, movements: BusinessPartnerMovement[]) =>
  movements.filter((row) => row.partnerId === partner.id &&
    (row.kind === "رصيد افتتاحي نقدي" || row.kind === "أموال واردة" || row.kind === "أموال صادرة" || row.kind === "سداد مورد بواسطة الشريك"))
    .reduce((sum, row) => sum + (row.kind === "أموال صادرة" ? -Number(row.amount || 0) : Number(row.amount || 0)), 0);
const stockKey = (itemId: string, variantId?: string) => itemId + "::" + String(variantId || "");

function readFiles(files: File[]): Promise<PartnerAttachment[]> {
  if (files.some((file) => file.size > 2 * 1024 * 1024) ||
      files.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024) {
    return Promise.reject(new Error("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت."));
  }
  return Promise.all(files.map((file) => new Promise<PartnerAttachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      dataUrl: String(reader.result || "")
    });
    reader.onerror = () => reject(new Error("تعذرت قراءة المرفق " + file.name));
    reader.readAsDataURL(file);
  })));
}

function panelStyle(): CSSProperties {
  return { background: "var(--rrr-theme-surface,#fff)", border: "1px solid var(--rrr-border,#e5e7eb)", borderRadius: 14, padding: 16, marginBottom: 16 };
}
function fieldStyle(): CSSProperties {
  return { display: "grid", gap: 6, minWidth: 0, fontSize: 13, color: "var(--rrr-theme-text,#29283d)" };
}
const inputStyle: CSSProperties = {
  width: "100%", minWidth: 0, boxSizing: "border-box", padding: "10px 12px",
  border: "1px solid #d8dbe5", borderRadius: 8, background: "#fff", color: "#222",
  font: "inherit", minHeight: 40
};
const buttonStyle: CSSProperties = {
  border: 0, borderRadius: 8, padding: "10px 14px", cursor: "pointer",
  background: "var(--rrr-theme-button,#593ba6)", color: "#fff", font: "inherit", fontWeight: 600
};
const secondaryButtonStyle: CSSProperties = {
  ...buttonStyle, background: "#eeeaf7", color: "#49338f", border: "1px solid #d9d0ef"
};
const tableStyle: CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 680 };
const cellStyle: CSSProperties = { padding: "10px 9px", borderBottom: "1px solid #ececf1", textAlign: "right", verticalAlign: "top" };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label style={fieldStyle()}><span>{label}</span>{children}</label>;
}
function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div style={{ overflowX: "auto" }}><table style={tableStyle}><thead><tr>{headers.map((header) =>
    <th key={header} style={{ ...cellStyle, background: "#f6f5fa", fontWeight: 700 }}>{header}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

export function PartnerManagementScreen({ snapshot, selectedBranchId, username, onCommit }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const visibleBranches = activeBranches.filter((branch) => !selectedBranchId || branch.id === selectedBranchId);
  const visiblePartners = snapshot.businessPartners.filter((partner) => !selectedBranchId || partner.branchId === selectedBranchId);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [editingId, setEditingId] = useState("");
  const [partnerFormOpen, setPartnerFormOpen] = useState(false);
  const [movementFormOpen, setMovementFormOpen] = useState(false);
  const [partnerId, setPartnerId] = useState("");
  const [kind, setKind] = useState<PartnerKind>("بضاعة صادرة");
  const [movementDate, setMovementDate] = useState(today());
  const [movementBranchId, setMovementBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState<AccountIndex>(0);
  const [supplierPartyId, setSupplierPartyId] = useState("");
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState("");
  const [itemId, setItemId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<BusinessPartnerMovementLine[]>([]);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [statementPartnerId, setStatementPartnerId] = useState("");

  const partners = useMemo(() => visiblePartners.filter((row) => !row.off)
    .slice().sort((a, b) => a.name.localeCompare(b.name, "ar")), [snapshot.businessPartners, selectedBranchId]);
  const activeItems = useMemo(() => snapshot.items.filter((item) => !item.off && item.kind !== "service"), [snapshot.items]);
  const selectedPartner = partners.find((row) => row.id === partnerId);
  const selectedItem = activeItems.find((row) => row.id === itemId);
  const selectedVariant = selectedItem?.variants?.find((row) => row.id === variantId && !row.off);
  const selectedStatementPartner = snapshot.businessPartners.find((row) => row.id === statementPartnerId);
  const statementMovements = useMemo(() => snapshot.partnerMovements
    .filter((row) => row.partnerId === statementPartnerId)
    .slice().sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
    [snapshot.partnerMovements, statementPartnerId]);
  const currentPartnerStock = (partner: BusinessPartner) => {
    const quantities = new Map<string, { itemId: string; variantId?: string; name: string; variantLabel: string; quantity: number }>();
    snapshot.partnerMovements.filter((row) => row.partnerId === partner.id &&
      (row.kind === "بضاعة صادرة" || row.kind === "بضاعة واردة" || row.kind === "رصيد افتتاحي لدى الشريك"))
      .forEach((row) => (row.lines || []).forEach((line) => {
        const key = stockKey(line.itemId, line.variantId);
        const existing = quantities.get(key) || { itemId: line.itemId, variantId: line.variantId, name: line.itemName, variantLabel: line.variantLabel || "", quantity: 0 };
        existing.quantity += (row.kind === "بضاعة واردة" ? -1 : 1) * Number(line.quantity || 0);
        quantities.set(key, existing);
      }));
    return [...quantities.values()].filter((row) => Math.abs(row.quantity) > 0.000001);
  };
  const resetPartnerForm = () => { setName(""); setPhone(""); setNotes(""); setEditingId(""); setPartnerFormOpen(false); };
  const savePartner = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !branchId) return setMessage("اكتب اسم الشريك واختر الفرع.");
    setBusy(true); setMessage("");
    try {
      await onCommit("partner.save", { partner: { id: editingId || makeId(), name: name.trim(), phone: phone.trim(), branchId, notes: notes.trim() } });
      resetPartnerForm();
      setMessage("تم حفظ بيانات الشريك.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ الشريك.");
    } finally { setBusy(false); }
  };
  const addLine = () => {
    if (!selectedItem) return setMessage("اختر الصنف أولًا.");
    if (selectedItem.variants?.length && !selectedVariant) return setMessage("اختر المقاس أو المتغير المطلوب للصنف.");
    const q = Number(quantity);
    if (!Number.isFinite(q) || q <= 0) return setMessage("أدخل كمية صحيحة أكبر من صفر.");
    const key = stockKey(selectedItem.id, selectedVariant?.id);
    const existing = lines.find((line) => stockKey(line.itemId, line.variantId) === key);
    setLines((current) => existing
      ? current.map((line) => stockKey(line.itemId, line.variantId) === key ? { ...line, quantity: Number((line.quantity + q).toFixed(6)) } : line)
      : [...current, {
          itemId: selectedItem.id, ...(selectedVariant ? { variantId: selectedVariant.id, variantLabel: selectedVariant.color + " · " + selectedVariant.size } : {}),
          itemName: selectedItem.n, quantity: q, unitCost: Number(selectedVariant?.cost ?? selectedItem.cost ?? 0)
        }]);
    setQuantity("1"); setVariantId(""); setMessage("");
  };
  const saveMovement = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedPartner) return setMessage("اختر الشريك.");
    if (!movementBranchId) return setMessage("اختر الفرع.");
    const isOpeningMoney = kind === "رصيد افتتاحي نقدي";
    const isMoney = kind === "أموال واردة" || kind === "أموال صادرة";
    const isSupplierPayment = kind === "سداد مورد بواسطة الشريك";
    if ((isMoney || isSupplierPayment) && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) return setMessage("أدخل مبلغًا صحيحًا أكبر من صفر.");
    if (isOpeningMoney && (!Number.isFinite(Number(amount)) || Math.abs(Number(amount)) < 0.01)) return setMessage("أدخل رصيدًا افتتاحيًا صحيحًا؛ استخدم قيمة سالبة إذا كان الشريك مدينًا للمنشأة.");
    if (isSupplierPayment && !supplierPartyId) return setMessage("اختر المورد الذي سيتم سداد مديونيته.");
    if (!isMoney && !isOpeningMoney && !isSupplierPayment && !lines.length) return setMessage("أضف صنفًا واحدًا على الأقل.");
    setBusy(true); setMessage("");
    try {
      const attachments = await readFiles(files);
      await onCommit("partner.movement.create", {
        branchId: movementBranchId,
        movement: {
          id: makeId(), partnerId, date: movementDate, branchId: movementBranchId, kind,
          ...(isMoney || isOpeningMoney ? { amount: Number(amount), ...(isMoney ? { account } : {}) } :
            isSupplierPayment ? { amount: Number(amount), supplierPartyId, supplierInvoiceRef: supplierInvoiceRef.trim() } : { lines }),
          note: note.trim(), attachments, createdBy: username || ""
        }
      });
      setAmount(""); setLines([]); setNote(""); setFiles([]); setItemId(""); setVariantId(""); setSupplierPartyId(""); setSupplierInvoiceRef(""); setMovementDate(today());
      setMessage("تم حفظ الحركة وتحديث سجل الشريك والمخزون/الحساب المالي.");
      setMovementFormOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ حركة الشريك.");
    } finally { setBusy(false); }
  };
  const selectPartnerForEdit = (partner: BusinessPartner) => {
    setEditingId(partner.id); setName(partner.name); setPhone(partner.phone || "");
    setNotes(partner.notes || ""); setBranchId(partner.branchId); setPartnerFormOpen(true);
  };
  const movementLabel = (row: BusinessPartnerMovement) => PARTNER_KINDS.find((entry) => entry.value === row.kind)?.label || row.kind;

  return <div dir="rtl">
    <section style={panelStyle()}>
      <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>إدارة الشركاء</h2>
      <p style={{ margin: "0 0 14px", color: "#6b7280", fontSize: 13, lineHeight: 1.7 }}>
        سجل مستقل لكل شريك، وحركات البضاعة بين مخزنك ومخزنه، وحركات الأموال مع كشف حساب موحد.
      </p>
      <div style={{ display: "flex", justifyContent: "flex-start" }}><button style={buttonStyle} type="button" onClick={() => { resetPartnerForm(); setPartnerFormOpen(true); }}>＋ إضافة شريك</button></div>
    </section>
    {partnerFormOpen && <ErpModal title={editingId ? "تعديل الشريك" : "إضافة شريك"} onClose={resetPartnerForm}>
      <form onSubmit={savePartner} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, alignItems: "end" }}>
        <Field label="اسم الشريك"><input style={inputStyle} value={name} onChange={(event) => setName(event.target.value)} required /></Field>
        <Field label="رقم الهاتف / واتساب"><input style={inputStyle} type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label="الفرع"><select style={inputStyle} value={branchId} onChange={(event) => setBranchId(event.target.value)}>
          {visibleBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
        </select></Field>
        <Field label="ملاحظات"><input style={inputStyle} value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        <div style={{ display: "flex", gap: 8, gridColumn: "1 / -1" }}>
          <button style={buttonStyle} type="submit" disabled={busy}>{editingId ? "حفظ تعديل الشريك" : "حفظ الشريك"}</button>
          <button style={secondaryButtonStyle} type="button" onClick={resetPartnerForm}>إلغاء</button>
        </div>
      </form>
    </ErpModal>}

    <section style={panelStyle()}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div><h3 style={{ margin: "0 0 4px", fontSize: 16 }}>حركات البضاعة والأموال</h3><p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>سجّل حركة جديدة لتحديث كشف الشريك والمخزون أو الحساب المالي.</p></div>
        <button style={buttonStyle} type="button" onClick={() => { setMovementFormOpen(true); setMessage(""); }}>＋ تسجيل حركة</button>
      </div>
    </section>
    {movementFormOpen && <ErpModal title="تسجيل حركة بضاعة أو أموال" description="اختر نوع الحركة وأدخل تفاصيل البضاعة أو المبلغ ثم احفظ." onClose={() => setMovementFormOpen(false)} wide>
      <section style={{ display: "grid", gap: 12 }}>
      <form onSubmit={saveMovement} style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
          <Field label="الشريك"><select style={inputStyle} value={partnerId} onChange={(event) => setPartnerId(event.target.value)} required>
            <option value="">اختر الشريك</option>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
          </select></Field>
          <Field label="نوع الحركة"><select style={inputStyle} value={kind} onChange={(event) => { setKind(event.target.value as PartnerKind); setAmount(""); setLines([]); }}>
            {PARTNER_KINDS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select></Field>
          <Field label="التاريخ"><input style={inputStyle} type="date" value={movementDate} onChange={(event) => setMovementDate(event.target.value)} required /></Field>
          <Field label="الفرع / المخزن"><select style={inputStyle} value={movementBranchId} onChange={(event) => setMovementBranchId(event.target.value)}>
            {visibleBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select></Field>
        </div>
        {kind === "أموال واردة" || kind === "أموال صادرة" || kind === "رصيد افتتاحي نقدي" ? <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <Field label={kind === "رصيد افتتاحي نقدي" ? "الرصيد الافتتاحي (الموجب مستحق للشريك / السالب مستحق للمنشأة)" : "المبلغ"}><input style={inputStyle} type="number" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
            {kind !== "رصيد افتتاحي نقدي" && <Field label={kind === "أموال واردة" ? "الحساب المستلم عليه" : "الحساب الذي سيتم الصرف منه"}>
              <select style={inputStyle} value={account} onChange={(event) => setAccount(Number(event.target.value) as AccountIndex)}>
                {ACCOUNTS.map((value, index) => <option key={value} value={index}>{value} · الرصيد {money(snapshot.balances[index] || 0)}</option>)}
              </select>
            </Field>}
          </div>
          {kind === "رصيد افتتاحي نقدي" && <p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>يسجل المبلغ الموجود قبل بدء استخدام النظام دون التأثير على الخزينة أو البنك. الموجب يعني أن المنشأة مدينة للشريك، والسالب يعني أن الشريك مدين للمنشأة.</p>}
        </> : kind === "سداد مورد بواسطة الشريك" ? <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <Field label="المورد"><select style={inputStyle} value={supplierPartyId} onChange={(event) => setSupplierPartyId(event.target.value)} required>
              <option value="">اختر المورد</option>
              {snapshot.parties.filter((party) => party.c === 0 && !party.off && (!party.branchId || party.branchId === movementBranchId)).map((party) =>
                <option key={party.id} value={party.id}>{party.n} · المديونية {money(Math.max(0, getPartyBranchBalance(snapshot, party, movementBranchId)))}</option>)}
            </select></Field>
            <Field label="المبلغ الذي سدده الشريك للمورد"><input style={inputStyle} type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
            <Field label="رقم فاتورة المورد (اختياري)"><input style={inputStyle} value={supplierInvoiceRef} onChange={(event) => setSupplierInvoiceRef(event.target.value)} placeholder="رقم أو مرجع الفاتورة" /></Field>
          </div>
          <p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>يخفض مديونية المورد ويثبت المبلغ في الحساب الجاري للشريك دون خصمه مرة ثانية من الخزينة؛ استخدم حركة «أموال صادرة إلى الشريك» عند تسليم مبلغ نقدي له مقدمًا.</p>
        </> : <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, alignItems: "end" }}>
            <Field label="الصنف"><select style={inputStyle} value={itemId} onChange={(event) => { setItemId(event.target.value); setVariantId(""); }}>
              <option value="">اختر الصنف</option>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.n} · {item.unit}</option>)}
            </select></Field>
            {Boolean(selectedItem?.variants?.length) && <Field label="المقاس / المتغير"><select style={inputStyle} value={variantId} onChange={(event) => setVariantId(event.target.value)}>
              <option value="">اختر المتغير</option>{selectedItem?.variants?.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · {variant.code}</option>)}
            </select></Field>}
            <Field label="الكمية بوحدة الصنف الأساسية"><input style={inputStyle} type="number" min="0.000001" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
            <button style={secondaryButtonStyle} type="button" onClick={addLine}>إضافة الصنف للحركة</button>
          </div>
          {lines.length > 0 && <Table headers={["الصنف", "المتغير", "الكمية", "الإجراء"]}>
            {lines.map((line) => <tr key={stockKey(line.itemId, line.variantId)}>
              <td style={cellStyle}>{line.itemName}</td><td style={cellStyle}>{line.variantLabel || "—"}</td>
              <td style={cellStyle}>{line.quantity} {activeItems.find((item) => item.id === line.itemId)?.unit || ""}</td>
              <td style={cellStyle}><button type="button" style={secondaryButtonStyle} onClick={() => setLines((current) => current.filter((entry) => stockKey(entry.itemId, entry.variantId) !== stockKey(line.itemId, line.variantId)))}>إزالة</button></td>
            </tr>)}
          </Table>}
          {kind === "رصيد افتتاحي لدى الشريك" && <p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>يسجل الكميات الموجودة بالفعل عند الشريك عند بدء استخدام النظام، دون خصمها مرة أخرى من مخزون الفرع.</p>}
        </>}
        <Field label="ملاحظات الحركة"><textarea style={{ ...inputStyle, minHeight: 68, resize: "vertical" }} value={note} onChange={(event) => setNote(event.target.value)} placeholder="مثال: أصناف استلمها الشريك، أو مبلغ تم تحويله للتاجر لسداد الفاتورة." /></Field>
        <Field label="إرفاق صور أو فواتير أو إيصالات (اختياري)">
          <input type="file" multiple accept="image/*,.pdf" onChange={(event: ChangeEvent<HTMLInputElement>) => setFiles(Array.from(event.target.files || []))} />
          <small style={{ color: "#6b7280" }}>2 ميجابايت للملف الواحد، و5 ميجابايت إجمالي المرفقات.</small>
          {files.length > 0 && <small>{files.map((file) => file.name).join("، ")}</small>}
        </Field>
        <div><button style={buttonStyle} type="submit" disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ الحركة وتحديث الأرصدة"}</button></div>
      </form>
      </section>
    </ErpModal>}

    {message && <p role="status" style={{ ...panelStyle(), color: message.startsWith("تم") ? "#167447" : "#a33" }}>{message}</p>}

    <section style={panelStyle()}>
      <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>حسابات الشركاء</h3>
      <Table headers={["الشريك", "الهاتف", "الفرع", "الرصيد لصالح الشريك", "بضاعة موجودة عند الشريك", "الحالة", "إجراءات"]}>
        {visiblePartners.map((partner) => {
          const held = currentPartnerStock(partner);
          const balance = moneyBalance(partner, snapshot.partnerMovements);
          return <tr key={partner.id}>
            <td style={cellStyle}>{partner.name}</td><td style={cellStyle}>{partner.phone || "—"}</td>
            <td style={cellStyle}>{snapshot.branches.find((entry) => entry.id === partner.branchId)?.n || "—"}</td>
            <td style={cellStyle}>{money(balance)}<small style={{ display: "block", color: "#6b7280" }}>{balance >= 0 ? "صافي مستحق للشريك" : "صافي مستحق للمنشأة"}</small></td>
            <td style={cellStyle}>{held.length ? held.map((line) => line.name + (line.variantLabel ? " · " + line.variantLabel : "") + ": " + line.quantity).join("، ") : "لا توجد كميات مسجلة"}</td>
            <td style={cellStyle}>{partner.off ? "موقوف" : "نشط"}</td>
            <td style={{ ...cellStyle, whiteSpace: "nowrap" }}>
              <button type="button" style={secondaryButtonStyle} onClick={() => { setStatementPartnerId(partner.id); setPartnerId(partner.id); }}>كشف الحساب</button>{" "}
              <button type="button" style={secondaryButtonStyle} onClick={() => selectPartnerForEdit(partner)}>تعديل</button>{" "}
              <button type="button" style={{ ...secondaryButtonStyle, color: "#a33" }} onClick={async () => {
                try { await onCommit("partner.toggle", { partnerId: partner.id, off: !partner.off }); setMessage(partner.off ? "تم تفعيل الشريك." : "تم إيقاف الشريك."); }
                catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تغيير حالة الشريك."); }
              }}>{partner.off ? "تفعيل" : "إيقاف"}</button>
            </td>
          </tr>;
        })}
        {!snapshot.businessPartners.length && <tr><td style={cellStyle} colSpan={7}>لم تتم إضافة شركاء بعد.</td></tr>}
      </Table>
    </section>

    {selectedStatementPartner && <section style={panelStyle()}>
      <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>كشف حساب الشريك: {selectedStatementPartner.name}</h3>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <span>صافي الأموال: <b>{money(moneyBalance(selectedStatementPartner, statementMovements))}</b></span>
        <span>عدد الحركات: <b>{statementMovements.length}</b></span>
        <button type="button" style={secondaryButtonStyle} onClick={() => setStatementPartnerId("")}>إغلاق الكشف</button>
      </div>
      <Table headers={["التاريخ", "نوع الحركة", "تفاصيل البضاعة / المبلغ", "الحساب", "رصيد الأموال بعد الحركة", "الملاحظات", "المرفقات"]}>
        {[...statementMovements].reverse().map((row) => {
          const details = row.lines?.length
            ? row.lines.map((line) => line.itemName + (line.variantLabel ? " · " + line.variantLabel : "") + " × " + line.quantity).join("، ")
            : row.kind === "سداد مورد بواسطة الشريك"
              ? "سداد للمورد: " + String(row.supplierName || "—") + (row.supplierInvoiceRef ? " · فاتورة " + row.supplierInvoiceRef : "") + " · " + money(Number(row.amount || 0))
              : money(Number(row.amount || 0));
          const balance = moneyBalance(selectedStatementPartner, statementMovements.filter((entry) => entry.date < row.date || (entry.date === row.date && entry.createdAt <= row.createdAt)));
          return <tr key={row.id}>
            <td style={cellStyle}>{row.date}</td><td style={cellStyle}>{movementLabel(row)}</td><td style={cellStyle}>{details}</td>
            <td style={cellStyle}>{row.account === undefined ? "—" : ACCOUNTS[row.account]}</td><td style={cellStyle}>{row.kind.includes("أموال") || row.kind === "رصيد افتتاحي نقدي" || row.kind === "سداد مورد بواسطة الشريك" ? money(balance) : "—"}</td>
            <td style={cellStyle}>{row.note || "—"}</td>
            <td style={cellStyle}>{row.attachments?.length ? row.attachments.map((file, index) => <div key={file.name + index}><a href={file.dataUrl} download={file.name}>{file.name}</a></div>) : "—"}</td>
          </tr>;
        })}
        {!statementMovements.length && <tr><td style={cellStyle} colSpan={7}>لا توجد حركات مسجلة لهذا الشريك.</td></tr>}
      </Table>
    </section>}
  </div>;
}

function whatsappPhone(phone: string, country: string): string {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return "";
  if (digits.startsWith("0")) {
    if (/^(01[0125])\d{8}$/.test(digits)) return "20" + digits.slice(1);
    if (/^05\d{8}$/.test(digits) && /السعودية|Saudi/i.test(country)) return "966" + digits.slice(1);
    if (/^0[5679]\d{7,8}$/.test(digits) && /الإمارات|UAE|Emirates/i.test(country)) return "971" + digits.slice(1);
    return "";
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}

export function CustomerDebtWhatsAppScreen({ snapshot, selectedBranchId }: Pick<Props, "snapshot" | "selectedBranchId">) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const [search, setSearch] = useState("");
  const branch = snapshot.branches.find((entry) => entry.id === selectedBranchId) || snapshot.branches.find((entry) => entry.primary) || snapshot.branches[0];
  const dueAmountOf = (party: ShopSnapshot["parties"][number]) =>
    selectedBranchId ? getPartyBranchBalance(snapshot, party, selectedBranchId) : Number(party.bal || 0);
  const customers = snapshot.parties.filter((party) => party.c === 1 && !party.off && dueAmountOf(party) > 0)
    .filter((party) => [party.n, party.phone, party.code].join(" ").toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((a, b) => dueAmountOf(b) - dueAmountOf(a));
  const openReminder = (party: ShopSnapshot["parties"][number]) => {
    const phone = whatsappPhone(party.phone, String(branch?.country || ""));
    if (!phone) {
      window.alert("رقم الهاتف غير صالح كرابط واتساب. أضف مفتاح الدولة للرقم أو أدخل رقم موبايل مصري صحيحًا.");
      return;
    }
    const businessName = snapshot.businessStoreName || snapshot.name || "المنشأة";
    const message = "السلام عليكم " + party.n + "، نذكركم بأن الرصيد المستحق في حسابكم لدى " + businessName +
      " هو " + money(dueAmountOf(party)) +
      ". برجاء التكرم بالسداد، وإذا تم السداد بالفعل يرجى تجاهل الرسالة. شكرًا لكم.";
    const url = "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return <div dir="rtl">
    <section style={panelStyle()}>
      <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>تذكير العملاء بالمديونيات عبر واتساب</h2>
      <p style={{ margin: 0, color: "#6b7280", lineHeight: 1.8, fontSize: 13 }}>
        تظهر الحسابات المدينة فقط. زر واتساب يفتح محادثة العميل برسالة جاهزة وقيمة المديونية الحالية، ويمكنك مراجعتها ثم الضغط على إرسال داخل واتساب.
      </p>
      <p style={{ margin: "8px 0 0", color: "#9a5d12", lineHeight: 1.7, fontSize: 12 }}>
        تنبيه: النظام لا يرسل رسائل تلقائيًا؛ الإرسال التلقائي يحتاج ربط WhatsApp Business Platform API وبيانات اعتماد معتمدة.
      </p>
      <div style={{ marginTop: 12, maxWidth: 420 }}>
        <Field label="بحث عن عميل"><input style={inputStyle} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="الاسم أو رقم الهاتف أو الكود" /></Field>
      </div>
    </section>
    <section style={panelStyle()}>
      <Table headers={["العميل", "رقم الهاتف", "المديونية الحالية", "الإجراء"]}>
        {customers.map((party) => <tr key={party.id}>
          <td style={cellStyle}>{party.n}</td><td style={cellStyle}>{party.phone || "—"}</td>
          <td style={cellStyle}><b>{money(dueAmountOf(party))}</b></td>
          <td style={cellStyle}><button type="button" style={buttonStyle} disabled={!party.phone} onClick={() => openReminder(party)}>فتح رسالة واتساب</button></td>
        </tr>)}
        {!customers.length && <tr><td style={cellStyle} colSpan={4}>لا توجد مديونيات مطابقة للبحث.</td></tr>}
      </Table>
    </section>
  </div>;
}
