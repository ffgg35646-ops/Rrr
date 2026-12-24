"use client";
import { useEffect, useState } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import type { AuthSession } from "@/lib/local-db";
import { formatMoney, type ShopSnapshot } from "@/lib/shop-data";

type Table = { id: string; name: string; active: boolean };
type Zone = { id: string; name: string; fee: number; minimum: number; active: boolean };
type Promotion = { id: string; title: string; code: string; kind: "percent" | "fixed"; value: number; active: boolean };
type MenuConfig = {
 slug: string; title: string; phone: string; address: string; branchId: string; enabled: boolean;
 logoUrl: string; coverUrl: string; primaryColor: string; language: string; acceptingOrders: boolean;
 openingHours: string; serviceModes: { dineIn: boolean; pickup: boolean; delivery: boolean };
 tables: Table[]; deliveryZones: Zone[]; promotions: Promotion[];
};
type Order = { id: string; customerName: string; phone: string; total: number; status: string; createdAt: string; branchId?: string; invoiceId?: string; invoiceCode?: string; paymentStatus?: string; serviceType?: string; tableName?: string; zoneName?: string; rejectionReason?: string; lines: Array<{name:string;quantity:number;price:number}> };

const empty: MenuConfig = { slug:"", title:"", phone:"", address:"", branchId:"", enabled:true, logoUrl:"", coverUrl:"", primaryColor:"#6d28d9", language:"ar", acceptingOrders:true, openingHours:"", serviceModes:{dineIn:true,pickup:true,delivery:true}, tables:[], deliveryZones:[], promotions:[] };
const uid = () => "menu-" + Math.random().toString(36).slice(2,10);

