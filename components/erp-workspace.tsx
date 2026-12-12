"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type ButtonHTMLAttributes } from "react";
import {
  formatMoney, getAvailableReturnQuantity, getItemStock,
  type ShopSnapshot, type ShopItem, type Branch, type InvoiceLine
} from "@/lib/shop-data";

type Props = {
  page: string;
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
};

const ACCOUNTS = ["الخزينة", "البنك", "المحفظة"];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};

function feedback(text: string, tone: "success" | "error" = "success") {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ree:feedback", { detail: text ? { text, tone } : null }));
  }
}
function ErpFeedback() {
  const [value, setValue] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  useEffect(() => {
    const onMessage = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setValue(detail || null);
    };
    window.addEventListener("ree:feedback", onMessage);
    return () => window.removeEventListener("ree:feedback", onMessage);
  }, []);
  return value ? <div className={"erp-message " + (value.tone === "error" ? "error" : "")} role="status">{value.text}<button type="button" onClick={() => setValue(null)} aria-label="إغلاق" className="erp-message-close">×</button></div> : null;
}
const sum = (values: number[]) => values.reduce((a, b) => a + (Number(b) || 0), 0);

function Panel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return <section className="erp-panel">
    {(title || hint) && <header className="erp-panel-heading">{title && <h2>{title}</h2>}{hint && <small>{hint}</small>}</header>}
    {children}
  </section>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="erp-field"><span>{label}</span>{children}</label>;
}
function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}
function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} />;
}
function DataTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div className="erp-table-wrap"><table className="erp-table"><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function Empty({ children = "لا توجد بيانات مسجلة." }: { children?: ReactNode }) {
  return <tr><td className="erp-empty" colSpan={12}>{children}</td></tr>;
}
function Action({ children, kind = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "danger" }) {
  return <button {...props} className={"erp-action " + kind + (props.className ? " " + props.className : "")}>{children}</button>;
}
function SummaryCards({ items }: { items: Array<[string, string | number]> }) {
  return <div className="erp-summary-grid">{items.map(([label, value]) => <article className="erp-summary" key={label}><small>{label}</small><b>{value}</b></article>)}</div>;
}
function dateText(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ar-EG");
}

const CODE39: Record<string, string> = {
  "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000",
  "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101",
  "8": "100100100", "9": "001100100", "*": "010010100"
};
function BarcodePattern({ value }: { value: string }) {
  const sequence = "*" + value.replace(/[^0-9]/g, "") + "*";
  return <div className="erp-barcode-lines" role="img" aria-label={"باركود " + value}>
    {[...sequence].map((char, index) => (
      <span className="erp-barcode-character" key={index}>
        {[...(CODE39[char] || CODE39["0"])].map((wide, barIndex) => (
          <i
            key={barIndex}
            style={{ width: wide === "1" ? "3px" : "1px", background: barIndex % 2 === 0 ? "#101010" : "transparent" }}
          />
        ))}
        <i className="erp-barcode-gap" />
      </span>
    ))}
  </div>;
}

