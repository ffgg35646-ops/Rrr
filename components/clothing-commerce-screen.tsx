"use client";

import { useMemo, useState } from "react";
import { formatMoney, type ShopSnapshot, type InvoiceLine } from "@/lib/shop-data";
import { getUserFacingError } from "@/lib/user-facing-error";
import { getBusinessDomainSourceKey } from "@/lib/business-domain";

type Props = { snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; onNavigate?: (page: string) => void; viewMode?: "cashier" | "management"; initialTab?: string; sourceSystem?: string; businessLabel?: string; enableShipping?: boolean };
const id = () => crypto.randomUUID();
const today = () => { const date = new Date(); return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); };

export default function CommerceOperationsScreen({ snapshot, onCommit, onNavigate = () => undefined, viewMode = "management", initialTab, sourceSystem, businessLabel, enableShipping = true }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const formatCurrencyAmount = (value: number) => formatMoney(value, currencyCode);
  const [tab, setTab] = useState(initialTab || (viewMode === "management" ? "overview" : "shipping"));
  const [partyId, setPartyId] = useState(snapshot.parties.find(x => x.c === 1)?.id || "");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [branchId, setBranchId] = useState(snapshot.branches.find(x => !x.off)?.id || "");
  const [itemId, setItemId] = useState(snapshot.items.find(x => !x.off)?.id || "");
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [shippingFee, setShippingFee] = useState("0");
  const [notes, setNotes] = useState("");
  const [promotionName, setPromotionName] = useState("");
  const [promotionKind, setPromotionKind] = useState<"p" | "v">("p");
  const [promotionValue, setPromotionValue] = useState("10");
  const [promotionTarget, setPromotionTarget] = useState<"all" | "category" | "item">("all");
  const [promotionTargetId, setPromotionTargetId] = useState("");
  const [startsAt, setStartsAt] = useState(today());
  const [endsAt, setEndsAt] = useState(today());
  const [capitalKind, setCapitalKind] = useState<"إضافة" | "سحب">("إضافة");
  const [capitalAmount, setCapitalAmount] = useState("");
  const [capitalAccount, setCapitalAccount] = useState("0");
  const [capitalNote, setCapitalNote] = useState("");
  const [discountLimit, setDiscountLimit] = useState(String(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10));
  const [companyByOrder, setCompanyByOrder] = useState<Record<string, string>>({});
  const [trackingByOrder, setTrackingByOrder] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sourceSystemKey = String(sourceSystem || getBusinessDomainSourceKey(snapshot.businessDomainKey, snapshot.businessDomainName) || "clothing").trim() || "clothing";
  const domainLabel = String(businessLabel || snapshot.businessDomainName || "النشاط").trim() || "النشاط";
  const item = snapshot.items.find(x => x.id === itemId);
  const variant = item?.variants?.find(x => x.id === variantId && !x.off);
  const customers = snapshot.parties.filter(x => x.c === 1 && !x.off);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const stock = variant ? Number(variant.stock[branchId] || 0) : Number(item?.stock[branchId] || 0);
  const matchesDomainSource = (value: unknown) => String(value || "") === sourceSystemKey || (sourceSystemKey === "clothing-commerce" && String(value || "") === "clothing");
  const domainPromotions = useMemo(() => snapshot.clothingPromotions.filter(x => matchesDomainSource(x.sourceSystem) || (sourceSystemKey === "clothing-commerce" && !String(x.sourceSystem || ""))), [snapshot.clothingPromotions, sourceSystemKey]);
  const activePromotions = useMemo(() => domainPromotions.filter(x => x.active && x.startsAt <= today() && x.endsAt >= today()), [domainPromotions]);
  const sales = snapshot.docs.filter(x => x.name === "المبيعات" && matchesDomainSource(x.sourceSystem) && x.branchId === branchId);
  const returns = snapshot.docs.filter(x => x.name === "مرتجع مبيعات" && matchesDomainSource(x.sourceSystem) && x.branchId === branchId);
  const domainOrders = snapshot.deliveryOrders.filter(x => matchesDomainSource(x.sourceSystem));
  const domainCapitalMovements = snapshot.capitalMovements.filter(x => matchesDomainSource(x.sourceSystem));
  const revenue = sales.reduce((n,x)=>n+x.total,0) - returns.reduce((n,x)=>n+x.total,0);
  const cost = sales.reduce((n,x)=>n+x.cart.reduce((a,l)=>a+l.q*l.cost,0),0) - returns.reduce((n,x)=>n+x.cart.reduce((a,l)=>a+l.q*l.cost,0),0);
  const expenses = snapshot.expenses.filter(x=>x.kind==="مصروف" && matchesDomainSource((x as typeof x & {sourceSystem?:string}).sourceSystem)).reduce((n,x)=>n+x.amount,0);
  const grossProfit = revenue - cost;
  const netProfit = grossProfit - expenses;
  const managementLinks: Array<{ label: string; description: string; targetPage?: string; targetTab?: string }> = [
    { label: "المخزن", description: "أرصدة المخزون وحركات الاستلام والصرف والتحويل والجرد.", targetPage: "المخزون" },
    { label: "الموردون", description: "عرض الموردين وإضافة مورد جديد من نفس الصفحة.", targetPage: "الموردون" },
    { label: "حسابات الآجل", description: "أرصدة العملاء وحدود الائتمان والمتبقي على الحسابات.", targetPage: "العملاء" },
    { label: "تحصيل حسابات الآجل", description: "تسجيل دفعات العملاء وربطها بالفواتير المستحقة.", targetPage: "إضافة عملية دفع عميل" },
    { label: "رأس المال والأرباح", description: "حركة رأس المال وملخص ربحية " + domainLabel + ".", targetTab: "capital" },
    { label: "الأصناف", description: "إضافة وتعديل الأصناف وأسعار البيع والتكلفة.", targetPage: "المنتجات" },
    { label: "المقاسات والألوان", description: "إدارة متغيرات الصنف والمقاسات والألوان ومخزون كل متغير.", targetPage: "المنتجات" },
    { label: "المشتريات", description: "فواتير شراء البضاعة وأوامر الشراء ومرتجعاتها.", targetPage: "المشتريات" }
  ];
  const addLine = () => {
    if (!item) return;
    if (item.variants?.length && !variant) return window.alert("اختر خاصية الصنف المطلوبة.");
    const q = Number(quantity);
    if (!Number.isInteger(q) || q < 1 || q + lines.filter(x=>x.itemId===item.id && x.variantId===variantId).reduce((n,x)=>n+x.q,0) > stock) return window.alert("راجع الكمية والمخزون.");
    setLines(old=>[...old,{itemId:item.id,...(variant?{variantId:variant.id}:{}),q,p:variant?.price ?? item.price,cost:variant?.cost ?? item.cost}]);
    setQuantity("1");
  };
  const createOrder = async () => {
    const party = customers.find(x=>x.id===partyId);
    if (!party || !lines.length || !phone.trim() || !address.trim()) return window.alert("أكمل العميل والهاتف والعنوان وأضف صنفًا.");
    setBusy(true); setMessage("");
    try {
      await onCommit("delivery.create",{order:{id:id(),code:"SHP-"+String(snapshot.deliveryOrders.length+1).padStart(6,"0"),partyId,phone,address,branchId,lines,shippingFee:Number(shippingFee),sourceSystem:sourceSystemKey,status:"جديد",company:"",trackingNo:"",notes}});
      setLines([]);setNotes("");setShippingFee("0");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ أوردر الشحن.")); }
    finally { setBusy(false); }
  };
  const savePromotion = async () => {
    if (!promotionName.trim()) return window.alert("اكتب اسم العرض.");
    setBusy(true); setMessage("");
    try {
      await onCommit("promotion.save",{promotion:{id:id(),name:promotionName,kind:promotionKind,value:Number(promotionValue),target:promotionTarget,targetId:promotionTargetId,startsAt,endsAt,active:true,sourceSystem:sourceSystemKey}});
      setPromotionName("");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ العرض.")); }
    finally {setBusy(false);}
  };
  const moveCapital = async () => {
    const amount=Number(capitalAmount);
    if (!Number.isFinite(amount)||amount<=0) return window.alert("أدخل مبلغًا صحيحًا.");
    setBusy(true); setMessage("");
    try { await onCommit("capital.move",{kind:capitalKind,amount,account:Number(capitalAccount),note:capitalNote,sourceSystem:sourceSystemKey});setCapitalAmount("");setCapitalNote(""); }
    catch (error) { setMessage(getUserFacingError(error, "تعذر تسجيل حركة رأس المال.")); }
    finally {setBusy(false);}
  };
  const updateOrder = async (orderId:string,status:string) => {
    const order=domainOrders.find(x=>x.id===orderId);
    if (!order) return;
    setBusy(true); setMessage("");
    try {
      await onCommit("delivery.update",{orderId,status,company:companyByOrder[orderId] ?? order.company,trackingNo:trackingByOrder[orderId] ?? order.trackingNo});
      setCompanyByOrder(current=>{const next={...current};delete next[orderId];return next;});
      setTrackingByOrder(current=>{const next={...current};delete next[orderId];return next;});
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تحديث طلب الشحن.")); }
    finally { setBusy(false); }
  };
  const nextShipmentStatuses = (status:string) => status === "جديد" ? ["جديد","قيد التجهيز","ملغي"]
    : status === "قيد التجهيز" ? ["قيد التجهيز","خرج للشحن","ملغي"]
      : status === "خرج للشحن" ? ["خرج للشحن","تم التسليم"] : [status];
  const deletePromotion = async (promotionId:string) => {
    setBusy(true); setMessage("");
    try { await onCommit("promotion.delete",{promotionId}); }
    catch (error) { setMessage(getUserFacingError(error, "تعذر حذف العرض.")); }
    finally { setBusy(false); }
  };
  const saveDiscountLimit = async () => {
    setBusy(true); setMessage("");
    try { await onCommit("cashier.discount.limit",{percent:Number(discountLimit)}); }
    catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ حد الخصم.")); }
    finally { setBusy(false); }
  };
  return <div className="erp-workspace">
    {message && <div className="erp-message error" role="alert">{message}</div>}
    {viewMode === "management" && <section className="erp-panel">
      <header className="erp-panel-heading">
        <div><h2>واجهة إدارة {domainLabel}</h2><small>إدارة المخزن والموردين والحسابات الآجلة والأصناف والمقاسات والنتائج المالية.</small></div>
        <button type="button" className="erp-action primary" onClick={() => onNavigate("نقاط البيع")}>فتح وجه الكاشير</button>
      </header>
    </section>}
    {viewMode === "management" && <div className="erp-toolbar">
      {[[ "overview","الإدارة" ],...(enableShipping ? [[ "shipping","طلبات الشحن" ]] : []),[ "offers","العروض" ],[ "capital","رأس المال والأرباح" ]].map(([key,label])=><button key={key} className={"erp-action "+(tab===key?"primary":"secondary")} onClick={()=>setTab(key)}>{label}</button>)}
    </div>}
    {viewMode === "management" && tab === "overview" && <section className="erp-panel">
      <header className="erp-panel-heading"><h2>إدارة النشاط</h2><small>اختر القسم المطلوب. جميع الأقسام تستخدم بيانات النشاط والمخزون الحاليين.</small></header>
      <div className="erp-summary-grid">{managementLinks.map((link) => <article className="erp-summary" key={link.label}>
        <b>{link.label}</b><small>{link.description}</small>
        <button type="button" className="erp-action secondary" onClick={() => link.targetTab ? setTab(link.targetTab) : link.targetPage && onNavigate(link.targetPage)}>فتح القسم</button>
      </article>)}</div>
    </section>}
    {enableShipping && tab==="shipping" && <>
      <div className="erp-summary-grid"><article className="erp-summary"><small>طلبات جديدة</small><b>{domainOrders.filter(x=>x.status==="جديد").length}</b></article><article className="erp-summary"><small>قيد التجهيز / الشحن</small><b>{domainOrders.filter(x=>["قيد التجهيز","خرج للشحن"].includes(x.status)).length}</b></article><article className="erp-summary"><small>تم التسليم</small><b>{domainOrders.filter(x=>x.status==="تم التسليم").length}</b></article></div>
      <section className="erp-panel"><header className="erp-panel-heading"><h2>إنشاء أوردر شحن</h2><small>يتم التحقق من توافر المقاس واللون في مخزون الفرع قبل الحفظ.</small></header>
        <div className="erp-form-grid">
          <label className="erp-field"><span>العميل</span><select value={partyId} onChange={e=>{setPartyId(e.target.value);const p=customers.find(x=>x.id===e.target.value);setPhone(p?.phone||"");setAddress(p?.address1||"");}}>{customers.map(x=><option key={x.id} value={x.id}>{x.n}</option>)}</select></label>
          <label className="erp-field"><span>الهاتف</span><input value={phone} onChange={e=>setPhone(e.target.value)}/></label>
          <label className="erp-field"><span>عنوان التسليم</span><input value={address} onChange={e=>setAddress(e.target.value)}/></label>
          <label className="erp-field"><span>الفرع</span><select value={branchId} onChange={e=>setBranchId(e.target.value)}>{snapshot.branches.filter(x=>!x.off).map(x=><option key={x.id} value={x.id}>{x.n}</option>)}</select></label>
          <label className="erp-field"><span>الصنف</span><select value={itemId} onChange={e=>{setItemId(e.target.value);setVariantId("");}}>{snapshot.items.filter(x=>!x.off).map(x=><option key={x.id} value={x.id}>{x.n}</option>)}</select></label>
          {item?.variants?.length ? <label className="erp-field"><span>اللون والمقاس</span><select value={variantId} onChange={e=>setVariantId(e.target.value)}><option value="">اختر المتغير</option>{item.variants.filter(x=>!x.off).map(x=><option key={x.id} value={x.id}>{x.color} · {x.size} · متاح {x.stock[branchId]||0}</option>)}</select></label>:null}
          <label className="erp-field"><span>الكمية</span><input type="number" min="1" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
          <label className="erp-field"><span>مصاريف الشحن</span><input type="number" min="0" step=".01" value={shippingFee} onChange={e=>setShippingFee(e.target.value)}/></label>
          <label className="erp-field"><span>ملاحظات</span><input value={notes} onChange={e=>setNotes(e.target.value)}/></label>
          <div className="erp-form-actions"><button className="erp-action secondary" type="button" onClick={addLine}>إضافة الصنف للطلب</button></div>
        </div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الصنف</th><th>المقاس/اللون</th><th>الكمية</th><th>السعر</th><th></th></tr></thead><tbody>{lines.map((l,i)=>{const p=snapshot.items.find(x=>x.id===l.itemId);const v=p?.variants?.find(x=>x.id===l.variantId);return <tr key={i}><td>{p?.n}</td><td>{v? v.color+" · "+v.size:"—"}</td><td>{l.q}</td><td>{formatCurrencyAmount(l.p)}</td><td><button className="erp-action danger" onClick={()=>setLines(old=>old.filter((_,j)=>j!==i))}>حذف</button></td></tr>})}</tbody></table></div>
        <div className="erp-form-actions"><button className="erp-action primary" disabled={busy} onClick={createOrder}>حفظ أوردر الشحن</button></div><small className="erp-muted">العروض السارية: {activePromotions.length}. يطبق النظام تلقائيًا أفضل خصم مطابق للصنف دون جمع العروض فوق بعضها.</small>
      </section>
      <section className="erp-panel"><header className="erp-panel-heading"><h2>متابعة الطلبات</h2></header><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الطلب</th><th>العميل</th><th>الهاتف</th><th>العنوان</th><th>الإجمالي</th><th>الحالة</th>{viewMode === "management" && <><th>شركة الشحن</th><th>رقم التتبع</th><th>الإجراء</th></>}</tr></thead><tbody>{domainOrders.map(o=><tr key={o.id}><td>{o.code}</td><td>{customers.find(x=>x.id===o.partyId)?.n||"—"}</td><td>{o.phone}</td><td>{o.address}</td><td>{formatCurrencyAmount(o.total)}</td><td>{o.status}</td>{viewMode === "management" && <><td><input value={companyByOrder[o.id] ?? o.company} onChange={e=>setCompanyByOrder(current=>({...current,[o.id]:e.target.value}))} placeholder="شركة الشحن"/></td><td><input value={trackingByOrder[o.id] ?? o.trackingNo} onChange={e=>setTrackingByOrder(current=>({...current,[o.id]:e.target.value}))} placeholder="رقم التتبع"/></td><td><select value={o.status} disabled={["تم التسليم","ملغي"].includes(o.status)} onChange={e=>updateOrder(o.id,e.target.value)}>{nextShipmentStatuses(o.status).map(status=><option key={status}>{status}</option>)}</select><button type="button" className="erp-action secondary" disabled={busy||["تم التسليم","ملغي"].includes(o.status)} onClick={()=>updateOrder(o.id,o.status)}>حفظ بيانات الشحن</button></td></>}</tr>)}</tbody></table></div></section>
    </>}
    {tab==="offers" && <>
      {viewMode === "management" && <section className="erp-panel"><header className="erp-panel-heading"><h2>إنشاء عرض ترويجي</h2><small>تحديد نطاق العرض ومدة سريانه.</small></header>
        <div className="erp-form-grid">
          <label className="erp-field"><span>اسم العرض</span><input value={promotionName} onChange={e=>setPromotionName(e.target.value)}/></label>
          <label className="erp-field"><span>نوع الخصم</span><select value={promotionKind} onChange={e=>setPromotionKind(e.target.value as "p"|"v")}><option value="p">نسبة مئوية</option><option value="v">مبلغ ثابت</option></select></label>
          <label className="erp-field"><span>قيمة الخصم</span><input type="number" min=".01" step=".01" value={promotionValue} onChange={e=>setPromotionValue(e.target.value)}/></label>
          <label className="erp-field"><span>ينطبق على</span><select value={promotionTarget} onChange={e=>setPromotionTarget(e.target.value as "all"|"category"|"item")}><option value="all">كل المنتجات</option><option value="category">تصنيف</option><option value="item">صنف محدد</option></select></label>
          {promotionTarget==="category"?<label className="erp-field"><span>التصنيف</span><select value={promotionTargetId} onChange={e=>setPromotionTargetId(e.target.value)}><option value="">اختر</option>{snapshot.categories.map(x=><option key={x}>{x}</option>)}</select></label>:null}
          {promotionTarget==="item"?<label className="erp-field"><span>الصنف</span><select value={promotionTargetId} onChange={e=>setPromotionTargetId(e.target.value)}>{snapshot.items.map(x=><option key={x.id} value={x.id}>{x.n}</option>)}</select></label>:null}
          <label className="erp-field"><span>من</span><input type="date" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>
          <label className="erp-field"><span>إلى</span><input type="date" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label>
        </div><div className="erp-form-actions"><button className="erp-action primary" disabled={busy} onClick={savePromotion}>حفظ العرض</button></div>
      </section>}
      <section className="erp-panel"><header className="erp-panel-heading"><h2>{viewMode === "cashier" ? "العروض المتاحة للكاشير" : "العروض المسجلة"}</h2></header><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>العرض</th><th>الخصم</th><th>النطاق</th><th>المدة</th><th>الحالة</th><th></th></tr></thead><tbody>{(viewMode === "cashier" ? activePromotions : domainPromotions).map(p=><tr key={p.id}><td>{p.name}</td><td>{p.kind==="p"?p.value+"%":formatCurrencyAmount(p.value)}</td><td>{p.target==="all"?"كل المنتجات":p.target==="category"?p.targetId:snapshot.items.find(x=>x.id===p.targetId)?.n}</td><td>{p.startsAt} — {p.endsAt}</td><td>{p.active?"مفعّل":"متوقف"}</td><td>{viewMode === "management" ? <button className="erp-action danger" onClick={()=>void deletePromotion(p.id)}>حذف</button> : "يطبق تلقائيًا عند اختيار الصنف"}</td></tr>)}</tbody></table></div></section>
    </>}
    {tab==="capital" && <>
      <div className="erp-summary-grid"><article className="erp-summary"><small>رأس المال المضاف</small><b>{formatCurrencyAmount(domainCapitalMovements.filter(x=>x.kind==="إضافة").reduce((n,x)=>n+x.amount,0))}</b></article><article className="erp-summary"><small>المسحوبات</small><b>{formatCurrencyAmount(domainCapitalMovements.filter(x=>x.kind==="سحب").reduce((n,x)=>n+x.amount,0))}</b></article><article className="erp-summary"><small>صافي الربح التقديري</small><b>{formatCurrencyAmount(netProfit)}</b></article></div>
      <section className="erp-panel"><header className="erp-panel-heading"><h2>حد الخصم المسموح للكاشير</h2><small>أي خصم أعلى من النسبة يتطلب اعتماد مدير من شاشة الكاشير.</small></header><div className="erp-form-grid"><label className="erp-field"><span>الحد الأقصى للخصم (%)</span><input type="number" min="0" max="100" step=".5" value={discountLimit} onChange={e=>setDiscountLimit(e.target.value)}/></label></div><div className="erp-form-actions"><button className="erp-action primary" onClick={()=>void saveDiscountLimit()}>حفظ حد الخصم</button></div></section><section className="erp-panel"><header className="erp-panel-heading"><h2>حركة رأس المال</h2></header><div className="erp-form-grid">
        <label className="erp-field"><span>نوع الحركة</span><select value={capitalKind} onChange={e=>setCapitalKind(e.target.value as "إضافة"|"سحب")}><option>إضافة</option><option>سحب</option></select></label>
        <label className="erp-field"><span>المبلغ</span><input type="number" min=".01" step=".01" value={capitalAmount} onChange={e=>setCapitalAmount(e.target.value)}/></label>
        <label className="erp-field"><span>الحساب</span><select value={capitalAccount} onChange={e=>setCapitalAccount(e.target.value)}><option value="0">الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option></select></label>
        <label className="erp-field"><span>البيان</span><input value={capitalNote} onChange={e=>setCapitalNote(e.target.value)}/></label>
      </div><div className="erp-form-actions"><button className="erp-action primary" disabled={busy} onClick={moveCapital}>تسجيل الحركة</button></div></section>
      <section className="erp-panel"><header className="erp-panel-heading"><h2>ربحية {domainLabel}</h2><small>محسوبة من فواتير الملابس المرتبطة بالنشاط والفرع الحالي فقط؛ المصروفات تخصم فقط إذا كانت موسومة على نشاط الملابس.</small></header><div className="erp-table-wrap"><table className="erp-table"><tbody><tr><th>صافي المبيعات</th><td>{formatCurrencyAmount(revenue)}</td></tr><tr><th>تكلفة البضاعة المباعة بعد المرتجعات</th><td>{formatCurrencyAmount(cost)}</td></tr><tr><th>مجمل الربح</th><td>{formatCurrencyAmount(grossProfit)}</td></tr><tr><th>المصروفات المسجلة</th><td>{formatCurrencyAmount(expenses)}</td></tr><tr><th>صافي الربح التقديري</th><td><b>{formatCurrencyAmount(netProfit)}</b></td></tr></tbody></table></div></section>
      <section className="erp-panel"><header className="erp-panel-heading"><h2>سجل رأس المال</h2></header><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>الحساب</th><th>البيان</th></tr></thead><tbody>{domainCapitalMovements.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.kind}</td><td>{formatCurrencyAmount(x.amount)}</td><td>{["الخزينة","البنك","المحفظة"][x.account]}</td><td>{x.note}</td></tr>)}</tbody></table></div></section>
    </>}
  </div>;
}