export default function DigitalCommerceScreen({ snapshot, authSession }: { snapshot: ShopSnapshot; authSession?: AuthSession }) {
 const currencyCode=String(snapshot.systemSettings.preferences?.baseCurrency||"EGP");
 const money=(value:number)=>formatMoney(value,currencyCode);
 const defaultBranchId=snapshot.branches.find(b=>b.primary&&!b.off)?.id||snapshot.branches.find(b=>!b.off)?.id||"";
 const [config,setConfig]=useState<MenuConfig>({...empty,title:snapshot.name||"المنيو",branchId:defaultBranchId});
 const [orders,setOrders]=useState<Order[]>([]);
 const [paymentAccounts,setPaymentAccounts]=useState<Record<string,string>>({});
 const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false); const [offlineOnly,setOfflineOnly]=useState(false);
 const origin=typeof window!=="undefined"?window.location.origin:"";
 const headers={Authorization:"Bearer "+(authSession?.token||""),"Content-Type":"application/json"};
 const patch=(value:Partial<MenuConfig>)=>setConfig(current=>({...current,...value}));
 async function load(){const response=await fetch("/api/menu/manage",{headers,cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error);if(data.menu)setConfig({...empty,...data.menu,serviceModes:{...empty.serviceModes,...data.menu.serviceModes}});setOrders(data.orders||[]);}
 useEffect(()=>{const offline=Boolean((window as Window&{rrrDesktop?:{offlineOnly?:boolean}}).rrrDesktop?.offlineOnly);setOfflineOnly(offline);if(offline){setMessage("المنيو العام واستقبال طلبات العملاء يحتاجان إلى موقع متصل بالإنترنت.");return;}void load().catch(e=>setMessage(getUserFacingError(e,"تعذر تحميل إدارة المنيو.")));},[]);
 async function save(){setBusy(true);try{const response=await fetch("/api/menu/manage",{method:"POST",headers,body:JSON.stringify({action:"save-menu",...config})});const data=await response.json();if(!response.ok)throw new Error(data.error);setMessage("تم حفظ تصميم وإعدادات المنيو الإلكتروني.");await load();}catch(e){setMessage(getUserFacingError(e,"تعذر الحفظ."));}finally{setBusy(false);}}
 async function status(order:Order,value:string){setBusy(true);try{const response=await fetch("/api/menu/manage",{method:"POST",headers,body:JSON.stringify({action:"order-status",id:order.id,status:value,paymentAccount:Number(paymentAccounts[order.id]??-1)})});const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر تحديث الطلب.");setMessage(data.invoiceCode?"تم ربط الطلب بفاتورة "+data.invoiceCode:"تم تحديث حالة الطلب.");await load();}catch(e){setMessage(getUserFacingError(e,"تعذر تحديث الطلب."));}finally{setBusy(false);}}
 const addTable=()=>patch({tables:[...config.tables,{id:uid(),name:"تربيزة "+(config.tables.length+1),active:true}]});
 const addZone=()=>patch({deliveryZones:[...config.deliveryZones,{id:uid(),name:"منطقة جديدة",fee:0,minimum:0,active:true}]});
 const addPromo=()=>patch({promotions:[...config.promotions,{id:uid(),title:"عرض جديد",code:"",kind:"percent",value:10,active:true}]});
 const activeBranches=snapshot.branches.filter(b=>!b.off);
 const currentUser=snapshot.users.find(u=>u.user===authSession?.user.username);
 const privileged=["owner","admin","مدير النظام","مدير"].includes(String(authSession?.user.role||"").toLowerCase())||currentUser?.role==="admin";
 const invoices=snapshot.docs.filter(d=>d.name==="المبيعات"&&(privileged||!currentUser?.branchId||currentUser.branchId==="*"||d.branchId===currentUser.branchId)).slice(0,50);
 return <div className="erp-stack" dir="rtl">
  <section className="erp-panel"><h2>تصميم وإعدادات المنيو الإلكتروني</h2><p className="erp-muted">تحكم في شكل المنيو العام وطرق استقبال الطلبات. الأصناف والأسعار تُقرأ مباشرة من أصناف النظام.</p>
   <div className="erp-form-grid">
    <label className="erp-field"><span>اسم المنيو</span><input value={config.title} onChange={e=>patch({title:e.target.value})}/></label>
    <label className="erp-field"><span>رابط المنيو (بالإنجليزية)</span><input value={config.slug} onChange={e=>patch({slug:e.target.value})} placeholder="my-store"/></label>
    <label className="erp-field"><span>هاتف التواصل</span><input value={config.phone} onChange={e=>patch({phone:e.target.value})}/></label>
    <label className="erp-field"><span>عنوان النشاط</span><input value={config.address} onChange={e=>patch({address:e.target.value})}/></label>
    <label className="erp-field"><span>فرع تنفيذ الطلبات</span><select value={config.branchId} onChange={e=>patch({branchId:e.target.value})}>{activeBranches.map(b=><option key={b.id} value={b.id}>{b.n}</option>)}</select></label>
    <label className="erp-field"><span>رابط اللوجو</span><input value={config.logoUrl} onChange={e=>patch({logoUrl:e.target.value})} placeholder="https://..."/></label>
    <label className="erp-field"><span>رابط صورة الغلاف</span><input value={config.coverUrl} onChange={e=>patch({coverUrl:e.target.value})} placeholder="https://..."/></label>
    <label className="erp-field"><span>اللون الأساسي</span><input type="color" value={config.primaryColor} onChange={e=>patch({primaryColor:e.target.value})}/></label>
    <label className="erp-field"><span>اللغة</span><select value={config.language} onChange={e=>patch({language:e.target.value})}><option value="ar">العربية</option><option value="en">English</option></select></label>
    <label className="erp-field"><span>مواعيد استقبال الطلبات</span><input value={config.openingHours} onChange={e=>patch({openingHours:e.target.value})} placeholder="يوميًا 10 صباحًا - 12 مساءً"/></label>
   </div>
   <div className="erp-form-grid">
    <label><input type="checkbox" checked={config.enabled} onChange={e=>patch({enabled:e.target.checked})}/> نشر المنيو</label>
    <label><input type="checkbox" checked={config.acceptingOrders} onChange={e=>patch({acceptingOrders:e.target.checked})}/> استقبال الطلبات الآن</label>
    <label><input type="checkbox" checked={config.serviceModes.dineIn} onChange={e=>patch({serviceModes:{...config.serviceModes,dineIn:e.target.checked}})}/> طلبات الصالة</label>
    <label><input type="checkbox" checked={config.serviceModes.pickup} onChange={e=>patch({serviceModes:{...config.serviceModes,pickup:e.target.checked}})}/> استلام من المحل</label>
    <label><input type="checkbox" checked={config.serviceModes.delivery} onChange={e=>patch({serviceModes:{...config.serviceModes,delivery:e.target.checked}})}/> دليفري</label>
   </div>
   <button className="erp-action primary" type="button" disabled={offlineOnly||busy||!config.branchId} onClick={()=>void save()}>حفظ إعدادات المنيو</button>
   {!offlineOnly&&config.slug&&<p>رابط المنيو: <a href={"/menu/"+config.slug} target="_blank" rel="noreferrer">{origin}/menu/{config.slug}</a> · <a href={"https://api.qrserver.com/v1/create-qr-code/?size=240x240&data="+encodeURIComponent(origin+"/menu/"+config.slug)} target="_blank" rel="noreferrer">QR عام</a></p>}
  </section>
  <section className="erp-panel"><h2>التربيزات وأكواد QR</h2><p className="erp-muted">أنشئ تربيزة مستقلة؛ رابط QR يحمل رقمها تلقائيًا عند فتح المنيو.</p>
   {config.tables.map((table,index)=><div className="erp-form-grid" key={table.id}><label className="erp-field"><span>اسم / رقم التربيزة</span><input value={table.name} onChange={e=>patch({tables:config.tables.map((t,i)=>i===index?{...t,name:e.target.value}:t)})}/></label><label><input type="checkbox" checked={table.active} onChange={e=>patch({tables:config.tables.map((t,i)=>i===index?{...t,active:e.target.checked}:t)})}/> مفعلة</label><button className="erp-action secondary" type="button" onClick={()=>window.open("https://api.qrserver.com/v1/create-qr-code/?size=300x300&data="+encodeURIComponent(origin+"/menu/"+config.slug+"?table="+table.id)," _blank")}>طباعة QR</button><button className="erp-action danger" type="button" onClick={()=>patch({tables:config.tables.filter(t=>t.id!==table.id)})}>حذف</button></div>)}
   <button className="erp-action secondary" type="button" onClick={addTable}>إضافة تربيزة</button>
  </section>
  <section className="erp-panel"><h2>مناطق التوصيل</h2>{config.deliveryZones.map((zone,index)=><div className="erp-form-grid" key={zone.id}><label className="erp-field"><span>المنطقة</span><input value={zone.name} onChange={e=>patch({deliveryZones:config.deliveryZones.map((z,i)=>i===index?{...z,name:e.target.value}:z)})}/></label><label className="erp-field"><span>رسوم التوصيل</span><input type="number" min="0" value={zone.fee} onChange={e=>patch({deliveryZones:config.deliveryZones.map((z,i)=>i===index?{...z,fee:Number(e.target.value)}:z)})}/></label><label className="erp-field"><span>الحد الأدنى للطلب</span><input type="number" min="0" value={zone.minimum} onChange={e=>patch({deliveryZones:config.deliveryZones.map((z,i)=>i===index?{...z,minimum:Number(e.target.value)}:z)})}/></label><label><input type="checkbox" checked={zone.active} onChange={e=>patch({deliveryZones:config.deliveryZones.map((z,i)=>i===index?{...z,active:e.target.checked}:z)})}/> مفعلة</label><button className="erp-action danger" type="button" onClick={()=>patch({deliveryZones:config.deliveryZones.filter(z=>z.id!==zone.id)})}>حذف</button></div>)}<button className="erp-action secondary" type="button" onClick={addZone}>إضافة منطقة</button></section>
  <section className="erp-panel"><h2>العروض والكوبونات</h2>{config.promotions.map((promo,index)=><div className="erp-form-grid" key={promo.id}><label className="erp-field"><span>اسم العرض</span><input value={promo.title} onChange={e=>patch({promotions:config.promotions.map((p,i)=>i===index?{...p,title:e.target.value}:p)})}/></label><label className="erp-field"><span>كود الخصم</span><input value={promo.code} onChange={e=>patch({promotions:config.promotions.map((p,i)=>i===index?{...p,code:e.target.value.toUpperCase()}:p)})}/></label><label className="erp-field"><span>نوع الخصم</span><select value={promo.kind} onChange={e=>patch({promotions:config.promotions.map((p,i)=>i===index?{...p,kind:e.target.value as Promotion["kind"]}:p)})}><option value="percent">نسبة مئوية</option><option value="fixed">مبلغ ثابت</option></select></label><label className="erp-field"><span>قيمة الخصم</span><input type="number" min="0" value={promo.value} onChange={e=>patch({promotions:config.promotions.map((p,i)=>i===index?{...p,value:Number(e.target.value)}:p)})}/></label><label><input type="checkbox" checked={promo.active} onChange={e=>patch({promotions:config.promotions.map((p,i)=>i===index?{...p,active:e.target.checked}:p)})}/> فعال</label><button className="erp-action danger" type="button" onClick={()=>patch({promotions:config.promotions.filter(p=>p.id!==promo.id)})}>حذف</button></div>)}<button className="erp-action secondary" type="button" onClick={addPromo}>إضافة عرض / كوبون</button><p className="erp-muted">بعد تعديل الأقسام والأصناف أو بيانات التوصيل والعروض اضغط «حفظ إعدادات المنيو» لحفظ كل التغييرات.</p></section>
  <section className="erp-panel"><h2>طلبات المنيو الواردة</h2><p className="erp-muted">قبول الطلب ببدء التجهيز ينشئ فاتورة بيع ويخصم المخزون. عند التسليم اختر حساب التحصيل.</p>
   <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الطلب</th><th>العميل</th><th>الهاتف</th><th>النوع / الطاولة</th><th>الإجمالي</th><th>الفاتورة</th><th>التحصيل</th><th>الحالة</th></tr></thead><tbody>{orders.map(order=><tr key={order.id}><td>{order.id.slice(0,8)}</td><td>{order.customerName}</td><td>{order.phone}</td><td>{order.serviceType==="dineIn"?"صالة · "+(order.tableName||""):order.serviceType==="delivery"?"دليفري · "+(order.zoneName||""):"استلام"}</td><td>{money(order.total)}</td><td>{order.invoiceCode||"—"}</td><td><select value={paymentAccounts[order.id]??"-1"} disabled={offlineOnly||busy||order.status!=="جاهز"} onChange={e=>setPaymentAccounts(v=>({...v,[order.id]:e.target.value}))}><option value="-1">آجل</option><option value="0">نقدًا</option><option value="1">البنك</option><option value="2">المحفظة</option></select></td><td><select value={order.status} disabled={offlineOnly||busy||["تم التسليم","ملغي"].includes(order.status)} onChange={e=>void status(order,e.target.value)}>{(order.status==="جديد"?["جديد","قيد التجهيز","ملغي"]:order.status==="قيد التجهيز"?["قيد التجهيز","جاهز"]:order.status==="جاهز"?["جاهز","تم التسليم"]:[order.status]).map(s=><option key={s}>{s}</option>)}</select></td></tr>)}{!orders.length&&<tr><td colSpan={8}>لا توجد طلبات واردة.</td></tr>}</tbody></table></div><button className="erp-action secondary" type="button" disabled={offlineOnly||busy} onClick={()=>void load()}>تحديث الطلبات</button>
  </section>
  <section className="erp-panel"><h2>فواتير المنيو والفواتير الرقمية</h2><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>العميل</th><th>الرابط</th></tr></thead><tbody>{invoices.map(doc=><tr key={doc.id}><td>{doc.code}</td><td>{doc.date}</td><td>{money(doc.total)}</td><td>{snapshot.parties.find(p=>p.id===doc.partyId)?.n||"عميل نقدي"}</td><td><button className="erp-action secondary" type="button" disabled={offlineOnly||busy} onClick={async()=>{const r=await fetch("/api/menu/manage",{method:"POST",headers,body:JSON.stringify({action:"share-invoice",invoiceId:doc.id})});const d=await r.json();if(r.ok){const url=origin+"/invoice/"+d.token;await navigator.clipboard?.writeText(url);setMessage("تم إنشاء رابط الفاتورة: "+url);}else setMessage(d.error||"تعذر إنشاء الرابط.");}}>إنشاء ومشاركة</button></td></tr>)}{!invoices.length&&<tr><td colSpan={5}>لا توجد فواتير بيع.</td></tr>}</tbody></table></div></section>
  {message&&<p role="status">{message}</p>}
 </div>;
}