export default function ErpWorkspace({ page, snapshot, onCommit }: Props) {
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const activeItems = snapshot.items.filter((item) => !item.off);
  const activeParties = snapshot.parties.filter((party) => !party.off);
  const activeSellers = snapshot.sellers.filter((seller) => !seller.off);
  const run = async (type: string, payload: Record<string, unknown>): Promise<boolean> => {
    feedback("");
    try {
      await onCommit(type, payload);
      feedback("تم حفظ العملية محليًا وإضافتها إلى قائمة المزامنة.");
      return true;
    } catch (error) {
      feedback(error instanceof Error ? error.message : "تعذر حفظ العملية.", "error");
      return false;
    }
  };
  const customerDue = sum(snapshot.parties.filter((p) => p.c === 1 && !p.off).map((p) => Math.max(p.bal, 0)));
  const supplierDue = sum(snapshot.parties.filter((p) => p.c === 0 && !p.off).map((p) => Math.max(p.bal, 0)));

  function messageBox() { return <ErpFeedback />; }

  function ItemsScreen() {
    const [search, setSearch] = useState("");
    const blank = (): Omit<ShopItem, "id"> => ({
      code: "", n: "", bar: "", cat: "", unit: "قطعة", cost: 0, price: 0, min: 0,
      stock: Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0]))
    });
    const [form, setForm] = useState<ShopItem | Omit<ShopItem, "id">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const visible = snapshot.items.filter((item) => (item.code + item.n + item.bar + item.cat).toLowerCase().includes(search.toLowerCase()));
    const set = (key: string, value: unknown) => setForm((old) => ({ ...old, [key]: value }));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim() || !form.code.trim() || !/^\d+$/.test(form.bar)) {
        feedback("أدخل اسم الصنف والكود وباركود مكوّنًا من أرقام.");
        return;
      }
      if (Number(form.cost) < 0 || Number(form.price) < 0 || Number(form.min) < 0) {
        feedback("الأسعار وحد الطلب لا يمكن أن تكون سالبة.");
        return;
      }
      const item: ShopItem = {
        ...form,
        id: editing || makeId(),
        code: form.code.trim(),
        n: form.n.trim(),
        cost: Number(form.cost),
        price: Number(form.price),
        min: Number(form.min),
        stock: form.stock || {}
      };
      if (!(await run("item.save", { item }))) return;
      setForm(blank());
      setEditing(null);
    };
    const edit = (item: ShopItem) => {
      setEditing(item.id);
      setForm({ ...item, stock: { ...item.stock } });
    };
    return <>
      <Panel title="بيانات الصنف" hint="إضافة صنف جديد أو تعديل بيانات صنف موجود">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="كود الصنف"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required /></Field>
          <Field label="اسم الصنف"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الباركود (أرقام)"><TextInput value={form.bar} onChange={(e) => set("bar", e.target.value)} inputMode="numeric" required /></Field>
          <Field label="التصنيف"><TextInput value={form.cat} onChange={(e) => set("cat", e.target.value)} /></Field>
          <Field label="الوحدة"><TextInput value={form.unit} onChange={(e) => set("unit", e.target.value)} /></Field>
          <Field label="التكلفة"><TextInput type="number" min="0" step="0.01" value={form.cost} onChange={(e) => set("cost", Number(e.target.value))} /></Field>
          <Field label="سعر البيع"><TextInput type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", Number(e.target.value))} /></Field>
          <Field label="حد الطلب"><TextInput type="number" min="0" value={form.min} onChange={(e) => set("min", Number(e.target.value))} /></Field>
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديلات" : "حفظ الصنف"}</Action><Action kind="secondary" type="button" onClick={() => { setForm(blank()); setEditing(null); }}>تفريغ الحقول</Action></div>
        </form>
      </Panel>
      <Panel title="قائمة الأصناف" hint={visible.length + " صنف"}>
        <div className="erp-toolbar"><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اكتب كلمة البحث..." /></Field></div>
        <DataTable headers={["الكود", "الصنف", "التصنيف", "التكلفة", "السعر", "المخزون", "الإجراءات"]}>
          {visible.map((item) => <tr key={item.id}>
            <td>{item.code}</td><td>{item.n}</td><td>{item.cat || "—"}</td>
            <td>{formatMoney(item.cost)}</td><td>{formatMoney(item.price)}</td><td>{getItemStock(item)}</td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => edit(item)}>تعديل</Action>
              <Action kind={item.off ? "secondary" : "danger"} onClick={() => run("item.toggle", { itemId: item.id, off: !item.off })}>{item.off ? "تفعيل" : "إيقاف"}</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function PartiesScreen() {
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [kind, setKind] = useState("1");
    const [opening, setOpening] = useState("0");
    const visible = snapshot.parties.filter((party) => (party.n + party.phone).toLowerCase().includes(search.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!name.trim()) return feedback("اكتب اسم الحساب.");
      if (!(await run("party.save", { party: { id: editing, n: name.trim(), phone, c: Number(kind), bal: Number(opening) || 0 } }))) return;
      setEditing(null); setName(""); setPhone(""); setOpening("0");
    };
    return <>
      <SummaryCards items={[["عدد العملاء", activeParties.filter((p) => p.c === 1).length], ["عدد الموردين", activeParties.filter((p) => p.c === 0).length], ["مستحقات العملاء", formatMoney(customerDue)], ["مستحقات الموردين", formatMoney(supplierDue)]]} />
      <Panel title="إضافة / تعديل عميل أو مورد">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم"><TextInput value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="النوع"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)} disabled={Boolean(editing)}><option value="1">عميل</option><option value="0">مورد</option></SelectInput></Field>
          <Field label="رصيد افتتاحي"><TextInput type="number" value={opening} onChange={(e) => setOpening(e.target.value)} disabled={Boolean(editing)} /></Field>
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ الحساب"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setName(""); setPhone(""); setOpening("0"); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="العملاء والموردون" hint={visible.length + " حساب"}>
        <Field label="بحث"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم أو هاتف" /></Field>
        <DataTable headers={["الاسم", "النوع", "الهاتف", "الرصيد", "الحالة", "إجراءات"]}>
          {visible.map((party) => <tr key={party.id}>
            <td>{party.n}</td><td>{party.c ? "عميل" : "مورد"}</td><td>{party.phone || "—"}</td><td>{formatMoney(party.bal)}</td>
            <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => { setEditing(party.id); setName(party.n); setPhone(party.phone); setKind(String(party.c)); }}>تعديل</Action>
              <Action kind={party.off ? "secondary" : "danger"} onClick={() => run("party.toggle", { partyId: party.id, off: !party.off })}>{party.off ? "تفعيل" : "إيقاف"}</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function InvoiceScreen({ name }: { name: string }) {
    const sale = name === "المبيعات" || name === "مرتجع مبيعات";
    const isReturn = name.startsWith("مرتجع");
    const type = sale ? 1 : 0;
    const [partyId, setPartyId] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [quantity, setQuantity] = useState("1");
    const [price, setPrice] = useState("");
    const [discount, setDiscount] = useState("0");
    const [pay, setPay] = useState("0");
    const [sellerId, setSellerId] = useState("");
    const [sourceId, setSourceId] = useState("");
    const [reason, setReason] = useState("");
    const [cart, setCart] = useState<InvoiceLine[]>([]);
    const parties = activeParties.filter((party) => party.c === type);
    const sources = snapshot.docs.filter((doc) => doc.name === (name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات") && (!partyId || doc.partyId === partyId));
    const currentItem = activeItems.find((item) => item.id === itemId);
    const available = currentItem ? getItemStock(currentItem, branchId) : 0;
    const total = Math.max(0, sum(cart.map((line) => line.q * line.p)) - (Number(discount) || 0));
    const sourceDoc = snapshot.docs.find((doc) => doc.id === sourceId);
    const add = () => {
      if (!itemId) return feedback("اختر الصنف أولًا.");
      const q = Number(quantity);
      if (!Number.isFinite(q) || q <= 0) return feedback("أدخل كمية صحيحة.");
      if (!isReturn && name === "المبيعات" && q + sum(cart.filter((x) => x.itemId === itemId).map((x) => x.q)) > available) {
        return feedback("الكمية المطلوبة أكبر من المتاح بالمخزون.");
      }
      if (isReturn) {
        if (!sourceDoc) return feedback("اختر الفاتورة الأصلية للمرتجع.");
        const remaining = getAvailableReturnQuantity(snapshot, sourceId, itemId);
        if (q + sum(cart.filter((x) => x.itemId === itemId).map((x) => x.q)) > remaining) return feedback("الكمية أكبر من المتبقي في الفاتورة الأصلية.");
      }
      const unitPrice = price.trim() ? Number(price) : (sale ? currentItem?.price : currentItem?.cost) || 0;
      if (unitPrice < 0) return feedback("السعر غير صحيح.");
      setCart((old) => {
        const existing = old.find((line) => line.itemId === itemId);
        if (existing) return old.map((line) => line.itemId === itemId ? { ...line, q: line.q + q, p: unitPrice } : line);
        return [...old, { itemId, q, p: unitPrice, cost: currentItem?.cost || 0 }];
      });
      setQuantity("1"); setPrice(""); feedback("");
    };
    const chooseSource = (id: string) => {
      setSourceId(id);
      const doc = snapshot.docs.find((x) => x.id === id);
      if (!doc) { setCart([]); return; }
      setCart(doc.cart.map((line) => ({
        ...line,
        q: getAvailableReturnQuantity(snapshot, id, line.itemId),
        p: line.p
      })).filter((line) => line.q > 0));
    };
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId) return feedback("اختر العميل أو المورد.");
      if (!cart.length) return feedback("أضف صنفًا واحدًا على الأقل.");
      if (isReturn && !reason.trim()) return feedback("اكتب سبب الإرجاع.");
      const amount = total;
      if (amount <= 0) return feedback("صافي الفاتورة يجب أن يكون أكبر من صفر.");
      const invoice = {
        id: makeId(), name, partyId, branchId, cart, disc: Number(discount) || 0,
        total: amount, refId: isReturn ? sourceId || null : null,
        sellerId: sale ? sellerId || null : null,
        pay: Number(pay), reason: reason.trim(), date: today(),
        hour: new Date().getHours(), createdAt: new Date().toISOString()
      };
      if (!(await run("invoice.create", { invoice }))) return;
      setCart([]); setDiscount("0"); setReason(""); setSourceId("");
    };
    return <>
      <SummaryCards items={[
        ["عدد الفواتير", snapshot.docs.filter((x) => x.name === name).length],
        ["إجمالي الحركة", formatMoney(sum(snapshot.docs.filter((x) => x.name === name).map((x) => x.total)))],
        ["الأصناف المتاحة", activeItems.length],
        ["صافي الفاتورة الحالية", formatMoney(total)]
      ]} />
      <Panel title={name} hint="إدخال الفاتورة وحساب الأثر على المخزون والأرصدة">
        <form onSubmit={save}>
          <div className="erp-form-grid">
            <Field label={sale ? "العميل" : "المورد"}>
              <SelectInput value={partyId} onChange={(e) => { setPartyId(e.target.value); setCart([]); setSourceId(""); }} required>
                <option value="">اختر الحساب</option>
                {parties.map((party) => <option key={party.id} value={party.id}>{party.n}</option>)}
              </SelectInput>
            </Field>
            <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            {isReturn && <Field label="مصدر المرتجع"><SelectInput value={sourceId} onChange={(e) => chooseSource(e.target.value)}><option value="">مرتجع حر / اختر فاتورة</option>{sources.map((doc) => <option key={doc.id} value={doc.id}>فاتورة {dateText(doc.date)} · {formatMoney(doc.total)}</option>)}</SelectInput></Field>}
            <Field label="الصنف"><SelectInput value={itemId} onChange={(e) => setItemId(e.target.value)}>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.n} · متاح {getItemStock(item, branchId)}</option>)}</SelectInput></Field>
            <Field label="الكمية"><TextInput type="number" min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
            <Field label="السعر للوحدة (اتركه فارغًا للسعر الافتراضي)"><TextInput type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
            <div className="erp-field"><span> </span><Action type="button" onClick={add}>إضافة الصنف إلى الفاتورة ＋</Action></div>
            <Field label="الخصم"><TextInput type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
            <Field label="طريقة الدفع"><SelectInput value={pay} onChange={(e) => setPay(e.target.value)}><option value="0">الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option><option value="-1">آجل على الحساب</option></SelectInput></Field>
            {sale && <Field label="البائع"><SelectInput value={sellerId} onChange={(e) => setSellerId(e.target.value)}><option value="">بدون بائع</option>{activeSellers.map((seller) => <option key={seller.id} value={seller.id}>{seller.n}</option>)}</SelectInput></Field>}
            {isReturn && <Field label="سبب الإرجاع"><TextInput value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>}
          </div>
          <Panel title="أصناف الفاتورة">
            <DataTable headers={["الصنف", "الكمية", "السعر", "الإجمالي", "حذف"]}>
              {cart.map((line) => {
                const item = snapshot.items.find((x) => x.id === line.itemId);
                return <tr key={line.itemId}><td>{item?.n || "صنف محذوف"}</td>
                  <td><TextInput className="erp-inline-number" type="number" min="0.01" step="0.01" value={line.q} onChange={(e) => setCart((old) => old.map((x) => x.itemId === line.itemId ? { ...x, q: Number(e.target.value) } : x))} /></td>
                  <td><TextInput className="erp-inline-number" type="number" min="0" step="0.01" value={line.p} onChange={(e) => setCart((old) => old.map((x) => x.itemId === line.itemId ? { ...x, p: Number(e.target.value) } : x))} /></td>
                  <td>{formatMoney(line.q * line.p)}</td>
                  <td><Action kind="danger" type="button" onClick={() => setCart((old) => old.filter((x) => x.itemId !== line.itemId))}>حذف</Action></td></tr>;
              })}
              {!cart.length && <Empty>لم تتم إضافة أصناف إلى الفاتورة.</Empty>}
            </DataTable>
            <div className="erp-total-line"><span>الصافي بعد الخصم</span><b>{formatMoney(total)}</b></div>
          </Panel>
          <div className="erp-form-actions"><Action type="submit">حفظ الفاتورة</Action><span className="erp-muted">سيتم تحديث المخزون والأرصدة عند اعتماد العملية.</span></div>
        </form>
      </Panel>
      <Panel title={"سجل " + name} hint="أحدث الفواتير">
        <DataTable headers={["التاريخ", "الطرف", "عدد الأصناف", "طريقة الدفع", "الإجمالي"]}>
          {snapshot.docs.filter((doc) => doc.name === name).slice(0, 30).map((doc) => <tr key={doc.id}>
            <td>{dateText(doc.date)}</td><td>{snapshot.parties.find((x) => x.id === doc.partyId)?.n || "—"}</td>
            <td>{doc.cart.length}</td><td>{doc.pay === -1 ? "آجل" : doc.pay === null ? "—" : ACCOUNTS[doc.pay] || "—"}</td><td>{formatMoney(doc.total)}</td>
          </tr>)}
          {!snapshot.docs.some((doc) => doc.name === name) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function VoucherScreen() {
    const [type, setType] = useState("قبض من عميل");
    const [partyId, setPartyId] = useState("");
    const [parts, setParts] = useState(["0", "0", "0"]);
    const [note, setNote] = useState("");
    const kind = type === "صرف لمورد" ? 0 : 1;
    const parties = activeParties.filter((p) => p.c === kind);
    const amount = sum(parts.map(Number));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || amount <= 0) return feedback("اختر الحساب وأدخل مبلغًا صحيحًا.");
      if (!(await run("voucher.create", { voucher: { id: makeId(), type, partyId, parts: parts.map(Number), note, date: today() } }))) return;
      setParts(["0", "0", "0"]); setNote("");
    };
    return <>
      <SummaryCards items={[
        ["سندات القبض", snapshot.vouchers.filter((x) => x.type === "قبض من عميل" && !x.off).length],
        ["سندات الصرف", snapshot.vouchers.filter((x) => x.type !== "قبض من عميل" && !x.off).length],
        ["إجمالي السند الحالي", formatMoney(amount)]
      ]} />
      <Panel title="سند قبض / صرف">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع السند"><SelectInput value={type} onChange={(e) => { setType(e.target.value); setPartyId(""); }}><option>قبض من عميل</option><option>صرف لمورد</option><option>رد لعميل</option></SelectInput></Field>
          <Field label="العميل / المورد"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n} · {formatMoney(p.bal)}</option>)}</SelectInput></Field>
          {ACCOUNTS.map((account, index) => <Field label={account} key={account}><TextInput type="number" min="0" step="0.01" value={parts[index]} onChange={(e) => setParts((old) => old.map((x, i) => i === index ? e.target.value : x))} /></Field>)}
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">حفظ السند · {formatMoney(amount)}</Action></div>
        </form>
      </Panel>
      <Panel title="السندات المسجلة">
        <DataTable headers={["التاريخ", "النوع", "الحساب", "الخزينة", "البنك", "المحفظة", "الإجمالي"]}>
          {snapshot.vouchers.filter((v) => !v.off).map((v) => <tr key={v.id}><td>{dateText(v.date)}</td><td>{v.type}</td><td>{snapshot.parties.find((p) => p.id === v.partyId)?.n || "—"}</td>{v.parts.map((part, i) => <td key={i}>{formatMoney(part)}</td>)}<td>{formatMoney(sum(v.parts))}</td></tr>)}
          {!snapshot.vouchers.some((v) => !v.off) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function StockScreen({ mode }: { mode: "opening" | "set" | "waste" | "count" }) {
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [note, setNote] = useState("");
    const title = mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : mode === "waste" ? "التوالف والهالك" : "جلسة الجرد";
    const canOpen = mode !== "opening" || !snapshot.openedBranches.includes(branchId);
    const countSession = mode === "count" ? snapshot.counts.find((session) => session.branchId === branchId) : undefined;
    const startCount = () => run("stock.count.start", { branchId });
    const save = async () => {
      const lines = activeItems.filter((item) => quantities[item.id] !== undefined && quantities[item.id] !== "")
        .map((item) => ({ itemId: item.id, quantity: Number(quantities[item.id]) }));
      if (!lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity < 0)) {
        return feedback("أدخل كميات صحيحة.", "error");
      }
      if (mode === "count") {
        if (!(await run("stock.count.save", { branchId, lines: lines.map((line) => ({ itemId: line.itemId, counted: line.quantity })) }))) return;
      } else {
        if (!(await run("stock.adjust", { mode, branchId, lines, note }))) return;
        setQuantities({}); setNote("");
      }
    };
    const commitCount = () => run("stock.count.commit", { branchId });
    return <>
      <Panel title={title} hint="حدد الفرع ثم أدخل الكميات المطلوبة">
        <div className="erp-form-grid">
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => { setBranchId(e.target.value); setQuantities({}); }}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          {mode === "waste" && <Field label="سبب الهالك"><TextInput value={note} onChange={(e) => setNote(e.target.value)} required /></Field>}
        </div>
        {mode === "opening" && !canOpen && <div className="erp-message warning">تم تسجيل مخزون أول المدة لهذا الفرع بالفعل.</div>}
        {mode === "count" && !countSession && <Action onClick={startCount}>＋ بدء جلسة جرد جديدة</Action>}
        {mode === "count" && countSession && <div className="erp-message warning">جلسة جرد مفتوحة منذ {dateText(countSession.openedAt)}. أدخل الكميات ثم احفظ العدّ قبل الاعتماد.</div>}
        {(mode !== "count" || Boolean(countSession)) && canOpen && <>
          <DataTable headers={["الصنف", "رصيد النظام", mode === "count" ? "الكمية المعدودة" : "الكمية الجديدة / التالفة", ...(mode === "count" ? ["الفرق"] : [])]}>
            {activeItems.map((item) => {
              const current = getItemStock(item, branchId);
              const baseline = countSession?.start[item.id] ?? current;
              const value = quantities[item.id] ?? (mode === "count" ? String(countSession?.counted[item.id] ?? "") : "");
              return <tr key={item.id}><td>{item.n}</td><td>{current}</td>
                <td><TextInput className="erp-inline-number" type="number" min="0" step="0.01" value={value} placeholder={mode === "count" ? "اكتب المعدود" : ""} onChange={(e) => setQuantities((old) => ({ ...old, [item.id]: e.target.value }))} /></td>
                {mode === "count" && <td>{value === "" ? "—" : Number(value) - baseline}</td>}
              </tr>;
            })}
          </DataTable>
          <div className="erp-form-actions">
            <Action onClick={save}>{mode === "count" ? "حفظ الكميات المعدودة" : "حفظ الحركة"}</Action>
            {mode === "count" && countSession && <Action kind="primary" onClick={commitCount}>اعتماد الجرد وتحديث المخزون</Action>}
          </div>
        </>}
      </Panel>
      <Panel title="سجل حركة المخزون">
        <DataTable headers={["التاريخ", "نوع الحركة", "البيان"]}>
          {snapshot.moves.filter((move) => move.name === title || (mode === "count" && move.name === "الجرد")).slice(0, 30).map((move) => <tr key={move.id}><td>{dateText(move.date)}</td><td>{move.name}</td><td>{move.text}</td></tr>)}
          {!snapshot.moves.some((move) => move.name === title || (mode === "count" && move.name === "الجرد")) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function TransferScreen() {
    const [from, setFrom] = useState(activeBranches[0]?.id || "");
    const [to, setTo] = useState(activeBranches[1]?.id || activeBranches[0]?.id || "");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [quantity, setQuantity] = useState("1");
    const selected = activeItems.find((x) => x.id === itemId);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      await run("transfer.create", { from, to, itemId, quantity: Number(quantity) });
    };
    return <>
      <Panel title="تحويل مخزون بين الفروع">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من فرع"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="إلى فرع"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="الصنف"><SelectInput value={itemId} onChange={(e) => setItemId(e.target.value)}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field>
          <Field label="الكمية المتاحة"><TextInput type="number" value={quantity} min="0.01" step="0.01" onChange={(e) => setQuantity(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ التحويل</Action><span className="erp-muted">المتاح في الفرع المصدر: {selected ? getItemStock(selected, from) : 0}</span></div>
        </form>
      </Panel>
      <Panel title="سجل التحويلات"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "تحويلات بين الفروع").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "تحويلات بين الفروع") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function AccountScreen({ account, name }: { account: number; name: string }) {
    const [direction, setDirection] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const currentLedger = snapshot.ledger.filter((entry) => entry.a === account);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("account.adjust", { account, amount: Number(amount), direction: Number(direction), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={[["الرصيد الحالي", formatMoney(snapshot.balances[account])], ["عدد الحركات", currentLedger.length], ["إجمالي الوارد", formatMoney(sum(currentLedger.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(currentLedger.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title={name + " · حركة جديدة"}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع العملية"><SelectInput value={direction} onChange={(e) => setDirection(e.target.value)}><option value="1">إيداع</option><option value="-1">سحب / دفع</option></SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ الحركة</Action></div>
        </form>
      </Panel>
      <Panel title={"كشف حركة " + name}><DataTable headers={["التاريخ", "البيان", "وارد", "صادر", "الرصيد بعد الحركة"]}>
        {currentLedger.map((entry, index) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td><td>{formatMoney(snapshot.balances[account] - sum(currentLedger.slice(0, index).map((x) => x.amount)))}</td></tr>)}
        {!currentLedger.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function ExpensesScreen() {
    const [searchText, setSearchText] = useState("");
    const [kind, setKind] = useState("مصروف");
    const [category, setCategory] = useState("عام");
    const [account, setAccount] = useState("0");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const entries = snapshot.expenses.filter((entry) =>
      (!from || entry.date >= from) && (!to || entry.date <= to) &&
      (entry.category + entry.note).toLowerCase().includes(searchText.toLowerCase())
    );
    const expensesTotal = sum(entries.filter((x) => x.kind === "مصروف").map((x) => x.amount));
    const incomeTotal = sum(entries.filter((x) => x.kind === "إيراد").map((x) => x.amount));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!category.trim() || Number(amount) <= 0) return feedback("أدخل بندًا ومبلغًا صحيحًا.", "error");
      if (!(await run("expense.create", { kind, category, account: Number(account), amount: Number(amount), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={[
        ["إجمالي المصروفات", formatMoney(expensesTotal)],
        ["إجمالي الإيرادات", formatMoney(incomeTotal)],
        ["الصافي", formatMoney(incomeTotal - expensesTotal)],
        ["عدد الحركات", entries.length]
      ]} />
      <Panel title="تسجيل مصروف أو إيراد" hint="يتم خصم المصروف من الحساب المختار أو إضافة الإيراد إليه">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع الحركة"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)}><option>مصروف</option><option>إيراد</option></SelectInput></Field>
          <Field label="البند / التصنيف"><TextInput value={category} onChange={(e) => setCategory(e.target.value)} placeholder="إيجار، كهرباء، رواتب، صيانة..." required /></Field>
          <Field label="الحساب"><SelectInput value={account} onChange={(e) => setAccount(e.target.value)}>{ACCOUNTS.map((name, index) => <option key={name} value={index}>{name}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">حفظ الحركة</Action></div>
        </form>
      </Panel>
      <Panel title="سجل المصروفات والإيرادات">
        <div className="erp-form-grid">
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="بحث بالبند أو البيان"><TextInput value={searchText} onChange={(e) => setSearchText(e.target.value)} /></Field>
        </div>
        <DataTable headers={["التاريخ", "النوع", "البند", "الحساب", "المبلغ", "البيان"]}>
          {entries.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.kind}</td><td>{entry.category}</td><td>{ACCOUNTS[entry.account]}</td><td>{formatMoney(entry.amount)}</td><td>{entry.note || "—"}</td></tr>)}
          {!entries.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function ChecksScreen() {
    const [number, setNumber] = useState("");
    const [partyId, setPartyId] = useState("");
    const [amount, setAmount] = useState("");
    const [due, setDue] = useState(today());
    const [direction, setDirection] = useState("in");
    const [account, setAccount] = useState("1");
    const parties = activeParties.filter((p) => p.c === (direction === "in" ? 1 : 0));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || !number.trim()) return feedback("أكمل رقم الشيك والحساب.");
      if (!(await run("check.create", { check: { id: makeId(), no: number, partyId, amount: Number(amount), due, direction, status: "منتظر" } }))) return;
      setNumber(""); setAmount("");
    };
    const pending = snapshot.checks.filter((c) => c.status === "منتظر");
    const status = async (checkId: string, value: string) => run("check.status", { checkId, status: value, account: Number(account) });
    return <>
      <SummaryCards items={[
        ["شيكات منتظرة", pending.length],
        ["متأخرة", pending.filter((c) => c.due < today()).length],
        ["تستحق اليوم", pending.filter((c) => c.due === today()).length],
        ["خلال 7 أيام", pending.filter((c) => c.due > today() && c.due <= new Date(Date.now() + 7 * 86400000).toLocaleDateString("en-CA")).length]
      ]} />
      <Panel title="تسجيل شيك">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اتجاه الشيك"><SelectInput value={direction} onChange={(e) => { setDirection(e.target.value); setPartyId(""); }}><option value="in">وارد من عميل</option><option value="out">صادر لمورد</option></SelectInput></Field>
          <Field label="رقم الشيك"><TextInput value={number} onChange={(e) => setNumber(e.target.value)} required /></Field>
          <Field label="العميل / المورد"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="تاريخ الاستحقاق"><TextInput type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="submit">تسجيل الشيك</Action></div>
        </form>
      </Panel>
      <Panel title="الشيكات المسجلة">
        <div className="erp-toolbar"><Field label="حساب الصرف / الإيداع"><SelectInput value={account} onChange={(e) => setAccount(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field></div>
        <DataTable headers={["رقم الشيك", "الطرف", "الاتجاه", "المبلغ", "الاستحقاق", "الحالة", "إجراءات"]}>
          {snapshot.checks.map((c) => <tr key={c.id}><td>{c.no}</td><td>{snapshot.parties.find((p) => p.id === c.partyId)?.n || "—"}</td><td>{c.direction === "in" ? "وارد" : "صادر"}</td><td>{formatMoney(c.amount)}</td><td>{dateText(c.due)}</td><td><span className="erp-tag">{c.status}</span></td><td className="erp-actions">{c.status === "منتظر" && <><Action kind="secondary" onClick={() => status(c.id, "تم الصرف")}>تم الصرف</Action><Action kind="danger" onClick={() => status(c.id, "مرتد")}>مرتد</Action></>}</td></tr>)}
          {!snapshot.checks.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function BankMatchScreen() {
    const [date, setDate] = useState(today());
    const [statement, setStatement] = useState("");
    const sorted = snapshot.matches;
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("bank.match", { date, statement: Number(statement) }))) return;
      setStatement("");
    };
    return <>
      <SummaryCards items={[["رصيد البنك", formatMoney(snapshot.balances[1])], ["عدد المطابقات", sorted.length], ["آخر مطابقة", sorted[0] ? dateText(sorted[0].date) : "—"]]} />
      <Panel title="مطابقة كشف البنك">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="تاريخ المطابقة"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="رصيد كشف البنك"><TextInput type="number" step="0.01" value={statement} onChange={(e) => setStatement(e.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="submit">طابق واحفظ</Action></div>
        </form>
      </Panel>
      <Panel title="نتائج المطابقة"><DataTable headers={["التاريخ", "كشف البنك", "رصيد الدفاتر", "الفرق", "الحالة"]}>
        {sorted.map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{formatMoney(m.statement)}</td><td>{formatMoney(m.book)}</td><td>{formatMoney(m.statement - m.book)}</td><td><span className="erp-tag">{Math.abs(m.statement - m.book) < 0.01 ? "مطابق" : "يوجد فرق"}</span></td></tr>)}
        {!sorted.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function MoneyTransferScreen() {
    const [from, setFrom] = useState("0");
    const [to, setTo] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("money.transfer", { from: Number(from), to: Number(to), amount: Number(amount), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={ACCOUNTS.map((name, i): [string, string] => [name, formatMoney(snapshot.balances[i])])} />
      <Panel title="تحويل بين الحسابات">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من حساب"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="إلى حساب"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ التحويل</Action></div>
        </form>
      </Panel>
      <Panel title="حركات التحويل المالي"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "التحويلات المالية").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "التحويلات المالية") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function BranchesScreen() {
    const blank = (): Omit<Branch, "id" | "key"> => ({ n: "", phone: "", activity: "", address: "", register: "", tax: "", email: "" });
    const [form, setForm] = useState<Branch | Omit<Branch, "id" | "key">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim()) return feedback("اسم الفرع مطلوب.");
      if (!(await run("branch.save", { branch: { ...form, id: editing || makeId(), key: editing ? (form as Branch).key : makeId() } }))) return;
      setForm(blank()); setEditing(null);
    };
    return <>
      <Panel title="بيانات الفرع">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اسم الفرع"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="نوع النشاط"><TextInput value={form.activity || ""} onChange={(e) => set("activity", e.target.value)} /></Field>
          <Field label="العنوان"><TextInput value={form.address || ""} onChange={(e) => set("address", e.target.value)} /></Field>
          <Field label="السجل التجاري"><TextInput value={form.register || ""} onChange={(e) => set("register", e.target.value)} /></Field>
          <Field label="الرقم الضريبي"><TextInput value={form.tax || ""} onChange={(e) => set("tax", e.target.value)} /></Field>
          <Field label="البريد"><TextInput type="email" value={form.email || ""} onChange={(e) => set("email", e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديلات" : "إضافة فرع"}</Action><Action kind="secondary" type="button" onClick={() => { setForm(blank()); setEditing(null); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="الفروع"><DataTable headers={["الفرع", "الهاتف", "العنوان", "الحالة", "الإجراءات"]}>
        {snapshot.branches.map((branch) => <tr key={branch.id}><td>{branch.n}{branch.primary ? " · رئيسي" : ""}</td><td>{branch.phone || "—"}</td><td>{branch.address || "—"}</td><td>{branch.off ? "موقوف" : "نشط"}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditing(branch.id); setForm({ ...branch }); }}>تعديل</Action>{!branch.primary && <Action kind="danger" onClick={() => run("branch.toggle", { branchId: branch.id, off: !branch.off })}>{branch.off ? "تفعيل" : "إيقاف"}</Action>}</td></tr>)}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function CrudPeopleScreen({ mode }: { mode: "users" | "sellers" }) {
    const isUser = mode === "users";
    const [editing, setEditing] = useState<string | null>(null);
    const [n, setN] = useState("");
    const [user, setUser] = useState("");
    const [code, setCode] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("كاشير");
    const [rate, setRate] = useState("0");
    const [searchText, setSearchText] = useState("");
    const list = isUser ? snapshot.users : snapshot.sellers;
    const visible = list.filter((x) => (x.n + ("role" in x ? x.user : x.code)).toLowerCase().includes(searchText.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (isUser) {
        if (!n.trim() || !/^[A-Za-z0-9@._-]{3,}$/.test(user)) return feedback("أدخل الاسم واسم مستخدم صحيحًا.", "error");
        if (!(await run("user.save", { user: { id: editing || makeId(), n, user, branchId, phone, email, role } }))) return;
      } else {
        if (!n.trim() || Number(rate) < 0 || Number(rate) > 100) return feedback("أدخل اسم البائع ونسبة عمولة من 0 إلى 100.");
        if (!(await run("seller.save", { seller: { id: editing || makeId(), n, code, branchId, user, rate: Number(rate) } }))) return;
      }
      setEditing(null); setN(""); setUser(""); setCode(""); setPhone(""); setEmail(""); setRate("0");
    };
    return <>
      {isUser && <div className="erp-message warning">هذه الشاشة لإدارة بيانات المستخدمين وصلاحياتهم داخل النظام. إنشاء حسابات دخول فعلية لكل مستخدم وربط أدوارها بتسجيل الدخول يحتاج استكمال طبقة المصادقة.</div>}
      <Panel title={isUser ? "إضافة مستخدم" : "إضافة بائع"}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم الكامل"><TextInput value={n} onChange={(e) => setN(e.target.value)} required /></Field>
          <Field label={isUser ? "اسم المستخدم" : "الكود"}><TextInput value={isUser ? user : code} onChange={(e) => isUser ? setUser(e.target.value) : setCode(e.target.value)} /></Field>
          {!isUser && <Field label="اسم المستخدم المرتبط"><SelectInput value={user} onChange={(e) => setUser(e.target.value)}><option value="">غير مرتبط</option>{snapshot.users.filter((u) => !u.off).map((u) => <option key={u.id} value={u.user}>{u.n}</option>)}</SelectInput></Field>}
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          {isUser ? <><Field label="البريد"><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field><Field label="الصلاحية"><SelectInput value={role} onChange={(e) => setRole(e.target.value)}><option>كاشير</option><option>مدير</option><option>مالك</option></SelectInput></Field></> : <Field label="نسبة العمولة %"><TextInput type="number" min="0" max="100" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setN(""); setUser(""); setCode(""); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title={isUser ? "المستخدمون" : "البائعون"}>
        <Field label="بحث"><TextInput value={searchText} onChange={(e) => setSearchText(e.target.value)} /></Field>
        <DataTable headers={isUser ? ["الاسم", "اسم المستخدم", "الفرع", "الهاتف", "الصلاحية", "الحالة", "إجراءات"] : ["الاسم", "الكود", "الفرع", "مرتبط بمستخدم", "العمولة", "الحالة", "إجراءات"]}>
          {visible.map((row) => {
            const isUserRow = "role" in row;
            return (
              <tr key={row.id}>
                <td>{row.n}</td>
                <td>{isUserRow ? row.user : row.code}</td>
                <td>{snapshot.branches.find((b) => b.id === row.branchId)?.n || "—"}</td>
                <td>{isUserRow ? row.phone || "—" : row.user || "—"}</td>
                {isUserRow ? <td>{row.role}</td> : <td>{row.rate}%</td>}
                <td>{row.off ? "موقوف" : "نشط"}</td>
                <td className="erp-actions">
                  <Action kind="secondary" onClick={() => {
                    setEditing(row.id); setN(row.n); setBranchId(row.branchId);
                    if ("role" in row) {
                      setUser(row.user); setPhone(row.phone); setEmail(row.email); setRole(row.role);
                    } else {
                      setCode(row.code); setUser(row.user); setRate(String(row.rate));
                    }
                  }}>تعديل</Action>
                  <Action kind="danger" onClick={() => run(isUserRow ? "user.toggle" : "seller.toggle", isUserRow ? { userId: row.id, off: !row.off } : { sellerId: row.id, off: !row.off })}>
                    {row.off ? "تفعيل" : "إيقاف"}
                  </Action>
                </td>
              </tr>
            );
          })}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function ReportsScreen() {
    const [kind, setKind] = useState("المبيعات");
    const [view, setView] = useState("التقرير الكامل");
    const [mode, setMode] = useState("ملخص");
    const [groupBy, setGroupBy] = useState("الصنف");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const sale = kind === "المبيعات";
    const sourceName = kind;
    const returnName = sale ? "مرتجع مبيعات" : "مرتجع مشتريات";
    const inRange = (doc: { date: string }) => (!from || doc.date >= from) && (!to || doc.date <= to);
    const sourceDocs = snapshot.docs.filter((doc) => doc.name === sourceName && inRange(doc));
    const returnDocs = snapshot.docs.filter((doc) => doc.name === returnName && inRange(doc));
    const docs = view === "المرتجعات" ? returnDocs : sourceDocs;
    const total = sum(docs.map((doc) => doc.total));
    const returnedTotal = view === "المرتجعات" ? total : sum(returnDocs.map((doc) => doc.total));
    const net = view === "المرتجعات" ? total : total - returnedTotal;
    const lines = docs.flatMap((doc) => doc.cart.map((line) => ({ ...line, doc })));
    const gross = sum(lines.map((line) => line.q * line.p));
    const discount = sum(docs.map((doc) => doc.disc));
    const sourceCost = sum(sourceDocs.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const returnCost = sum(returnDocs.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const profit = sale ? (sum(sourceDocs.map((doc) => doc.total)) - sourceCost) - (sum(returnDocs.map((doc) => doc.total)) - returnCost) : 0;
    const previousRange = (() => {
      if (!from || !to || from > to) return null;
      const days = Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
      const prevTo = new Date(Date.parse(from) - 86400000).toLocaleDateString("en-CA");
      const prevFrom = new Date(Date.parse(prevTo) - (days - 1) * 86400000).toLocaleDateString("en-CA");
      return { from: prevFrom, to: prevTo };
    })();
    const previousDocs = previousRange
      ? snapshot.docs.filter((doc) => doc.name === sourceName && doc.date >= previousRange.from && doc.date <= previousRange.to)
      : [];
    const previousReturns = previousRange
      ? snapshot.docs.filter((doc) => doc.name === returnName && doc.date >= previousRange.from && doc.date <= previousRange.to)
      : [];
    const paymentName = (pay: number | null) => pay === -1 ? "آجل" : pay === null ? "غير محدد" : ACCOUNTS[pay] || "غير محدد";
    const itemName = (id: string) => snapshot.items.find((item) => item.id === id)?.n || "صنف محذوف";
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    const grouped = <T,>(rows: T[], key: (row: T) => string, value: (row: T) => number) => {
      const map = new Map<string, { count: number; total: number }>();
      rows.forEach((row) => {
        const label = key(row);
        const current = map.get(label) || { count: 0, total: 0 };
        current.count += 1;
        current.total += value(row);
        map.set(label, current);
      });
      return Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);
    };
    const summaries: Array<[string, string | number]> = view === "المرتجعات" ? [
      ["عدد المرتجعات", docs.length],
      ["عدد البنود المرتجعة", lines.length],
      ["إجمالي المرتجع قبل الخصم", formatMoney(gross)],
      ["إجمالي الخصم", formatMoney(discount)],
      ["قيمة المرتجعات", formatMoney(total)],
      ["متوسط المرتجع", formatMoney(docs.length ? total / docs.length : 0)]
    ] : [
      ["عدد الفواتير", docs.length],
      ["عدد البنود", lines.length],
      ["قبل الخصم", formatMoney(gross)],
      ["إجمالي الخصم", formatMoney(discount)],
      ["المرتجعات", formatMoney(returnedTotal)],
      ["الصافي", formatMoney(net)],
      ["متوسط الفاتورة", formatMoney(docs.length ? net / docs.length : 0)]
    ];
    if (sale && view !== "المرتجعات") summaries.push(["الربح التقديري بعد المرتجعات", formatMoney(profit)]);
    let headers: string[] = [];
    let rows: ReactNode[] = [];

    if (view === "مقارنة فترتين") {
      const oldNet = sum(previousDocs.map((doc) => doc.total)) - sum(previousReturns.map((doc) => doc.total));
      const change = net - oldNet;
      const percent = oldNet ? (change / Math.abs(oldNet)) * 100 : 0;
      headers = ["المؤشر", "الفترة الحالية", "الفترة السابقة", "التغير"];
      rows = [
        <tr key="count"><td>عدد الفواتير</td><td>{docs.length}</td><td>{previousDocs.length}</td><td>{docs.length - previousDocs.length}</td></tr>,
        <tr key="net"><td>صافي الحركة</td><td>{formatMoney(net)}</td><td>{formatMoney(oldNet)}</td><td>{formatMoney(change)}</td></tr>,
        <tr key="ratio"><td>نسبة التغير</td><td colSpan={3}>{oldNet ? percent.toFixed(2) + "%" : "لا توجد فترة سابقة للمقارنة"}</td></tr>
      ];
    } else if (view === "ذروة الساعة واليوم") {
      const byHour = grouped(docs, (doc) => String(doc.hour).padStart(2, "0") + ":00", (doc) => doc.total);
      const byDay = grouped(docs, (doc) => doc.date, (doc) => doc.total);
      headers = ["نوع التجميع", "الفترة", "عدد الفواتير", "الإجمالي"];
      rows = [
        ...byHour.map(([name, value]) => <tr key={"h-" + name}><td>الساعة</td><td>{name}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>),
        ...byDay.map(([name, value]) => <tr key={"d-" + name}><td>اليوم</td><td>{dateText(name)}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>)
      ];
    } else if (view === "طرق الدفع") {
      const paid = docs.filter((doc) => doc.pay !== -1 && doc.pay !== null);
      const deferred = docs.filter((doc) => doc.pay === -1);
      headers = ["طريقة الدفع", "عدد الفواتير", "الإجمالي"];
      rows = grouped(docs, (doc) => paymentName(doc.pay), (doc) => doc.total)
        .map(([name, value]) => <tr key={name}><td>{name}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>);
      summaries.push(["المدفوع وقت الفاتورة", formatMoney(sum(paid.map((doc) => doc.total)))], ["الآجل", formatMoney(sum(deferred.map((doc) => doc.total)))]);
    } else if (view === "عمولات البائعين") {
      const commissionRows = activeSellers.map((seller) => {
        const sellerDocs = snapshot.docs.filter((doc) => doc.sellerId === seller.id && (!from || doc.date >= from) && (!to || doc.date <= to));
        const sales = sum(sellerDocs.filter((doc) => doc.name === "المبيعات").map((doc) => doc.total));
        const returns = sum(sellerDocs.filter((doc) => doc.name === "مرتجع مبيعات").map((doc) => doc.total));
        return { seller, sales, returns, due: (sales - returns) * seller.rate / 100 };
      });
      headers = ["البائع", "المبيعات", "المرتجعات", "النسبة", "العمولة"];
      rows = commissionRows.map((row) => <tr key={row.seller.id}><td>{row.seller.n}</td><td>{formatMoney(row.sales)}</td><td>{formatMoney(row.returns)}</td><td>{row.seller.rate}%</td><td>{formatMoney(row.due)}</td></tr>);
      summaries.splice(0, summaries.length,
        ["عدد البائعين", commissionRows.length],
        ["صافي مبيعات البائعين", formatMoney(sum(commissionRows.map((row) => row.sales - row.returns)))],
        ["إجمالي العمولات", formatMoney(sum(commissionRows.map((row) => row.due)))]
      );
    } else if (mode === "تفصيلي") {
      headers = ["التاريخ", "الساعة", "الطرف", "الدفع", "الصنف", "الكمية", "السعر", "الإجمالي"];
      rows = docs.flatMap((doc) => doc.cart.map((line, index) =>
        <tr key={doc.id + "-" + index}><td>{dateText(doc.date)}</td><td>{String(doc.hour).padStart(2, "0")}:00</td><td>{partyName(doc.partyId)}</td><td>{paymentName(doc.pay)}</td><td>{itemName(line.itemId)}</td><td>{line.q}</td><td>{formatMoney(line.p)}</td><td>{formatMoney(line.q * line.p)}</td></tr>
      ));
    } else {
      if (groupBy === "الصنف") {
        const map = new Map<string, { quantity: number; total: number }>();
        lines.forEach((line) => {
          const label = itemName(line.itemId);
          const old = map.get(label) || { quantity: 0, total: 0 };
          old.quantity += line.q; old.total += line.q * line.p; map.set(label, old);
        });
        headers = ["الصنف", "عدد الوحدات", "الإجمالي"];
        rows = Array.from(map.entries()).map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.quantity}</td><td>{formatMoney(value.total)}</td></tr>);
      } else {
        const key = (doc: (typeof docs)[number]) => groupBy === "العميل / المورد" ? partyName(doc.partyId)
          : groupBy === "اليوم" ? dateText(doc.date)
          : groupBy === "الساعة" ? String(doc.hour).padStart(2, "0") + ":00"
          : paymentName(doc.pay);
        headers = [groupBy, "عدد الفواتير", "الإجمالي"];
        rows = grouped(docs, key, (doc) => doc.total).map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>);
      }
    }

    const summaryOnly = view === "التقرير الكامل" && mode === "ملخص";
    return <>
      <Panel title="مركز التقارير" hint="تحليل المبيعات والمشتريات والمرتجعات والربحية">
        <div className="erp-form-grid">
          <Field label="القسم"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)}><option>المبيعات</option><option>المشتريات</option></SelectInput></Field>
          <Field label="نوع التقرير"><SelectInput value={view} onChange={(e) => setView(e.target.value)}>{["التقرير الكامل", "المرتجعات", "مقارنة فترتين", "ذروة الساعة واليوم", "طرق الدفع", "عمولات البائعين"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          <Field label="التجميع حسب"><SelectInput value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{["الصنف", "العميل / المورد", "اليوم", "الساعة", "طريقة الدفع"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
      {view !== "مقارنة فترتين" && view !== "ذروة الساعة واليوم" && <SummaryCards items={summaries} />}
      {summaryOnly ? null : <Panel title={view === "التقرير الكامل" ? mode === "تفصيلي" ? "تفاصيل الفواتير والبنود" : "التجميع حسب " + groupBy : view}>
        <DataTable headers={headers}>{rows.length ? rows : <Empty>لا توجد بيانات في الفترة المحددة.</Empty>}</DataTable>
      </Panel>}
      {view === "مقارنة فترتين" && <div className="erp-muted">الفترة السابقة: {previousRange ? previousRange.from + " إلى " + previousRange.to : "حدد فترة بداية ونهاية صحيحتين أولًا."}</div>}
    </>;
  }

  function QueryScreen() {
    const [query, setQuery] = useState("أرصدة العملاء");
    const [q, setQ] = useState("");
    const rows: Array<{ head: string[]; data: ReactNode[] }> = [];
    if (query === "أرصدة العملاء" || query === "أرصدة الموردين") {
      const kind = query === "أرصدة العملاء" ? 1 : 0;
      rows.push({ head: ["الاسم", "الهاتف", "الرصيد"], data: snapshot.parties.filter((p) => p.c === kind && p.bal !== 0).filter((p) => (p.n + p.phone).includes(q)).map((p) => <tr key={p.id}><td>{p.n}</td><td>{p.phone || "—"}</td><td>{formatMoney(p.bal)}</td></tr>) });
    } else if (query === "حركة الخزينة والبنك والمحفظة") {
      rows.push({ head: ["التاريخ", "الحساب", "البيان", "المبلغ"], data: snapshot.ledger.filter((m) => (m.text + ACCOUNTS[m.a]).includes(q)).map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{ACCOUNTS[m.a]}</td><td>{m.text}</td><td>{formatMoney(m.amount)}</td></tr>) });
    } else if (query === "سندات القبض والصرف") {
      rows.push({ head: ["النوع", "الحساب", "المبلغ"], data: snapshot.vouchers.filter((v) => !v.off).filter((v) => (snapshot.parties.find((p) => p.id === v.partyId)?.n || "").includes(q)).map((v) => <tr key={v.id}><td>{v.type}</td><td>{snapshot.parties.find((p) => p.id === v.partyId)?.n || "—"}</td><td>{formatMoney(sum(v.parts))}</td></tr>) });
    } else {
      rows.push({ head: ["التاريخ", "الحركة"], data: snapshot.moves.filter((m) => m.name.includes(query.replace("التحويلات بين الفروع", "تحويلات بين الفروع").replace("التسويات الجردية", "الجرد")) && (m.text + m.name).includes(q)).map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>) });
    }
    return <Panel title="مركز الاستعلامات" hint="استعلام مباشر عن بيانات الحسابات والحركات">
      <div className="erp-form-grid">
        <Field label="نوع الاستعلام"><SelectInput value={query} onChange={(e) => { setQuery(e.target.value); setQ(""); }}><option>أرصدة العملاء</option><option>أرصدة الموردين</option><option>حركة الخزينة والبنك والمحفظة</option><option>سندات القبض والصرف</option><option>التحويلات بين الفروع</option><option>التسويات الجردية</option><option>التوالف والهالك</option></SelectInput></Field>
        <Field label="بحث"><TextInput value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      </div>
      <DataTable headers={rows[0].head}>{rows[0].data.length ? rows[0].data : <Empty>لا توجد نتائج مطابقة.</Empty>}</DataTable>
    </Panel>;
  }

  function StockReports() {
    const [reportType, setReportType] = useState("حركة المخزون الداخلية");
    const [mode, setMode] = useState("تفصيلي");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const inRange = (row: { date: string }) => (!from || row.date >= from) && (!to || row.date <= to);
    const itemName = (id: string) => snapshot.items.find((x) => x.id === id)?.n || "صنف محذوف";
    const branchName = (id: string) => snapshot.branches.find((x) => x.id === id)?.n || id;
    const stockRows = snapshot.stockLog.filter(inRange);
    let headers: string[] = [];
    let rows: ReactNode[] = [];
    let summary: Array<[string, string | number]> = [];
    if (reportType === "حركة المخزون الداخلية") {
      const totalIn = sum(stockRows.filter((x) => x.quantity > 0).map((x) => x.quantity));
      const totalOut = sum(stockRows.filter((x) => x.quantity < 0).map((x) => -x.quantity));
      summary = [
        ["عدد الحركات", stockRows.length],
        ["عدد الأصناف المتحركة", new Set(stockRows.map((x) => x.itemId)).size],
        ["إجمالي الوارد", totalIn],
        ["إجمالي المنصرف", totalOut],
        ["صافي الحركة", totalIn - totalOut],
        ["قيمة الحركة بالتكلفة", formatMoney(sum(stockRows.map((x) => Math.abs(x.quantity) * x.unitCost)))]
      ];
      headers = ["التاريخ", "نوع الحركة", "الصنف", "الفرع", "الكمية", "قيمة الحركة", "البيان"];
      rows = stockRows.slice().reverse().map((entry) => <tr key={entry.id}>
        <td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{itemName(entry.itemId)}</td><td>{branchName(entry.branchId)}</td>
        <td className={entry.quantity >= 0 ? "erp-positive" : "erp-negative"}>{entry.quantity}</td>
        <td>{formatMoney(Math.abs(entry.quantity) * entry.unitCost)}</td><td>{entry.note || "—"}</td>
      </tr>);
    } else if (reportType === "كتالوج الأصناف") {
      const sales = snapshot.docs.filter((d) => d.name === "المبيعات" && inRange(d));
      const purchases = snapshot.docs.filter((d) => d.name === "المشتريات" && inRange(d));
      const rowsData = activeItems.map((item) => ({
        item,
        sold: sum(sales.flatMap((d) => d.cart.filter((l) => l.itemId === item.id).map((l) => l.q))),
        bought: sum(purchases.flatMap((d) => d.cart.filter((l) => l.itemId === item.id).map((l) => l.q))),
        stock: getItemStock(item)
      }));
      summary = [
        ["عدد الأصناف", rowsData.length],
        ["تحركت بيع", rowsData.filter((x) => x.sold > 0).length],
        ["تحركت شراء", rowsData.filter((x) => x.bought > 0).length],
        ["الأصناف الراكدة", rowsData.filter((x) => !x.sold && !x.bought).length],
        ["الكمية المباعة", sum(rowsData.map((x) => x.sold))],
        ["الكمية المشتراة", sum(rowsData.map((x) => x.bought))],
        ["إجمالي المخزون", sum(rowsData.map((x) => x.stock))]
      ];
      headers = ["الكود", "الصنف", "التصنيف", "السعر", "المباع", "المشتَرى", "الرصيد الحالي"];
      rows = rowsData.map(({ item, sold, bought, stock }) => <tr key={item.id}>
        <td>{item.code}</td><td>{item.n}</td><td>{item.cat || "بدون"}</td><td>{formatMoney(item.price)}</td>
        <td>{sold}</td><td>{bought}</td><td>{stock}</td>
      </tr>);
    } else if (reportType === "أرصدة المخزون") {
      const totalQuantity = sum(activeItems.map((item) => getItemStock(item)));
      const totalValue = sum(activeItems.map((item) => getItemStock(item) * item.cost));
      summary = [["إجمالي الكمية", totalQuantity], ["قيمة المخزون بالتكلفة", formatMoney(totalValue)], ["عدد الأصناف", activeItems.length], ["عدد الفروع", activeBranches.length]];
      headers = ["الصنف", "الفرع", "الكمية", "التكلفة", "قيمة الرصيد"];
      rows = activeItems.flatMap((item) => activeBranches.map((branch) => {
        const q = getItemStock(item, branch.id);
        return <tr key={item.id + "-" + branch.id}><td>{item.n}</td><td>{branch.n}</td><td>{q}</td><td>{formatMoney(item.cost)}</td><td>{formatMoney(q * item.cost)}</td></tr>;
      }));
    } else if (reportType === "أصناف تحت الحد الأدنى") {
      const withMinimum = activeItems.filter((item) => item.min > 0);
      const low = withMinimum.filter((item) => getItemStock(item) < item.min);
      summary = [
        ["لها حد طلب", withMinimum.length],
        ["بدون حد طلب", activeItems.length - withMinimum.length],
        ["نفدت تمامًا", activeItems.filter((item) => getItemStock(item) === 0).length],
        ["تحت الحد الأدنى", low.length],
        ["عند الحد", withMinimum.filter((item) => getItemStock(item) === item.min).length],
        ["فوق الحد", withMinimum.filter((item) => getItemStock(item) > item.min).length],
        ["إجمالي العجز", sum(low.map((item) => item.min - getItemStock(item)))]
      ];
      headers = ["الكود", "الصنف", "التصنيف", "الرصيد", "حد الطلب", "العجز"];
      rows = low.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.n}</td><td>{item.cat || "بدون"}</td><td>{getItemStock(item)}</td><td>{item.min}</td><td className="erp-negative">{item.min - getItemStock(item)}</td></tr>);
    } else {
      const all = snapshot.stockLog.filter((entry) => entry.itemId === itemId);
      const item = snapshot.items.find((x) => x.id === itemId);
      let running = item ? getItemStock(item) - sum(all.map((x) => x.quantity)) : 0;
      const chronological = all.slice().sort((a, b) => a.date.localeCompare(b.date));
      const withBalance = chronological.map((entry) => {
        running += entry.quantity;
        return { ...entry, after: running };
      }).filter(inRange).reverse();
      summary = [
        ["الرصيد الحالي", item ? getItemStock(item) : 0],
        ["عدد الحركات", withBalance.length],
        ["الوارد", sum(withBalance.filter((x) => x.quantity > 0).map((x) => x.quantity))],
        ["المنصرف", sum(withBalance.filter((x) => x.quantity < 0).map((x) => -x.quantity))],
        ["قيمة الوارد", formatMoney(sum(withBalance.filter((x) => x.quantity > 0).map((x) => x.quantity * x.unitCost)))],
        ["قيمة المنصرف", formatMoney(sum(withBalance.filter((x) => x.quantity < 0).map((x) => -x.quantity * x.unitCost)))]
      ];
      headers = ["التاريخ", "الحركة", "الفرع", "الوارد / المنصرف", "الرصيد بعدها", "البيان"];
      rows = withBalance.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{branchName(entry.branchId)}</td><td>{entry.quantity}</td><td>{entry.after}</td><td>{entry.note || "—"}</td></tr>);
    }
    const summaryOnly = mode === "ملخص";
    const groupedRows = mode === "مجمّع" && reportType === "حركة المخزون الداخلية"
      ? Array.from(stockRows.reduce((map, entry) => {
          const label = itemName(entry.itemId);
          const old = map.get(label) || { count: 0, quantity: 0, value: 0 };
          old.count += 1; old.quantity += entry.quantity; old.value += Math.abs(entry.quantity) * entry.unitCost; map.set(label, old); return map;
        }, new Map<string, { count: number; quantity: number; value: number }>()).entries())
          .map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.count}</td><td>{value.quantity}</td><td>{formatMoney(value.value)}</td></tr>)
      : rows;
    const displayHeaders = mode === "مجمّع" && reportType === "حركة المخزون الداخلية" ? ["الصنف", "عدد الحركات", "صافي الكمية", "قيمة الحركة"] : headers;
    return <>
      <Panel title="تقارير المخزون" hint="حركة المخزون، كتالوج الأصناف، الأرصدة، الحدود الدنيا وكارت الصنف">
        <div className="erp-form-grid">
          <Field label="التقرير"><SelectInput value={reportType} onChange={(e) => setReportType(e.target.value)}>{["حركة المخزون الداخلية", "كتالوج الأصناف", "أرصدة المخزون", "أصناف تحت الحد الأدنى", "كارت الصنف"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          {reportType === "كارت الصنف" && <Field label="الصنف"><SelectInput value={itemId} onChange={(e) => setItemId(e.target.value)}>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.n}</option>)}</SelectInput></Field>}
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
      <SummaryCards items={summary} />
      {!summaryOnly && <Panel title={reportType}><DataTable headers={displayHeaders}>{groupedRows.length ? groupedRows : <Empty>لا توجد حركات مطابقة.</Empty>}</DataTable></Panel>}
    </>;
  }

  function AccountReports() {
    const [reportType, setReportType] = useState("الخزينة والبنوك والمحافظ");
    const [mode, setMode] = useState("تفصيلي");
    const [partyId, setPartyId] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const inRange = (row: { date: string }) => (!from || row.date >= from) && (!to || row.date <= to);
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    let summary: Array<[string, string | number]> = [];
    let headers: string[] = [];
    let rows: ReactNode[] = [];
    if (reportType === "الخزينة والبنوك والمحافظ") {
      const entries = snapshot.ledger.filter(inRange);
      const income = sum(entries.filter((x) => x.amount > 0).map((x) => x.amount));
      const expense = sum(entries.filter((x) => x.amount < 0).map((x) => -x.amount));
      summary = [["عدد الحركات", entries.length], ["الوارد", formatMoney(income)], ["المنصرف", formatMoney(expense)], ["الصافي", formatMoney(income - expense)], ...ACCOUNTS.map((name, i): [string, string] => [name, formatMoney(snapshot.balances[i])])];
      headers = ["التاريخ", "الحساب", "البيان", "وارد", "صادر"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{ACCOUNTS[entry.a]}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td></tr>);
    } else if (reportType === "المصروفات والإيرادات") {
      const entries = snapshot.expenses.filter(inRange);
      const expenses = sum(entries.filter((x) => x.kind === "مصروف").map((x) => x.amount));
      const income = sum(entries.filter((x) => x.kind === "إيراد").map((x) => x.amount));
      summary = [["إجمالي المصروفات", formatMoney(expenses)], ["إجمالي الإيرادات", formatMoney(income)], ["الصافي", formatMoney(income - expenses)], ["عدد الحركات", entries.length], ["عدد البنود", new Set(entries.map((x) => x.category)).size]];
      headers = ["التاريخ", "النوع", "البند", "الحساب", "المبلغ", "البيان"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.kind}</td><td>{entry.category}</td><td>{ACCOUNTS[entry.account]}</td><td>{formatMoney(entry.amount)}</td><td>{entry.note || "—"}</td></tr>);
      if (mode === "مجمّع") {
        const map = new Map<string, number>();
        entries.forEach((entry) => map.set(entry.category, (map.get(entry.category) || 0) + (entry.kind === "مصروف" ? -entry.amount : entry.amount)));
        headers = ["البند", "صافي الإيرادات بعد المصروفات"];
        rows = Array.from(map.entries()).map(([name, total]) => <tr key={name}><td>{name}</td><td>{formatMoney(total)}</td></tr>);
      }
    } else if (reportType === "كشف حساب العملاء والموردين") {
      const entries = snapshot.partyLog.filter((entry) => (!partyId || entry.partyId === partyId) && inRange(entry));
      const selected = partyId ? snapshot.parties.filter((x) => x.id === partyId) : activeParties;
      summary = [
        ["عدد الحسابات", selected.length],
        ["مستحقات العملاء", formatMoney(sum(selected.filter((x) => x.c === 1).map((x) => x.bal)))],
        ["مستحقات الموردين", formatMoney(sum(selected.filter((x) => x.c === 0).map((x) => x.bal)))],
        ["عدد الحركات", entries.length]
      ];
      headers = ["التاريخ", "الحساب", "الحركة", "التغير", "الرصيد بعدها"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{partyName(entry.partyId)}</td><td>{entry.type}</td><td>{formatMoney(entry.amount)}</td><td>{formatMoney(entry.after)}</td></tr>);
    } else if (reportType === "أعمار الديون") {
      const buckets = ["حتى 30 يوم", "31 إلى 60 يوم", "61 إلى 90 يوم", "أكثر من 90 يوم", "غير مؤرخ"];
      const debtRows: Array<{ name: string; age: string; amount: number }> = [];
      activeParties.filter((party) => party.c === 1 && party.bal > 0).forEach((party) => {
        let remaining = party.bal;
        const invoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.pay === -1 && doc.partyId === party.id).slice().sort((a, b) => b.date.localeCompare(a.date));
        invoices.forEach((doc) => {
          if (remaining <= 0) return;
          const due = Math.min(remaining, doc.total);
          const days = Math.max(0, Math.floor((Date.now() - Date.parse(doc.date)) / 86400000));
          const age = days <= 30 ? buckets[0] : days <= 60 ? buckets[1] : days <= 90 ? buckets[2] : buckets[3];
          debtRows.push({ name: party.n, age, amount: due });
          remaining -= due;
        });
        if (remaining > 0) debtRows.push({ name: party.n, age: buckets[4], amount: remaining });
      });
      summary = [["عدد العملاء المدينين", new Set(debtRows.map((x) => x.name)).size], ["إجمالي الديون", formatMoney(sum(debtRows.map((x) => x.amount)))], ...buckets.map((bucket): [string, string] => [bucket, formatMoney(sum(debtRows.filter((x) => x.age === bucket).map((x) => x.amount)))])];
      headers = ["العميل", "عمر الدين", "المبلغ"];
      rows = debtRows.map((entry, index) => <tr key={entry.name + index}><td>{entry.name}</td><td>{entry.age}</td><td>{formatMoney(entry.amount)}</td></tr>);
    } else {
      const customer = reportType === "تحليل العملاء";
      const kind = customer ? 1 : 0;
      const mainName = customer ? "المبيعات" : "المشتريات";
      const returnName = customer ? "مرتجع مبيعات" : "مرتجع مشتريات";
      const parties = activeParties.filter((party) => party.c === kind);
      const records = parties.map((party) => {
        const docs = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === mainName && inRange(doc));
        const returned = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === returnName && inRange(doc));
        const allDocs = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === mainName);
        const first = allDocs.map((doc) => doc.date).sort()[0] || "";
        const last = allDocs.map((doc) => doc.date).sort().at(-1) || "";
        return { party, docs, returned, first, last, total: sum(docs.map((x) => x.total)), returns: sum(returned.map((x) => x.total)) };
      });
      summary = [
        ["عدد الحسابات", parties.length],
        ["تعاملوا خلال الفترة", records.filter((x) => x.docs.length > 0).length],
        ["جدد خلال الفترة", records.filter((x) => x.first && inRange({ date: x.first })).length],
        ["بلا تعامل", records.filter((x) => !x.docs.length).length],
        ["عدد الفواتير", sum(records.map((x) => x.docs.length))],
        ["إجمالي الحركة", formatMoney(sum(records.map((x) => x.total)))],
        ["المرتجعات", formatMoney(sum(records.map((x) => x.returns)))],
        ["صافي الأرصدة", formatMoney(sum(records.map((x) => x.party.bal)))]
      ];
      headers = [customer ? "العميل" : "المورد", "الحالة", "عدد الفواتير", "الإجمالي", "المرتجعات", "آخر تعامل", "الرصيد الحالي"];
      rows = records.map((entry) => <tr key={entry.party.id}><td>{entry.party.n}</td><td>{entry.docs.length ? "نشط" : "بلا تعامل في الفترة"}</td><td>{entry.docs.length}</td><td>{formatMoney(entry.total)}</td><td>{formatMoney(entry.returns)}</td><td>{entry.last ? dateText(entry.last) : "—"}</td><td>{formatMoney(entry.party.bal)}</td></tr>);
    }

    if (mode === "مجمّع" && reportType === "الخزينة والبنوك والمحافظ") {
      const entries = snapshot.ledger.filter(inRange);
      headers = ["الحساب", "عدد الحركات", "وارد", "صادر", "الصافي"];
      rows = ACCOUNTS.map((accountName, index) => {
        const mine = entries.filter((entry) => entry.a === index);
        const incoming = sum(mine.filter((entry) => entry.amount > 0).map((entry) => entry.amount));
        const outgoing = sum(mine.filter((entry) => entry.amount < 0).map((entry) => -entry.amount));
        return <tr key={accountName}><td>{accountName}</td><td>{mine.length}</td><td>{formatMoney(incoming)}</td><td>{formatMoney(outgoing)}</td><td>{formatMoney(incoming - outgoing)}</td></tr>;
      });
    } else if (mode === "مجمّع" && reportType === "كشف حساب العملاء والموردين") {
      const entries = snapshot.partyLog.filter((entry) => (!partyId || entry.partyId === partyId) && inRange(entry));
      const grouped = new Map<string, { count: number; change: number; after: number }>();
      entries.forEach((entry) => {
        const current = grouped.get(entry.partyId) || { count: 0, change: 0, after: entry.after };
        current.count += 1;
        current.change += entry.amount;
        current.after = entry.after;
        grouped.set(entry.partyId, current);
      });
      headers = ["الحساب", "عدد الحركات", "صافي التغير", "الرصيد الحالي"];
      rows = Array.from(grouped.entries()).map(([id, value]) => <tr key={id}><td>{partyName(id)}</td><td>{value.count}</td><td>{formatMoney(value.change)}</td><td>{formatMoney(snapshot.parties.find((party) => party.id === id)?.bal ?? value.after)}</td></tr>);
    } else if (mode === "مجمّع" && reportType === "أعمار الديون") {
      // Group the same aging buckets by total amount.
      const debtAges = ["حتى 30 يوم", "31 إلى 60 يوم", "61 إلى 90 يوم", "أكثر من 90 يوم", "غير مؤرخ"];
      headers = ["عمر الدين", "إجمالي المديونية"];
      rows = debtAges.map((age) => {
        const totalForAge = snapshot.parties.filter((party) => party.c === 1 && !party.off).reduce((sumForParty, party) => {
          const invoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.pay === -1 && doc.partyId === party.id);
          let remaining = party.bal;
          let owed = 0;
          invoices.slice().sort((a, b) => b.date.localeCompare(a.date)).forEach((doc) => {
            if (remaining <= 0) return;
            const amount = Math.min(remaining, doc.total);
            const days = Math.max(0, Math.floor((Date.now() - Date.parse(doc.date)) / 86400000));
            const bucket = days <= 30 ? debtAges[0] : days <= 60 ? debtAges[1] : days <= 90 ? debtAges[2] : debtAges[3];
            if (bucket === age) owed += amount;
            remaining -= amount;
          });
          if (remaining > 0 && age === debtAges[4]) owed += remaining;
          return sumForParty + owed;
        }, 0);
        return <tr key={age}><td>{age}</td><td>{formatMoney(totalForAge)}</td></tr>;
      });
    }
    const summaryOnly = mode === "ملخص";
    return <>
      <Panel title="تقارير الحسابات" hint="تحليل الخزائن والمصروفات والديون والعملاء والموردين">
        <div className="erp-form-grid">
          <Field label="نوع التقرير"><SelectInput value={reportType} onChange={(e) => setReportType(e.target.value)}>{["الخزينة والبنوك والمحافظ", "المصروفات والإيرادات", "كشف حساب العملاء والموردين", "أعمار الديون", "تحليل العملاء", "تحليل الموردين"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          {reportType === "كشف حساب العملاء والموردين" && <Field label="الحساب"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)}><option value="">كل الحسابات</option>{activeParties.map((party) => <option key={party.id} value={party.id}>{party.n}</option>)}</SelectInput></Field>}
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
      <SummaryCards items={summary} />
      {!summaryOnly && <Panel title={reportType}><DataTable headers={headers}>{rows.length ? rows : <Empty>لا توجد بيانات مطابقة.</Empty>}</DataTable></Panel>}
    </>;
  }

  function FinalAccounts() {
    const customerDebts = sum(snapshot.parties.filter((p) => p.c === 1 && p.bal > 0).map((p) => p.bal));
    const supplierDebts = sum(snapshot.parties.filter((p) => p.c === 0 && p.bal > 0).map((p) => p.bal));
    const inventory = sum(activeItems.map((x) => getItemStock(x) * x.cost));
    const assets: Array<[string, number]> = [
      ["الخزينة", snapshot.balances[0]], ["البنك", snapshot.balances[1]], ["المحفظة", snapshot.balances[2]],
      ["العملاء المدينون", customerDebts], ["المخزون بالتكلفة", inventory]
    ];
    const debts: Array<[string, number]> = [["الموردون الدائنون", supplierDebts]];
    const assetsTotal = sum(assets.map((x) => x[1]));
    const debtsTotal = sum(debts.map((x) => x[1]));
    return <>
      <SummaryCards items={[["إجمالي الأصول", formatMoney(assetsTotal)], ["إجمالي الخصوم", formatMoney(debtsTotal)], ["صافي المركز المالي", formatMoney(assetsTotal - debtsTotal)]]} />
      <div className="erp-two-col">
        <Panel title="الأصول"><DataTable headers={["البند", "المبلغ"]}>{assets.map(([n, v]) => <tr key={n}><td>{n}</td><td>{formatMoney(Number(v))}</td></tr>)}</DataTable></Panel>
        <Panel title="الخصوم"><DataTable headers={["البند", "المبلغ"]}>{debts.map(([n, v]) => <tr key={n}><td>{n}</td><td>{formatMoney(Number(v))}</td></tr>)}</DataTable></Panel>
      </div>
    </>;
  }

  function BankReports() {
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const entries = snapshot.ledger.filter((m) => m.a === 1 && (!from || m.date >= from) && (!to || m.date <= to));
    return <>
      <Panel title="تقارير البنك">
        <div className="erp-form-grid"><Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      </Panel>
      <SummaryCards items={[["رصيد البنك", formatMoney(snapshot.balances[1])], ["إجمالي الوارد", formatMoney(sum(entries.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(entries.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title="حركات البنك"><DataTable headers={["التاريخ", "البيان", "وارد", "صادر"]}>{entries.map((x) => <tr key={x.id}><td>{dateText(x.date)}</td><td>{x.text}</td><td>{x.amount > 0 ? formatMoney(x.amount) : "—"}</td><td>{x.amount < 0 ? formatMoney(-x.amount) : "—"}</td></tr>)}{!entries.length && <Empty />}</DataTable></Panel>
    </>;
  }

  function CommissionScreen() {
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const reports = activeSellers.map((seller) => {
      const docs = snapshot.docs.filter((doc) => doc.sellerId === seller.id && (!from || doc.date >= from) && (!to || doc.date <= to));
      const sales = sum(docs.filter((d) => d.name === "المبيعات").map((d) => d.total));
      const returns = sum(docs.filter((d) => d.name === "مرتجع مبيعات").map((d) => d.total));
      return { seller, sales, returns, commission: (sales - returns) * seller.rate / 100 };
    });
    return <>
      <Panel title="تقرير عمولات البائعين">
        <div className="erp-form-grid"><Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      </Panel>
      <SummaryCards items={[["عدد البائعين", reports.length], ["إجمالي المبيعات", formatMoney(sum(reports.map((r) => r.sales - r.returns)))], ["إجمالي العمولات", formatMoney(sum(reports.map((r) => r.commission)))]]} />
      <Panel title="تفاصيل العمولات"><DataTable headers={["البائع", "المبيعات", "المرتجعات", "النسبة", "العمولة"]}>{reports.map((r) => <tr key={r.seller.id}><td>{r.seller.n}</td><td>{formatMoney(r.sales)}</td><td>{formatMoney(r.returns)}</td><td>{r.seller.rate}%</td><td>{formatMoney(r.commission)}</td></tr>)}{!reports.length && <Empty />}</DataTable></Panel>
    </>;
  }

  function CashLedger() {
    const [account, setAccount] = useState("all");
    const entries = snapshot.ledger.filter((x) => account === "all" || x.a === Number(account)).slice().sort((a, b) => b.date.localeCompare(a.date));
    return <Panel title="كشف حساب تفصيلي" hint="حركة الوارد والصادر على الحسابات">
      <Field label="الحساب"><SelectInput value={account} onChange={(e) => setAccount(e.target.value)}><option value="all">كل الحسابات</option>{ACCOUNTS.map((x, i) => <option key={x} value={i}>{x}</option>)}</SelectInput></Field>
      <DataTable headers={["التاريخ", "الحساب", "البيان", "وارد", "صادر"]}>{entries.map((x) => <tr key={x.id}><td>{dateText(x.date)}</td><td>{ACCOUNTS[x.a]}</td><td>{x.text}</td><td>{x.amount > 0 ? formatMoney(x.amount) : "—"}</td><td>{x.amount < 0 ? formatMoney(-x.amount) : "—"}</td></tr>)}{!entries.length && <Empty />}</DataTable>
    </Panel>;
  }

  function OpeningBalances() {
    const [values, setValues] = useState(snapshot.balances.map(String));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      await run("balances.set", { balances: values.map(Number) });
    };
    return <Panel title="الأرصدة الافتتاحية" hint="تحديد رصيد بداية الحسابات">
      <form className="erp-form-grid" onSubmit={save}>
        {ACCOUNTS.map((a, i) => <Field key={a} label={a}><TextInput type="number" step="0.01" value={values[i]} onChange={(e) => setValues((old) => old.map((x, index) => index === i ? e.target.value : x))} /></Field>)}
        <div className="erp-form-actions"><Action type="submit">حفظ الأرصدة الافتتاحية</Action></div>
      </form>
      {messageBox()}
    </Panel>;
  }

  function ShiftScreen() {
    return <>
      <SummaryCards items={[["الرصيد النقدي", formatMoney(snapshot.balances[0])], ["حركات اليوم", snapshot.ledger.filter((x) => x.date === today() && x.a === 0).length], ["مبيعات اليوم", formatMoney(snapshot.week[6])]]} />
      <Panel title="ملخص الوردية"><p className="erp-muted">تظهر هنا حركات الخزينة المسجلة لهذا اليوم. إدارة فتح وإغلاق الورديات والتحويل بين الكاشير والخزينة تتطلب ربط مستخدمين فعليين بجلسات دخول مستقلة.</p><DataTable headers={["التاريخ", "البيان", "وارد", "صادر"]}>{snapshot.ledger.filter((x) => x.a === 0 && x.date === today()).map((x) => <tr key={x.id}><td>{dateText(x.date)}</td><td>{x.text}</td><td>{x.amount > 0 ? formatMoney(x.amount) : "—"}</td><td>{x.amount < 0 ? formatMoney(-x.amount) : "—"}</td></tr>)}</DataTable></Panel>
    </>;
  }

  function BarcodeScreen() {
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [copies, setCopies] = useState("4");
    const item = snapshot.items.find((x) => x.id === itemId);
    return <Panel title="ملصقات الباركود" hint="اختر الصنف وعدد الملصقات ثم اطبع">
      <div className="erp-form-grid">
        <Field label="الصنف"><SelectInput value={itemId} onChange={(e) => setItemId(e.target.value)}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field>
        <Field label="عدد الملصقات"><TextInput type="number" min="1" max="100" value={copies} onChange={(e) => setCopies(e.target.value)} /></Field>
        <div className="erp-form-actions no-print"><Action onClick={() => window.print()}>طباعة الملصقات</Action></div>
      </div>
      <div className="erp-labels">{item && Array.from({ length: Math.min(100, Math.max(1, Number(copies) || 1)) }, (_, i) => <div className="erp-barcode-label" key={i}><b>{item.n}</b><strong>{formatMoney(item.price)}</strong><BarcodePattern value={item.bar} /><small>{item.bar}</small></div>)}</div>
    </Panel>;
  }

  // Keep page component identities stable while the parent receives fresh
  // snapshots. The renderer refs point at the newest closures, while each
  // stable wrapper owns the screen's hooks and preserves its draft form state.
  const screenRenderersRef = useRef({
    ItemsScreen, PartiesScreen, InvoiceScreen, VoucherScreen, StockScreen,
    TransferScreen, AccountScreen, ExpensesScreen, ChecksScreen, BankMatchScreen,
    MoneyTransferScreen, BranchesScreen, CrudPeopleScreen, ReportsScreen,
    QueryScreen, StockReports, AccountReports, FinalAccounts, BankReports,
    CommissionScreen, CashLedger, OpeningBalances, ShiftScreen, BarcodeScreen
  });
  screenRenderersRef.current = {
    ItemsScreen, PartiesScreen, InvoiceScreen, VoucherScreen, StockScreen,
    TransferScreen, AccountScreen, ExpensesScreen, ChecksScreen, BankMatchScreen,
    MoneyTransferScreen, BranchesScreen, CrudPeopleScreen, ReportsScreen,
    QueryScreen, StockReports, AccountReports, FinalAccounts, BankReports,
    CommissionScreen, CashLedger, OpeningBalances, ShiftScreen, BarcodeScreen
  };
  const stableScreensRef = useRef<{
    ItemsScreen: () => ReactNode;
    PartiesScreen: () => ReactNode;
    InvoiceScreen: (props: { name: string }) => ReactNode;
    VoucherScreen: () => ReactNode;
    StockScreen: (props: { mode: "opening" | "set" | "waste" | "count" }) => ReactNode;
    TransferScreen: () => ReactNode;
    AccountScreen: (props: { account: number; name: string }) => ReactNode;
    ExpensesScreen: () => ReactNode;
    ChecksScreen: () => ReactNode;
    BankMatchScreen: () => ReactNode;
    MoneyTransferScreen: () => ReactNode;
    BranchesScreen: () => ReactNode;
    CrudPeopleScreen: (props: { mode: "users" | "sellers" }) => ReactNode;
    ReportsScreen: () => ReactNode;
    QueryScreen: () => ReactNode;
    StockReports: () => ReactNode;
    AccountReports: () => ReactNode;
    FinalAccounts: () => ReactNode;
    BankReports: () => ReactNode;
    CommissionScreen: () => ReactNode;
    CashLedger: () => ReactNode;
    OpeningBalances: () => ReactNode;
    ShiftScreen: () => ReactNode;
    BarcodeScreen: () => ReactNode;
  } | null>(null);
  if (!stableScreensRef.current) {
    const renderers = screenRenderersRef;
    stableScreensRef.current = {
      ItemsScreen: () => renderers.current.ItemsScreen(),
      PartiesScreen: () => renderers.current.PartiesScreen(),
      InvoiceScreen: (props) => renderers.current.InvoiceScreen(props),
      VoucherScreen: () => renderers.current.VoucherScreen(),
      StockScreen: (props) => renderers.current.StockScreen(props),
      TransferScreen: () => renderers.current.TransferScreen(),
      AccountScreen: (props) => renderers.current.AccountScreen(props),
      ExpensesScreen: () => renderers.current.ExpensesScreen(),
      ChecksScreen: () => renderers.current.ChecksScreen(),
      BankMatchScreen: () => renderers.current.BankMatchScreen(),
      MoneyTransferScreen: () => renderers.current.MoneyTransferScreen(),
      BranchesScreen: () => renderers.current.BranchesScreen(),
      CrudPeopleScreen: (props) => renderers.current.CrudPeopleScreen(props),
      ReportsScreen: () => renderers.current.ReportsScreen(),
      QueryScreen: () => renderers.current.QueryScreen(),
      StockReports: () => renderers.current.StockReports(),
      AccountReports: () => renderers.current.AccountReports(),
      FinalAccounts: () => renderers.current.FinalAccounts(),
      BankReports: () => renderers.current.BankReports(),
      CommissionScreen: () => renderers.current.CommissionScreen(),
      CashLedger: () => renderers.current.CashLedger(),
      OpeningBalances: () => renderers.current.OpeningBalances(),
      ShiftScreen: () => renderers.current.ShiftScreen(),
      BarcodeScreen: () => renderers.current.BarcodeScreen()
    };
  }
  const Stable = stableScreensRef.current!;

  function PageContent() {
    if (page === "المبيعات" || page === "المشتريات" || page === "مرتجع مبيعات" || page === "مرتجع مشتريات") return <Stable.InvoiceScreen name={page} />;
    if (page === "السداد") return <Stable.VoucherScreen />;
    if (page === "الأصناف") return <Stable.ItemsScreen />;
    if (page === "العملاء والموردون") return <Stable.PartiesScreen />;
    if (page === "تحويلات بين الفروع") return <Stable.TransferScreen />;
    if (page === "مخزون أول المدة") return <Stable.StockScreen mode="opening" />;
    if (page === "تسوية سريعة") return <Stable.StockScreen mode="set" />;
    if (page === "التوالف والهالك") return <Stable.StockScreen mode="waste" />;
    if (page === "الجرد") return <Stable.StockScreen mode="count" />;
    if (page === "ملصقات الباركود") return <Stable.BarcodeScreen />;
    if (page === "الخزينة") return <Stable.AccountScreen account={0} name="الخزينة" />;
    if (page === "البنوك") return <Stable.AccountScreen account={1} name="البنك" />;
    if (page === "المحافظ") return <Stable.AccountScreen account={2} name="المحفظة" />;
    if (page === "المصروفات والإيرادات") return <Stable.ExpensesScreen />;
    if (page === "الحسابات" || page === "تقارير الحسابات") return <Stable.AccountReports />;
    if (page === "كشف حساب تفصيلي") return <Stable.CashLedger />;
    if (page === "الرصيد الافتتاحي") return <Stable.OpeningBalances />;
    if (page === "الشيكات") return <Stable.ChecksScreen />;
    if (page === "تقارير البنوك") return <Stable.BankReports />;
    if (page === "المطابقة البنكية") return <Stable.BankMatchScreen />;
    if (page === "التحويلات المالية") return <Stable.MoneyTransferScreen />;
    if (page === "مركز التقارير") return <Stable.ReportsScreen />;
    if (page === "مركز الاستعلامات") return <Stable.QueryScreen />;
    if (page === "تقارير المخزون") return <Stable.StockReports />;
    if (page === "الحسابات الختامية") return <Stable.FinalAccounts />;
    if (page === "الفروع") return <Stable.BranchesScreen />;
    if (page === "المستخدمين") return <Stable.CrudPeopleScreen mode="users" />;
    if (page === "البائعين") return <Stable.CrudPeopleScreen mode="sellers" />;
    if (page === "العمولات") return <Stable.CommissionScreen />;
    if (page === "الورديات") return <Stable.ShiftScreen />;
    return <Panel title={page}><p className="erp-muted">هذه الشاشة غير مفعّلة بعد.</p></Panel>;
  }

  return <div className="erp-workspace">
    <div className="erp-page-title">
      <div><span>REE ERP</span><h1>{page}</h1></div>
      <small>بيانات محدثة من قاعدة المتجر · {new Date().toLocaleDateString("ar-EG")}</small>
    </div>
    {PageContent()}
    {messageBox()}
  </div>;
}
