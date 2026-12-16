"use client";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import type { ShopSnapshot } from "@/lib/shop-data";
import DevicePairingScreen from "@/components/device-pairing-screen";
import DataImportScreen from "@/components/data-import-screen";
import DesktopPrinterSettings from "@/components/desktop-printer-settings";
import type { AuthSession } from "@/lib/local-db";

type Props = { snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; authSession?: AuthSession; onAuthSessionUpdate?: (session: AuthSession) => void };
type PaymentMethod = { id: string; name: string; accountType: string; treasuryId: string };
type ExpenseCategory = { id: string; name: string; account: string; taxId: string };
type TaxRate = { id: string; name: string; rate: number; included: boolean };
type ApiClient = { id: string; name: string; role: string; branchId: string; keyPrefix?: string; active: boolean };
type CustomField = { id: string; group: string; name: string; entity: string; type: string; required: boolean };
type Preferences = Record<string, unknown>;
const NAV = [
 {id:"general",label:"عام"},{id:"sales",label:"المبيعات"},{id:"pos",label:"نقاط البيع"},{id:"purchases",label:"المشتريات"},{id:"product_lists",label:"قوائم المنتجات"},{id:"partner_lists",label:"قوائم العملاء والموردين"},
 {id:"inventory",label:"المخزون"},{id:"clients",label:"العملاء"},{id:"accounting",label:"المحاسبة"},{id:"finance",label:"المالية"},
 {id:"hr",label:"الموارد البشرية"},{id:"taxes",label:"الضرائب"},{id:"payment_methods",label:"طرق الدفع"},
 {id:"custom_fields",label:"الحقول الإضافية"},{id:"hr_templates",label:"قوالب الموارد البشرية"},{id:"importing",label:"الاستيراد"},{id:"coding",label:"التكويد"},
 {id:"api",label:"API Integration"},{id:"printer",label:"الطباعة"},{id:"sync",label:"المزامنة"}
];
const makeId=()=>typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():"setting-"+Date.now()+"-"+Math.random().toString(16).slice(2);
const input:CSSProperties={width:"100%",padding:"10px 11px",border:"1px solid #d7deea",borderRadius:8,background:"#fff",color:"#253047",font:"inherit"};
const button:CSSProperties={padding:"9px 16px",border:0,borderRadius:8,background:"#3b3396",color:"#fff",cursor:"pointer",font:"inherit"};
const card:CSSProperties={background:"#fff",border:"1px solid #e1e6ef",borderRadius:12,padding:20,display:"grid",gap:16};
function Field({label,children}:{label:string;children:ReactNode}){return <label style={{display:"grid",gap:6,minWidth:0}}><span style={{fontWeight:600}}>{label}</span>{children}</label>}
function Toggle({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){return <label style={{display:"flex",alignItems:"center",gap:9,padding:"5px 0",cursor:"pointer"}}><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{label}</span></label>}
function asRecord(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{}}
function asArray<T>(value:unknown,fallback:T[]):T[]{return Array.isArray(value)?value as T[]:fallback}
export default function SystemSettingsScreen({snapshot,onCommit,authSession,onAuthSessionUpdate}:Props){
 const saved=useMemo(()=>asRecord(snapshot.systemSettings.preferences),[snapshot.systemSettings.preferences]);
 const [tab,setTab]=useState("general");
 const [prefs,setPrefs]=useState<Preferences>(saved);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [newName,setNewName]=useState("");
 const [newProductList,setNewProductList]=useState("");
 const [newPartnerList,setNewPartnerList]=useState("");
 const [productLists,setProductLists]=useState<string[]>(snapshot.systemSettings.productLists||[]);
 const [partnerLists,setPartnerLists]=useState<string[]>(snapshot.systemSettings.partnerLists||[]);
 const [generalTemplates,setGeneralTemplates]=useState(snapshot.systemSettings.generalTemplates||[]);
 const [newTemplateName,setNewTemplateName]=useState(""); const [newTemplateBase,setNewTemplateBase]=useState("مسير الرواتب"); const [newTemplateLanguage,setNewTemplateLanguage]=useState("العربية"); const [newTemplatePaper,setNewTemplatePaper]=useState("A4"); const [newTemplateOrientation,setNewTemplateOrientation]=useState("طولي");
 const [newGroup,setNewGroup]=useState("");
 const [newCustomEntity,setNewCustomEntity]=useState("العملاء");
 const [newCustomType,setNewCustomType]=useState("نص");
 const [newCustomRequired,setNewCustomRequired]=useState(false);
 const [newApiRole,setNewApiRole]=useState("المدير");
 const [newApiBranch,setNewApiBranch]=useState(snapshot.branches.find(b=>b.primary&&!b.off)?.id||"");
 const [newMethodAccount,setNewMethodAccount]=useState("الخزائن النقدية");
 const [newMethodTreasury,setNewMethodTreasury]=useState("");
 const [newExpenseAccount,setNewExpenseAccount]=useState("");
 const [apiClients,setApiClients]=useState<ApiClient[]>([]);
 const [apiKeyOnce,setApiKeyOnce]=useState("");
 const [offlineOnly,setOfflineOnly]=useState(false);
 const [financeSubTab,setFinanceSubTab]=useState("expenses");
 const [baseCurrency,setBaseCurrency]=useState(String(asRecord(saved).baseCurrency||"EGP"));
 const [currencies,setCurrencies]=useState<Array<{code:string;name:string;rate:number}>>(()=>asArray(asRecord(saved).currencies,[{code:"EGP",name:"جنيه مصري",rate:1}]));
 const [newCurrencyCode,setNewCurrencyCode]=useState(""); const [newCurrencyName,setNewCurrencyName]=useState(""); const [newCurrencyRate,setNewCurrencyRate]=useState("1");
 const get=<T,>(key:string,fallback:T):T=>(prefs[key]===undefined?fallback:prefs[key]) as T;
 const patch=(key:string,value:unknown)=>setPrefs(old=>({...old,[key]:value}));
 const defaults={
  general:{companyName:snapshot.name||"REE لإدارة المحل",country:"جمهورية مصر العربية",city:"",governorate:"",language:"العربية"},
  sales:{allowEditInvoiceNo:false,allowEditPrice:true,invoiceDiscount:true},
  pos:{defaultPaymentMethod:"نقدي",templateId:""},
  purchases:{allowEditPrice:true,itemDiscount:true,invoiceDiscount:true,requireApproval:false},
  inventory:{defaultTaxId:"",allowNegativeStock:false},
  clients:{allowEditAccount:false,enableResponsibleEmployee:false},
  accounting:{enableCostCenters:false},
  hr:{requireAttendance:false,workdayHours:8},
  coding:{prefix:"INV",length:6,sequence:1},
  printer:{templateId:"",paperSize:"80mm حراري",orientation:"طولي"}
 };
 const general={...defaults.general,...asRecord(get("general",defaults.general))};
 const sales={...defaults.sales,...asRecord(get("sales",defaults.sales))};
 const pos={...defaults.pos,...asRecord(get("pos",defaults.pos))};
 const purchases={...defaults.purchases,...asRecord(get("purchases",defaults.purchases))};
 const inventory={...defaults.inventory,...asRecord(get("inventory",defaults.inventory))};
 const clients={...defaults.clients,...asRecord(get("clients",defaults.clients))};
 const accounting={...defaults.accounting,...asRecord(get("accounting",defaults.accounting))};
 const hr={...defaults.hr,...asRecord(get("hr",defaults.hr))};
 const coding={...defaults.coding,...asRecord(get("coding",defaults.coding))};
 const printer={...defaults.printer,...asRecord(get("printer",defaults.printer))};
 const methods=asArray<PaymentMethod>(get("paymentMethods",[]),[]);
 const expenses=asArray<ExpenseCategory>(get("expenseCategories",[]),[]);
 const taxes=asArray<TaxRate>(get("taxRates",[]),[]);

 const customFields=asArray<CustomField>(get("customFields",[]),[]);
 const branches=snapshot.branches.filter(b=>!b.off);
 const templates=snapshot.systemSettings.invoiceTemplates;
 const treasuries=snapshot.treasuries.filter(t=>t.active);
 useEffect(()=>{
  const localOnly=Boolean((window as Window & {rrrDesktop?:{offlineOnly?:boolean}}).rrrDesktop?.offlineOnly);
  setOfflineOnly(localOnly);
  if(localOnly)return;
  const token=authSession?.token;
  if(!token)return;
  let cancelled=false;
  void fetch("/api/integrations/clients",{headers:{authorization:"Bearer "+token},cache:"no-store"})
   .then(async response=>{const result=await response.json() as {clients?:ApiClient[];error?:string};if(!response.ok)throw new Error(result.error||"تعذر تحميل مفاتيح API.");if(!cancelled)setApiClients(result.clients||[]);})
   .catch(error=>{if(!cancelled)setNotice(error instanceof Error?error.message:"تعذر تحميل مفاتيح API.");});
  return ()=>{cancelled=true;};
 },[authSession?.token]);
 const createApiClient=async()=>{
  if(offlineOnly){setNotice("تكاملات API الخارجية غير متاحة في النسخة المحلية المستقلة.");return;}
  if(!newName.trim()||!authSession?.token)return;
  setBusy(true);setNotice("");setApiKeyOnce("");
  try{
   const response=await fetch("/api/integrations/clients",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+authSession.token},body:JSON.stringify({action:"create",name:newName.trim(),role:newApiRole,branchId:newApiBranch})});
   const result=await response.json() as {error?:string;client?:ApiClient;apiKey?:string};
   if(!response.ok||!result.client||!result.apiKey)throw new Error(result.error||"تعذر إنشاء مفتاح API.");
   setApiClients(old=>[result.client!,...old]);setApiKeyOnce(result.apiKey);setNewName("");
   setNotice("تم إنشاء المفتاح. انسخه الآن؛ لن يظهر كاملًا مرة أخرى.");
  }catch(error){setNotice(getUserFacingError(error,"تعذر إنشاء مفتاح API."));}
  finally{setBusy(false);}
 };
 const revokeApiClient=async(id:string)=>{
  if(offlineOnly){setNotice("تكاملات API الخارجية غير متاحة في النسخة المحلية المستقلة.");return;}
  if(!authSession?.token)return;
  setBusy(true);setNotice("");
  try{
   const response=await fetch("/api/integrations/clients",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+authSession.token},body:JSON.stringify({action:"revoke",id})});
   const result=await response.json() as {error?:string;success?:boolean};
   if(!response.ok||!result.success)throw new Error(result.error||"تعذر إيقاف المفتاح.");
   setApiClients(old=>old.map(client=>client.id===id?{...client,active:false}:client));setNotice("تم إيقاف مفتاح API وإلغاء صلاحيته.");
  }catch(error){setNotice(getUserFacingError(error,"تعذر إيقاف مفتاح API."));}
  finally{setBusy(false);}
 };
 const assignBranchList=async(branch:ShopSnapshot["branches"][number],field:"productList"|"partnerList",value:string)=>{setBusy(true);setNotice("");try{await onCommit("branch.save",{branch:{...branch,[field]:value}});setNotice("تم تحديث قائمة الفرع وحفظها ضمن بيانات الفرع.");}catch(error){setNotice(getUserFacingError(error,"تعذر تحديث قائمة الفرع."));}finally{setBusy(false);}};
 const save=async(next:Preferences=prefs)=>{
  const finalPreferences={...next,baseCurrency,currencies};
  setBusy(true);try{await onCommit("system.settings.save",{settings:{...snapshot.systemSettings,productLists,partnerLists,generalTemplates,preferences:finalPreferences}});setPrefs(finalPreferences);setNotice("تم حفظ الإعدادات محليًا وإضافتها إلى قائمة المزامنة.");}
  catch(error){setNotice(getUserFacingError(error, "تعذر حفظ الإعدادات."));}
  finally{setBusy(false);}
 };
 const updateObject=(key:string,part:Record<string,unknown>,field:string,value:unknown)=>patch(key,{...part,[field]:value});
 const addTextItem=(key:string,items:{id:string;name:string}[],name:string,extra:Record<string,unknown>={})=>{if(!name.trim())return;patch(key,[...items,{id:makeId(),name:name.trim(),...extra}]);setNewName("");};
 const row=(name:string,detail:ReactNode,remove?:()=>void)=><div key={name} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"11px 0",borderBottom:"1px solid #edf0f5"}}><div><b>{name}</b><div style={{color:"#7b8496",marginTop:4}}>{detail}</div></div>{remove&&<button type="button" style={{...button,background:"#b42318"}} onClick={remove}>حذف</button>}</div>;
 return <div dir="rtl" style={{display:"grid",gap:16,color:"#344054",fontSize:13}}>
  <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{NAV.filter(n=>!(offlineOnly&&n.id==="api")).map(n=><button type="button" key={n.id} onClick={()=>setTab(n.id)} style={{...button,background:tab===n.id?"#3b3396":"#eef0f6",color:tab===n.id?"#fff":"#475467",padding:"8px 11px"}}>{n.label}</button>)}</div>
  {notice&&<div role="status" style={{background:"#effaf3",border:"1px solid #b7e4c7",padding:11,borderRadius:8,color:"#18794e"}}>{notice}</div>}
  {tab==="general"&&<section style={card}><h2>الإعدادات العامة</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
   <Field label="اسم الشركة / المؤسسة *"><input style={input} value={String(general.companyName)} onChange={e=>updateObject("general",general,"companyName",e.target.value)}/></Field>
   <Field label="الدولة"><select style={input} value={String(general.country)} onChange={e=>updateObject("general",general,"country",e.target.value)}><option>جمهورية مصر العربية</option><option>المملكة العربية السعودية</option></select></Field>
   <Field label="المدينة"><input style={input} value={String(general.city)} onChange={e=>updateObject("general",general,"city",e.target.value)}/></Field>
   <Field label="المنطقة / المحافظة"><input style={input} value={String(general.governorate)} onChange={e=>updateObject("general",general,"governorate",e.target.value)}/></Field>
   <Field label="اللغة الافتراضية"><select style={input} value={String(general.language)} onChange={e=>updateObject("general",general,"language",e.target.value)}><option>العربية</option><option>English</option></select></Field>
  </div><p style={{color:"#9a6700",background:"#fff8e6",padding:12,borderRadius:8}}>عنوان الشركة التفصيلي يُدار من بيانات الفرع الرئيسي في صفحة الفروع.</p></section>}
  {tab==="sales"&&<section style={card}><h2>إعدادات المبيعات</h2>{([["allowEditInvoiceNo","السماح بتحرير رقم الفاتورة"],["allowEditPrice","السماح بتحرير سعر المنتج"],["invoiceDiscount","تفعيل الخصم على مستوى الفاتورة"]] as [keyof typeof defaults.sales,string][]).map(([k,l])=><Toggle key={k} label={l} checked={Boolean(sales[k])} onChange={v=>updateObject("sales",sales,k,v)}/>)}</section>}
  {tab==="pos"&&<section style={card}><h2>إعدادات نقاط البيع</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}><Field label="طريقة الدفع الافتراضية"><select style={input} value={String(pos.defaultPaymentMethod)} onChange={e=>updateObject("pos",pos,"defaultPaymentMethod",e.target.value)}>{(methods.length?methods.map(m=>m.name):["نقدي","فيزا","تحويل بنكي"]).map(m=><option key={m}>{m}</option>)}</select></Field><Field label="قالب الفاتورة"><select style={input} value={String(pos.templateId)} onChange={e=>updateObject("pos",pos,"templateId",e.target.value)}><option value="">قالب النظام الافتراضي</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field></div></section>}
  {tab==="purchases"&&<section style={card}><h2>إعدادات المشتريات</h2>{([["allowEditPrice","السماح بتعديل سعر الشراء"],["itemDiscount","تفعيل الخصم على مستوى البند"],["invoiceDiscount","تفعيل الخصم على مستوى الفاتورة"],["requireApproval","اشتراط اعتماد طلبات الشراء"]] as [keyof typeof defaults.purchases,string][]).map(([k,l])=><Toggle key={k} label={l} checked={Boolean(purchases[k])} onChange={v=>updateObject("purchases",purchases,k,v)}/>)}</section>}
  {tab==="hr_templates"&&<section style={card}><h2>قوالب مستندات الموارد البشرية</h2><p style={{margin:0,color:"#667085"}}>تُستخدم القوالب العامة عند عدم وجود قالب مخصص للمستند. أضف تعريف قالب لتحديد نوع المستند واللغة وحجم الورق والاتجاه.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:9}}><Field label="اسم القالب"><input style={input} value={newTemplateName} onChange={e=>setNewTemplateName(e.target.value)} placeholder="قالب مسير الرواتب"/></Field><Field label="نوع المستند"><select style={input} value={newTemplateBase} onChange={e=>setNewTemplateBase(e.target.value)}><option>مسير الرواتب</option><option>عقد موظف</option><option>طلب إجازة</option><option>طلب سلفة</option><option>نموذج عام</option></select></Field><Field label="اللغة"><select style={input} value={newTemplateLanguage} onChange={e=>setNewTemplateLanguage(e.target.value)}><option>العربية</option><option>English</option></select></Field><Field label="حجم الورق"><select style={input} value={newTemplatePaper} onChange={e=>setNewTemplatePaper(e.target.value)}><option>A4</option><option>A5</option><option>80mm حراري</option></select></Field><Field label="الاتجاه"><select style={input} value={newTemplateOrientation} onChange={e=>setNewTemplateOrientation(e.target.value)}><option>طولي</option><option>عرضي</option></select></Field></div><button type="button" style={button} onClick={()=>{if(!newTemplateName.trim()||generalTemplates.some(t=>t.name.toLowerCase()===newTemplateName.trim().toLowerCase()))return;setGeneralTemplates(old=>[...old,{id:makeId(),name:newTemplateName.trim(),base:newTemplateBase,language:newTemplateLanguage,paperSize:newTemplatePaper,orientation:newTemplateOrientation}]);setNewTemplateName("");}}>+ إضافة قالب</button>{generalTemplates.length?generalTemplates.map(template=>row(template.name,template.base+" · "+(template.language||"العربية")+" · "+(template.paperSize||"A4")+" · "+(template.orientation||"طولي"),()=>setGeneralTemplates(old=>old.filter(x=>x.id!==template.id)))):<p style={{color:"#7b8496"}}>لا توجد قوالب عامة؛ سيتم استخدام إعدادات النظام الافتراضية.</p>}</section>}
  {tab==="product_lists"&&<section style={card}><h2>قوائم المنتجات</h2><p style={{margin:0,color:"#667085"}}>أنشئ قوائم المنتجات التي يمكن ربطها بالفروع. لا يتم إنشاء أصناف جديدة عند إضافة قائمة.</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><input style={{...input,maxWidth:320}} placeholder="اسم قائمة المنتجات" value={newProductList} onChange={e=>setNewProductList(e.target.value)}/><button type="button" style={button} onClick={()=>{const name=newProductList.trim();if(!name||productLists.some(x=>x.toLowerCase()===name.toLowerCase()))return;setProductLists(old=>[...old,name]);setNewProductList("");}}>+ إضافة قائمة</button></div>{productLists.length?productLists.map(name=>row(name,"قائمة منتجات",()=>setProductLists(old=>old.filter(x=>x!==name)))):<p style={{color:"#7b8496"}}>لا توجد قوائم منتجات معرفة.</p>}<h3 style={{margin:"10px 0 0"}}>ربط القوائم بالفروع</h3>{branches.map(branch=><Field key={branch.id} label={branch.n}><select style={input} disabled={busy} value={String(branch.productList||"")} onChange={e=>void assignBranchList(branch,"productList",e.target.value)}><option value="">بدون قائمة محددة</option>{productLists.map(name=><option key={name} value={name}>{name}</option>)}</select></Field>)}</section>}
  {tab==="partner_lists"&&<section style={card}><h2>قوائم العملاء والموردين</h2><p style={{margin:0,color:"#667085"}}>أنشئ قوائم لتصنيف العملاء والموردين وربطها بالفروع.</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><input style={{...input,maxWidth:320}} placeholder="اسم القائمة" value={newPartnerList} onChange={e=>setNewPartnerList(e.target.value)}/><button type="button" style={button} onClick={()=>{const name=newPartnerList.trim();if(!name||partnerLists.some(x=>x.toLowerCase()===name.toLowerCase()))return;setPartnerLists(old=>[...old,name]);setNewPartnerList("");}}>+ إضافة قائمة</button></div>{partnerLists.length?partnerLists.map(name=>row(name,"قائمة عملاء وموردين",()=>setPartnerLists(old=>old.filter(x=>x!==name)))):<p style={{color:"#7b8496"}}>لا توجد قوائم عملاء وموردين معرفة.</p>}<h3 style={{margin:"10px 0 0"}}>ربط القوائم بالفروع</h3>{branches.map(branch=><Field key={branch.id} label={branch.n}><select style={input} disabled={busy} value={String(branch.partnerList||"")} onChange={e=>void assignBranchList(branch,"partnerList",e.target.value)}><option value="">بدون قائمة محددة</option>{partnerLists.map(name=><option key={name} value={name}>{name}</option>)}</select></Field>)}</section>}
  {tab==="inventory"&&<section style={card}><h2>إعدادات المخزون</h2><Field label="الضريبة الافتراضية لفواتير الشراء"><select style={input} value={String(inventory.defaultTaxId)} onChange={e=>updateObject("inventory",inventory,"defaultTaxId",e.target.value)}><option value="">بدون ضريبة</option>{taxes.map(t=><option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}</select></Field><Toggle label="السماح بالمخزون السالب" checked={Boolean(inventory.allowNegativeStock)} onChange={v=>updateObject("inventory",inventory,"allowNegativeStock",v)}/></section>}
  {tab==="clients"&&<section style={card}><h2>إعدادات العملاء</h2><Toggle label="السماح بتعديل حساب العميل" checked={Boolean(clients.allowEditAccount)} onChange={v=>updateObject("clients",clients,"allowEditAccount",v)}/><Toggle label="تفعيل الموظف المسؤول عن العميل" checked={Boolean(clients.enableResponsibleEmployee)} onChange={v=>updateObject("clients",clients,"enableResponsibleEmployee",v)}/></section>}
  {tab==="accounting"&&<section style={card}><h2>إعدادات المحاسبة</h2><Toggle label="تفعيل مراكز التكلفة" checked={Boolean(accounting.enableCostCenters)} onChange={v=>updateObject("accounting",accounting,"enableCostCenters",v)}/></section>}
  {tab==="finance"&&<><div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{[["general","عام"],["expenses","بنود المصروفات"],["currencies","العملات"]].map(([id,label])=><button type="button" key={id} style={{...button,background:financeSubTab===id?"#3b3396":"#eef0f6",color:financeSubTab===id?"#fff":"#475467"}} onClick={()=>setFinanceSubTab(id)}>{label}</button>)}</div>{financeSubTab==="general"&&<section style={card}><h2>الإعدادات المالية العامة</h2><Field label="العملة الأساسية للنظام"><select style={input} value={baseCurrency} onChange={e=>setBaseCurrency(e.target.value)}>{currencies.map(currency=><option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}</select></Field><p style={{margin:0,color:"#667085"}}>العملة الأساسية هي مرجع تعريف العملات. تغييرها لا يعيد تحويل أو تعديل الحركات المحاسبية المسجلة سابقًا.</p></section>}{financeSubTab==="expenses"&&<section style={card}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}><h2>بنود المصروفات</h2><div style={{display:"flex",gap:7}}><input style={{...input,maxWidth:220}} placeholder="اسم بند المصروف" value={newName} onChange={e=>setNewName(e.target.value)}/><button type="button" style={button} onClick={()=>addTextItem("expenseCategories",expenses,newName,{account:newExpenseAccount,taxId:""})}>إضافة</button></div></div><Field label="الحساب الافتراضي للبند الجديد"><select style={input} value={newExpenseAccount} onChange={e=>setNewExpenseAccount(e.target.value)}><option value="">بدون ربط حساب</option>{snapshot.financeAccounts.map(a=><option key={a.code} value={a.code}>{a.code} - {a.name}</option>)}</select></Field>{expenses.length?expenses.map(x=>row(x.name,snapshot.financeAccounts.find(a=>a.code===x.account)?.name||"بدون حساب",()=>patch("expenseCategories",expenses.filter(y=>y.id!==x.id)))):<p style={{color:"#7b8496"}}>لا توجد بنود مخصصة بعد. يمكنك إضافة بنود وربطها بدليل الحسابات.</p>}</section>}{financeSubTab==="currencies"&&<section style={card}><h2>تعريف العملات وأسعار الصرف</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:9}}><Field label="رمز العملة"><input style={input} maxLength={8} value={newCurrencyCode} onChange={e=>setNewCurrencyCode(e.target.value.toUpperCase())} placeholder="USD"/></Field><Field label="اسم العملة"><input style={input} value={newCurrencyName} onChange={e=>setNewCurrencyName(e.target.value)} placeholder="دولار أمريكي"/></Field><Field label="سعر الصرف مقابل العملة الأساسية"><input style={input} type="number" min="0.000001" step="0.000001" value={newCurrencyRate} onChange={e=>setNewCurrencyRate(e.target.value)}/></Field></div><button type="button" style={button} onClick={()=>{const code=newCurrencyCode.trim();const rate=Number(newCurrencyRate);if(!code||!newCurrencyName.trim()||!Number.isFinite(rate)||rate<=0||currencies.some(x=>x.code===code))return;setCurrencies(old=>[...old,{code,name:newCurrencyName.trim(),rate}]);setNewCurrencyCode("");setNewCurrencyName("");setNewCurrencyRate("1");}}>+ إضافة عملة</button>{currencies.map(currency=><div key={currency.code} style={{display:"grid",gridTemplateColumns:"100px minmax(120px,1fr) 160px auto",gap:8,alignItems:"center"}}><b>{currency.code}</b><input style={input} value={currency.name} onChange={e=>setCurrencies(old=>old.map(x=>x.code===currency.code?{...x,name:e.target.value}:x))}/><input style={input} type="number" min="0.000001" step="0.000001" value={currency.rate} onChange={e=>setCurrencies(old=>old.map(x=>x.code===currency.code?{...x,rate:Number(e.target.value)}:x))}/><button type="button" style={{...button,background:"#b42318"}} disabled={currency.code===baseCurrency} onClick={()=>setCurrencies(old=>old.filter(x=>x.code!==currency.code))}>حذف</button></div>)}<p style={{margin:0,color:"#667085"}}>أسعار الصرف تُحفظ كتعريفات مرجعية فقط؛ لم يتم ربط التحويل المحاسبي أو تغيير قيم الفواتير بهذه الأسعار.</p></section>}</>}
  {tab==="hr"&&<section style={card}><h2>إعدادات الموارد البشرية</h2><Toggle label="اشتراط تسجيل الحضور قبل إنشاء مسير الراتب" checked={Boolean(hr.requireAttendance)} onChange={v=>updateObject("hr",hr,"requireAttendance",v)}/><Field label="عدد ساعات يوم العمل"><input style={input} type="number" min="1" max="24" value={Number(hr.workdayHours)} onChange={e=>updateObject("hr",hr,"workdayHours",Number(e.target.value))}/></Field></section>}
  {tab==="taxes"&&<section style={card}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h2>تعريف الضرائب</h2><button style={button} type="button" onClick={()=>patch("taxRates",[...taxes,{id:makeId(),name:"ضريبة جديدة",rate:0,included:false}])}>+ إضافة ضريبة</button></div>{taxes.map(t=><div key={t.id} style={{display:"grid",gridTemplateColumns:"1fr 110px 120px auto",gap:9,alignItems:"center"}}><input style={input} value={t.name} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,name:e.target.value}:x))}/><input style={input} type="number" min="0" max="100" value={t.rate} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,rate:Number(e.target.value)}:x))}/><label><input type="checkbox" checked={t.included} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,included:e.target.checked}:x))}/> شامل</label><button style={{...button,background:"#b42318"}} type="button" onClick={()=>patch("taxRates",taxes.filter(x=>x.id!==t.id))}>حذف</button></div>)}{!taxes.length&&<p style={{color:"#7b8496"}}>لا توجد ضرائب معرفة. أضف نسبة الضريبة وبيان ما إذا كانت شاملة.</p>}</section>}
  {tab==="payment_methods"&&<section style={card}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h2>طرق الدفع وربط الحسابات</h2></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:9}}><Field label="اسم طريقة الدفع"><input style={input} value={newName} onChange={e=>setNewName(e.target.value)} placeholder="مثال: تحويل بنكي"/></Field><Field label="نوع الحساب"><select style={input} value={newMethodAccount} onChange={e=>setNewMethodAccount(e.target.value)}><option>الخزائن النقدية</option><option>الحسابات البنكية</option></select></Field><Field label="الحساب المرتبط"><select style={input} value={newMethodTreasury} onChange={e=>setNewMethodTreasury(e.target.value)}><option value="">غير محدد</option>{treasuries.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field></div><button style={button} type="button" onClick={()=>{if(!newName.trim())return;patch("paymentMethods",[...methods,{id:makeId(),name:newName.trim(),accountType:newMethodAccount,treasuryId:newMethodTreasury}]);setNewName("");}}>+ إضافة طريقة دفع</button>{methods.map(m=>row(m.name,treasuries.find(t=>t.id===m.treasuryId)?.name||"غير مرتبطة بحساب",()=>patch("paymentMethods",methods.filter(x=>x.id!==m.id))))}</section>}
  {tab==="custom_fields"&&<section style={card}><h2>مجموعات الحقول الإضافية</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:9}}><Field label="اسم المجموعة"><input style={input} value={newGroup} onChange={e=>setNewGroup(e.target.value)}/></Field><Field label="اسم الحقل"><input style={input} value={newName} onChange={e=>setNewName(e.target.value)}/></Field><Field label="يظهر في"><select style={input} value={newCustomEntity} onChange={e=>setNewCustomEntity(e.target.value)}><option>العملاء</option><option>الموردون</option></select></Field><Field label="نوع الحقل"><select style={input} value={newCustomType} onChange={e=>setNewCustomType(e.target.value)}><option>نص</option><option>رقم</option><option>تاريخ</option><option>بريد إلكتروني</option></select></Field></div><Toggle label="حقل إلزامي" checked={newCustomRequired} onChange={setNewCustomRequired}/><button style={button} type="button" onClick={()=>{if(!newGroup.trim()||!newName.trim())return;patch("customFields",[...customFields,{id:makeId(),group:newGroup.trim(),name:newName.trim(),entity:newCustomEntity,type:newCustomType,required:newCustomRequired}]);setNewName("");setNewCustomRequired(false);}}>إضافة حقل</button>{customFields.map(f=>row(f.group+" · "+f.name,f.entity+" · "+f.type+(f.required?" · إلزامي":""),()=>patch("customFields",customFields.filter(x=>x.id!==f.id))))}{!customFields.length&&<p style={{color:"#7b8496"}}>لا توجد مجموعات حقول إضافية بعد.</p>}</section>}
  {tab==="importing"&&<section style={card}><h2>استيراد البيانات</h2><p>استيراد أصناف ومخزون وعملاء وموردين من ملفات CSV بعد مراجعة جميع السجلات. تُحفظ الدفعة كعملية واحدة؛ إذا فشل أي سجل تُرفض الدفعة بالكامل.</p><DataImportScreen snapshot={snapshot} onCommit={onCommit}/></section>}
  {tab==="coding"&&<section style={card}><h2>تكويد الفواتير</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12}}><Field label="البادئة"><input style={input} value={String(coding.prefix)} onChange={e=>updateObject("coding",coding,"prefix",e.target.value.replace(/[^A-Za-z0-9_-]/g,"").slice(0,16))}/></Field><Field label="طول الرقم"><input style={input} type="number" min="1" max="12" value={Number(coding.length)} onChange={e=>updateObject("coding",coding,"length",Number(e.target.value))}/></Field><Field label="التسلسل الحالي"><input style={input} type="number" min="1" value={Number(coding.sequence)} onChange={e=>updateObject("coding",coding,"sequence",Number(e.target.value))}/></Field></div><div style={{background:"#f5f6fa",padding:13,borderRadius:8}}>مثال الرقم التالي: <b>{String(coding.prefix || "INV")}-{String(new Date().getFullYear()).slice(-2)}-{String(Math.max(1,Number(coding.sequence)||1)).padStart(Math.min(12,Math.max(1,Number(coding.length)||6)),"0")}</b><small style={{display:"block",marginTop:6,color:"#667085"}}>يُطبق البادئة وطول التسلسل على فواتير البيع والمرتجعات من الفاتورة العادية ونقاط البيع وتحويل عروض الأسعار.</small></div></section>}
  {tab==="api"&&<section style={card}><h2>إدارة مفاتيح API</h2><p>أنشئ مفتاحًا للتكاملات الخارجية. المفتاح يمنح قراءة البيانات المسموح بها فقط حسب الدور والفرع المختارين.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:9}}><Field label="اسم التكامل"><input style={input} value={newName} onChange={e=>setNewName(e.target.value)}/></Field><Field label="الدور الوظيفي"><select style={input} value={newApiRole} onChange={e=>setNewApiRole(e.target.value)}>{snapshot.systemSettings.roles.map(r=><option key={r.id}>{r.name}</option>)}</select></Field><Field label="الفرع"><select style={input} value={newApiBranch} onChange={e=>setNewApiBranch(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.n}</option>)}<option value="*">جميع الفروع</option></select></Field></div><button style={button} type="button" disabled={busy||!authSession?.token} onClick={()=>void createApiClient()}>إنشاء مفتاح API</button>{apiKeyOnce&&<div style={{display:"grid",gap:7,background:"#f4f6fb",padding:12,borderRadius:8}}><b>المفتاح الجديد — انسخه الآن</b><code style={{direction:"ltr",wordBreak:"break-all"}}>{apiKeyOnce}</code><button type="button" style={button} onClick={()=>void navigator.clipboard.writeText(apiKeyOnce)}>نسخ المفتاح</button></div>}{apiClients.map(a=>row(a.name,(snapshot.branches.find(b=>b.id===a.branchId)?.n||"جميع الفروع")+" · "+a.role+" · "+a.keyPrefix+(a.active?" · نشط":" · موقوف"),a.active?()=>void revokeApiClient(a.id):undefined))}<div style={{display:"grid",gap:6}}><b>نقطة القراءة</b><code dir="ltr">GET /api/integrations/v1/snapshot</code><small>أرسل المفتاح في الترويسة x-api-key. يتم تطبيق صلاحيات الدور والفرع، ولا يُسمح بالكتابة عبر هذا المسار.</small><small style={{color:"#8a5a00"}}>إرسال Webhooks تلقائيًا غير مفعّل؛ لا يتم تسجيل أي عنوان ويب خارجي أو ادعاء إرسال أحداث.</small></div></section>}
  {tab==="printer"&&<section style={card}><h2>إعدادات الطابعة</h2><DesktopPrinterSettings/><div style={{display:"grid",gap:10,background:"#f7f7fb",border:"1px solid #e5e4ef",borderRadius:10,padding:16}}><b>إعدادات الطابعات متاحة داخل تطبيق سطح المكتب وتطبيق الجوال.</b><p style={{margin:0,color:"#667085"}}>افتح السيستم من التطبيق المحلي لإدارة الطابعة الافتراضية، واكتشاف الطابعات المثبتة، واختبار الطباعة وطباعة ملفات PDF. لا يتم تغيير إعدادات الطابعة من المتصفح.</p></div></section>}
  {tab==="sync"&&<section style={card}><DevicePairingScreen session={authSession as AuthSession} onSessionUpdate={onAuthSessionUpdate || (()=>undefined)}/></section>}
  <div style={{display:"flex",justifyContent:"flex-start"}}><button type="button" disabled={busy} style={{...button,opacity:busy ? 0.65 : 1}} onClick={()=>save()}>{busy?"جارٍ الحفظ…":"حفظ الإعدادات"}</button></div>
 </div>;
}
