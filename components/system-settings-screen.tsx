"use client";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import type { ShopSnapshot } from "@/lib/shop-data";
import DesktopPrinterSettings from "@/components/desktop-printer-settings";
import ErpModal from "@/components/erp-modal";
import type { AuthSession } from "@/lib/local-db";
import { PAGE_GROUPS } from "@/lib/platform-catalog";

type Props = { snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; authSession?: AuthSession; allowedPages?: string[] };
type PaymentMethod = { id: string; name: string; accountType: string; treasuryId: string; feeEnabled?: boolean; feeRate?: number };
type ExpenseCategory = { id: string; name: string; account: string; taxId: string };
type TaxRate = { id: string; name: string; rate: number; included: boolean };
type ApiClient = { id: string; name: string; role: string; branchId: string; keyPrefix?: string; active: boolean };
type CustomField = { id: string; key?: string; group: string; name: string; entity: string; type: string; required: boolean; position?: "beforeLines" | "afterLines" | "end"; options?: string[] };
type Preferences = Record<string, unknown>;
const NAV = [
 {id:"general",label:"عام"},{id:"units",label:"الوحدات"},{id:"sales",label:"المبيعات"},{id:"pos",label:"نقاط البيع"},{id:"purchases",label:"المشتريات"},{id:"product_lists",label:"قوائم المنتجات"},{id:"partner_lists",label:"قوائم العملاء والموردين"},
 {id:"inventory",label:"المخزون"},{id:"clients",label:"العملاء"},{id:"accounting",label:"المحاسبة"},{id:"finance",label:"المالية"},
 {id:"hr",label:"الموارد البشرية"},{id:"taxes",label:"الضرائب"},{id:"payment_methods",label:"طرق الدفع"},
 {id:"printer",label:"الطباعة"}
];
const makeId=()=>typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():"setting-"+Date.now()+"-"+Math.random().toString(16).slice(2);
const input:CSSProperties={width:"100%",minWidth:0,maxWidth:"100%",boxSizing:"border-box",padding:"10px 11px",border:"1px solid #d7deea",borderRadius:8,background:"#fff",color:"#253047",font:"inherit"};
const button:CSSProperties={padding:"9px 16px",border:0,borderRadius:8,background:"#3b3396",color:"#fff",cursor:"pointer",font:"inherit"};
const card:CSSProperties={background:"#fff",border:"1px solid #e1e6ef",borderRadius:12,padding:20,display:"grid",gap:16};
function Field({label,children}:{label:string;children:ReactNode}){return <label style={{display:"grid",gap:6,minWidth:0}}><span style={{fontWeight:600}}>{label}</span>{children}</label>}
function Toggle({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){return <label style={{display:"flex",alignItems:"center",gap:9,padding:"5px 0",cursor:"pointer"}}><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{label}</span></label>}
function asRecord(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{}}
function asArray<T>(value:unknown,fallback:T[]):T[]{return Array.isArray(value)?value as T[]:fallback}
const FALLBACK_CURRENCIES=[{code:"EGP",name:"جنيه مصري"},{code:"SAR",name:"ريال سعودي"},{code:"JOD",name:"دينار أردني"},{code:"AED",name:"درهم إماراتي"},{code:"KWD",name:"دينار كويتي"},{code:"DZD",name:"دينار جزائري"},{code:"MAD",name:"درهم مغربي"},{code:"IQD",name:"دينار عراقي"},{code:"SYP",name:"ليرة سورية"},{code:"QAR",name:"ريال قطري"},{code:"BHD",name:"دينار بحريني"},{code:"OMR",name:"ريال عماني"},{code:"USD",name:"دولار أمريكي"},{code:"EUR",name:"يورو"},{code:"GBP",name:"جنيه إسترليني"}];
function getSupportedCurrencies(){
 const intlCurrencyTools=Intl as unknown as {supportedValuesOf?:(key:"currency")=>string[];DisplayNames?:new(locales:string[],options:{type:"currency"})=>{of:(code:string)=>string|undefined}};
 let codes=FALLBACK_CURRENCIES.map(currency=>currency.code);
 try{codes=intlCurrencyTools.supportedValuesOf?.("currency")||codes;}catch{}
 const fallbackNames=Object.fromEntries(FALLBACK_CURRENCIES.map(currency=>[currency.code,currency.name])) as Record<string,string>;
 const displayNames=intlCurrencyTools.DisplayNames?new intlCurrencyTools.DisplayNames(["ar"],{type:"currency"}):null;
 const uniqueCodes=Array.from(new Set([...codes,...FALLBACK_CURRENCIES.map(currency=>currency.code)]));
 return uniqueCodes.map(code=>({code,name:displayNames?.of(code)||fallbackNames[code]||code})).sort((a,b)=>a.code==="EGP"?-1:b.code==="EGP"?1:a.name.localeCompare(b.name,"ar"));
}
const SUPPORTED_CURRENCIES=getSupportedCurrencies();
export default function SystemSettingsScreen({snapshot,onCommit,authSession,allowedPages}:Props){
 const saved=useMemo(()=>asRecord(snapshot.systemSettings.preferences),[snapshot.systemSettings.preferences]);
 const [tab,setTab]=useState("general");
 const [prefs,setPrefs]=useState<Preferences>(saved);
 const setNotice=(value:string)=>{if(typeof window!=="undefined"){const tone=/تعذر|لا يمكن|خطأ|غير صحيح|غير متاح|مرفوض|فشل|مطلوب|يلزم|لا يكفي/.test(value)?"error":"success";window.dispatchEvent(new CustomEvent("ree:feedback",{detail:value?{text:value,tone}:null}));}};
 const [busy,setBusy]=useState(false);
 const [newName,setNewName]=useState("");
 const [newUnitName,setNewUnitName]=useState("");
 const [newProductList,setNewProductList]=useState("");
 const [newPartnerList,setNewPartnerList]=useState("");
 const [productLists,setProductLists]=useState<string[]>(snapshot.systemSettings.productLists||[]);
 const [partnerLists,setPartnerLists]=useState<string[]>(snapshot.systemSettings.partnerLists||[]);
 const [generalTemplates,setGeneralTemplates]=useState(snapshot.systemSettings.generalTemplates||[]);
 const [invoiceTemplates,setInvoiceTemplates]=useState(snapshot.systemSettings.invoiceTemplates||[]);
 const [newInvoiceTemplateName,setNewInvoiceTemplateName]=useState("");
 const [newInvoiceTemplateBranch,setNewInvoiceTemplateBranch]=useState("");
 const [newInvoiceTemplateBase,setNewInvoiceTemplateBase]=useState("فاتورة ضريبية مبسطة");
 const [newInvoiceTemplatePaper,setNewInvoiceTemplatePaper]=useState("A4");
 const [newInvoiceTemplateOrientation,setNewInvoiceTemplateOrientation]=useState("طولي");
 const [newInvoiceTemplateAccent,setNewInvoiceTemplateAccent]=useState("#3b3396");
 const [newInvoiceTemplateFooter,setNewInvoiceTemplateFooter]=useState("");
 const [newTemplateName,setNewTemplateName]=useState(""); const [newTemplateBase,setNewTemplateBase]=useState("مسير الرواتب"); const [newTemplateLanguage,setNewTemplateLanguage]=useState("العربية"); const [newTemplatePaper,setNewTemplatePaper]=useState("A4"); const [newTemplateOrientation,setNewTemplateOrientation]=useState("طولي");
 const [newGroup,setNewGroup]=useState("");
 const [newCustomEntity,setNewCustomEntity]=useState("العملاء");
 const [newCustomType,setNewCustomType]=useState("نص");
 const [newCustomRequired,setNewCustomRequired]=useState(false);
 const [newCustomPosition,setNewCustomPosition]=useState<"beforeLines"|"afterLines"|"end">("end");
 const [newCustomOptions,setNewCustomOptions]=useState("");
 const [newInvoiceTemplateContent,setNewInvoiceTemplateContent]=useState("");
 const [newApiRole,setNewApiRole]=useState("المدير");
 const [newApiBranch,setNewApiBranch]=useState(snapshot.branches.find(b=>b.primary&&!b.off)?.id||"");
 const [newMethodAccount,setNewMethodAccount]=useState("الخزائن النقدية");
 const [newMethodTreasury,setNewMethodTreasury]=useState("");
 const [newMethodFeeEnabled,setNewMethodFeeEnabled]=useState(false);
 const [newMethodFeeRate,setNewMethodFeeRate]=useState("0");
 const [newPosDeviceName,setNewPosDeviceName]=useState("");
 const [newPosDeviceBranch,setNewPosDeviceBranch]=useState(snapshot.branches.find(b=>b.primary&&!b.off)?.id||snapshot.branches.find(b=>!b.off)?.id||"");
 const [newPosDeviceTreasury,setNewPosDeviceTreasury]=useState("");
 const [newPosDeviceMode,setNewPosDeviceMode]=useState<"custody"|"drawer">("custody");
 const [posDeviceModalOpen,setPosDeviceModalOpen]=useState(false);
 const [productListModalOpen,setProductListModalOpen]=useState(false);
 const [partnerListModalOpen,setPartnerListModalOpen]=useState(false);
 const [expenseCategoryModalOpen,setExpenseCategoryModalOpen]=useState(false);
 const [taxModalOpen,setTaxModalOpen]=useState(false);
 const [paymentMethodModalOpen,setPaymentMethodModalOpen]=useState(false);
 const [newTaxName,setNewTaxName]=useState("ضريبة جديدة");
 const [newTaxRate,setNewTaxRate]=useState("0");
 const [newTaxIncluded,setNewTaxIncluded]=useState(false);
 const [hrQuickAddOpen,setHrQuickAddOpen]=useState<"departments"|"payrollItem"|"leaveType"|"leavePolicy"|null>(null);
 const [newExpenseAccount,setNewExpenseAccount]=useState("");
 const [newExpenseTaxId,setNewExpenseTaxId]=useState("");
 const [apiClients,setApiClients]=useState<ApiClient[]>([]);
 const [apiKeyOnce,setApiKeyOnce]=useState("");
 const [offlineOnly,setOfflineOnly]=useState(false);
 const [baseCurrency,setBaseCurrency]=useState(()=>{const code=String(asRecord(saved).baseCurrency||"EGP");return SUPPORTED_CURRENCIES.some(currency=>currency.code===code)?code:"EGP";});
 const currencies=SUPPORTED_CURRENCIES;
 const [newPayrollItemName,setNewPayrollItemName]=useState(""); const [newPayrollItemType,setNewPayrollItemType]=useState("استحقاق"); const [newPayrollItemCalculation,setNewPayrollItemCalculation]=useState("مبلغ ثابت"); const [newPayrollItemAccount,setNewPayrollItemAccount]=useState("5102"); const [selectedDepartmentGroups,setSelectedDepartmentGroups]=useState<string[]>([]);
 const [newLeaveTypeName,setNewLeaveTypeName]=useState(""); const [newLeaveTypePay,setNewLeaveTypePay]=useState("بأجر كامل"); const [newLeaveTypePercent,setNewLeaveTypePercent]=useState("75"); const [newLeavePolicyName,setNewLeavePolicyName]=useState(""); const [newLeavePolicyDays,setNewLeavePolicyDays]=useState("21"); const [newLeavePolicyConsecutive,setNewLeavePolicyConsecutive]=useState("30");
 const get=<T,>(key:string,fallback:T):T=>(prefs[key]===undefined?fallback:prefs[key]) as T;
 const patch=(key:string,value:unknown)=>setPrefs(old=>({...old,[key]:value}));
 const defaults={
  general:{companyName:String(snapshot.businessStoreName||"").trim()||snapshot.name||"السيستم",phoneNumbers:[] as string[],country:"جمهورية مصر العربية",city:"",governorate:"",businessRegistrationNumber:"",taxNumber:"",language:"العربية",timezone:"Africa/Cairo",logoDataUrl:"",showBusinessIdentityOnInvoices:false},
  sales:{allowEditSalesAccount:false,enableSalesResponsible:false,showCustomerPurchaseNumbers:false,allowEditPrice:true,enableMinimumSalePrice:false,allowBelowCostSale:false,groupSimilarProductsOnShortage:false,itemDiscount:false,invoiceDiscount:true,accountingDiscount:false,allowCreateProductInInvoice:false,enableSettlement:false,requireSellerOnSales:false},
  pos:{defaultPaymentMethod:"نقدي",allowedPaymentMethods:[] as string[],templateId:"",printAfterCreate:true,showInvoiceAfterCreate:false,showOnScreenKeypad:false,maxShortagePerSession:""},
  purchases:{allowEditPrice:true,itemDiscount:true,invoiceDiscount:true,requireApproval:false},
  inventory:{defaultTaxId:"",allowNegativeStock:false},
  clients:{allowEditAccount:false,enableResponsibleEmployee:false},
  accounting:{enableCostCenters:false},
  hr:{requireAttendance:false,workdayHours:8,departments:[],payrollItems:[],leaveTypes:[{id:"annual",name:"سنوية",pay:"بأجر كامل",paidPercent:100},{id:"sick",name:"مرضي",pay:"بأجر كامل",paidPercent:100},{id:"sick75",name:"مرضي بثلاثة أرباع الأجر",pay:"بأجر جزئي",paidPercent:75},{id:"sick0",name:"مرضي بدون أجر",pay:"بدون أجر",paidPercent:0},{id:"unpaid",name:"بدون أجر",pay:"بدون أجر",paidPercent:0}],leavePolicies:[{id:"first-five",name:"أول خمس سنوات",annualDays:21,maxConsecutiveDays:30,prorate:true},{id:"after-five",name:"بعد خمس سنوات",annualDays:30,maxConsecutiveDays:30,prorate:true}],leavePolicy:""},
  coding:{prefix:"INV",length:6,sequence:1},
  printer:{templateId:"",paperSize:"80mm حراري",orientation:"طولي"},
  unitNames:["قطعة","علبة","كرتونة"]
 };
 const savedGeneral=asRecord(get("general",defaults.general));
 const savedCompanyName=String(savedGeneral.companyName||"").trim();
 const businessStoreName=String(snapshot.businessStoreName||"").trim();
 const legacyCompanyNames=new Set(["REE لإدارة المحل","السيستم",String(snapshot.name||"").trim()].filter(Boolean));
 const useBusinessStoreName=Boolean(businessStoreName&&(!savedCompanyName||legacyCompanyNames.has(savedCompanyName)));
 const general={...defaults.general,...savedGeneral,companyName:useBusinessStoreName?businessStoreName:(savedCompanyName||defaults.general.companyName)};
 const sales={...defaults.sales,...asRecord(get("sales",defaults.sales))};
 const pos={...defaults.pos,...asRecord(get("pos",defaults.pos))};
 const purchases={...defaults.purchases,...asRecord(get("purchases",defaults.purchases))};
 const inventory={...defaults.inventory,...asRecord(get("inventory",defaults.inventory))};
 const clients={...defaults.clients,...asRecord(get("clients",defaults.clients))};
 const accounting={...defaults.accounting,...asRecord(get("accounting",defaults.accounting))};
 const hrSaved=asRecord(get("hr",defaults.hr)); const hr={...defaults.hr,...hrSaved,leaveTypes:Array.isArray(hrSaved.leaveTypes)&&hrSaved.leaveTypes.length?hrSaved.leaveTypes:defaults.hr.leaveTypes,leavePolicies:Array.isArray(hrSaved.leavePolicies)&&hrSaved.leavePolicies.length?hrSaved.leavePolicies:defaults.hr.leavePolicies};
 const coding:Record<string,unknown>={...defaults.coding,...asRecord(get("coding",defaults.coding))};
 const unitNames=Array.from(new Set(asArray<string>(get("unitNames",["قطعة","علبة","كرتونة"]),["قطعة","علبة","كرتونة"]).map(name=>String(name||"").trim()).filter(Boolean).concat(["قطعة","علبة","كرتونة"])));
 const methods=asArray<PaymentMethod>(get("paymentMethods",[]),[]);
 const selectedPosMethods=Array.isArray(pos.allowedPaymentMethods)&&pos.allowedPaymentMethods.length?pos.allowedPaymentMethods:methods.map(method=>method.id);
 const posDevices=asArray<Record<string,unknown>>(asRecord(pos).devices,[]);
 const addPosDevice=()=>{
  const name=newPosDeviceName.trim();
  const treasury=posDeviceTreasuries.find(t=>t.id===newPosDeviceTreasury&&t.branchId===newPosDeviceBranch);
  if(!name){setNotice("اكتب اسم جهاز نقاط البيع.");return;}
  if(!treasury){setNotice("اختر صندوق نقاط بيع نقديًا نشطًا تابعًا للفرع.");return;}
  if(!treasury.receive||!treasury.issue){setNotice("صندوق نقطة البيع يجب أن يسمح بالاستلام والصرف من إعدادات الخزائن.");return;}
  if(posDevices.some(device=>String(device.name||"").trim().toLowerCase()===name.toLowerCase()&&device.active!==false)){setNotice("اسم الجهاز مستخدم بالفعل.");return;}
  if(posDevices.some(device=>device.treasuryId===treasury.id&&device.active!==false)){setNotice("صندوق نقاط البيع مرتبط بجهاز آخر بالفعل.");return;}
  if(posDevices.some(device=>device.active!==false&&treasuries.find(t=>t.id===device.treasuryId)?.code===treasury.code)){setNotice("كل جهاز نقاط بيع يحتاج حسابًا محاسبيًا مستقلًا.");return;}
  updateObject("pos",pos,"devices",[...posDevices,{id:makeId(),name,branchId:newPosDeviceBranch,treasuryId:treasury.id,sessionMode:newPosDeviceMode,active:true}]);
  setNewPosDeviceName("");setNewPosDeviceTreasury("");setPosDeviceModalOpen(false);setNotice("تمت إضافة جهاز نقاط البيع. احفظ الإعدادات لتفعيله.");
 };
 const updatePosDevice=(id:string,changes:Record<string,unknown>)=>updateObject("pos",pos,"devices",posDevices.map(device=>device.id===id?{...device,...changes}:device));
 const expenses=asArray<ExpenseCategory>(get("expenseCategories",[]),[]);
 const taxes=asArray<TaxRate>(get("taxRates",[]),[]);
 const addTax=()=>{const name=newTaxName.trim(),rate=Number(newTaxRate);if(!name||!Number.isFinite(rate)||rate<0||rate>100){setNotice("أدخل اسم ضريبة ونسبة من 0 إلى 100.");return;}patch("taxRates",[...taxes,{id:makeId(),name,rate,included:newTaxIncluded}]);setTaxModalOpen(false);setNewTaxName("ضريبة جديدة");setNewTaxRate("0");setNewTaxIncluded(false);};

 const customFields=asArray<CustomField>(get("customFields",[]),[]);
 const branches=snapshot.branches.filter(b=>!b.off);
 const availableDepartmentGroups=Object.entries(PAGE_GROUPS).filter(([group,pages])=>!["التقارير","إدارة النظام","الأنظمة المتخصصة"].includes(group)&&pages.some(page=>!allowedPages?.length||allowedPages.includes(page))).map(([group])=>group);
 const templates=snapshot.systemSettings.invoiceTemplates;
 const treasuries=snapshot.treasuries.filter(t=>t.active);
 const posDeviceTreasuries=treasuries.filter(t=>t.type==="cash"&&t.category==="pos");
 const treasuryTypeForPaymentCategory=(accountType:string)=>accountType==="الحسابات البنكية"?"bank":accountType==="الخزائن النقدية"?"cash":accountType==="محافظ إلكترونية"?"wallet":"";
 const treasuriesForPaymentCategory=(accountType:string)=>{const type=treasuryTypeForPaymentCategory(accountType);return type?treasuries.filter(t=>t.type===type):[];};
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
  const finalPreferences={...next,baseCurrency,currencies:SUPPORTED_CURRENCIES};
  setBusy(true);try{await onCommit("system.settings.save",{settings:{...snapshot.systemSettings,productLists,partnerLists,generalTemplates,invoiceTemplates,preferences:finalPreferences}});setPrefs(finalPreferences);setNotice("تم الحفظ");}
  catch(error){setNotice(getUserFacingError(error, "تعذر حفظ الإعدادات."));}
  finally{setBusy(false);}
 };
 const updateObject=(key:string,part:Record<string,unknown>,field:string,value:unknown)=>patch(key,{...part,[field]:value});
 const addDepartmentGroups=()=>{const departments=asArray<{id:string;name:string}>(hr.departments,[]);const existing=new Set(departments.map(item=>String(item.name||"").trim().toLocaleLowerCase()));const added=selectedDepartmentGroups.filter(name=>!existing.has(name.trim().toLocaleLowerCase()));if(!added.length){setNotice("الأقسام المحددة مضافة بالفعل.");setSelectedDepartmentGroups([]);return;}updateObject("hr",hr,"departments",[...departments,...added.map(name=>({id:makeId(),name}))]);setSelectedDepartmentGroups([]);setNotice("تمت إضافة الأقسام المحددة. اضغط حفظ الإعدادات لتظهر في نموذج الموظفين.");};
 const updateInvoiceTemplate=(id:string,changes:Partial<(typeof invoiceTemplates)[number]>)=>setInvoiceTemplates(old=>old.map(template=>template.id===id?{...template,...changes}:template));
 const updateGeneralTemplate=(id:string,changes:Partial<(typeof generalTemplates)[number]>)=>setGeneralTemplates(old=>old.map(template=>template.id===id?{...template,...changes}:template));
 const updateCustomField=(id:string,changes:Partial<CustomField>)=>patch("customFields",customFields.map(field=>field.id===id?{...field,...changes}:field));
 const addCustomField=()=>{
  const group=newGroup.trim(),name=newName.trim();
  const options=newCustomOptions.split(/[,،]/).map(value=>value.trim()).filter(Boolean);
  if(!group||!name){setNotice("اكتب اسم المجموعة واسم الحقل.");return;}
  if(newCustomType==="قائمة اختيار"&&!options.length){setNotice("أدخل خيارًا واحدًا على الأقل لحقل قائمة الاختيار.");return;}
  const key="f"+Math.random().toString(36).slice(2,9).toLowerCase();
  if(customFields.some(field=>field.key===key)){setNotice("تعذر توليد مفتاح فريد؛ حاول مرة أخرى.");return;}
  patch("customFields",[...customFields,{id:makeId(),key,group,name,entity:newCustomEntity,type:newCustomType,required:newCustomRequired,position:newCustomPosition,options}]);
  setNewName("");setNewCustomRequired(false);setNewCustomOptions("");setNotice("تمت إضافة الحقل. احفظ الإعدادات لتطبيقه في النماذج.");
 };
 const addTextItem=(key:string,items:{id:string;name:string}[],name:string,extra:Record<string,unknown>={})=>{if(!name.trim())return;patch(key,[...items,{id:makeId(),name:name.trim(),...extra}]);setNewName("");};
 const addUnitName=()=>{const name=newUnitName.trim();if(!name){setNotice("اكتب اسم الوحدة الجديدة.");return;}if(unitNames.some(item=>item.toLocaleLowerCase()===name.toLocaleLowerCase())){setNotice("اسم الوحدة موجود بالفعل.");return;}patch("unitNames",[...unitNames,name]);setNewUnitName("");setNotice("تمت إضافة الوحدة. احفظ الإعدادات لتظهر في بطاقة المنتج.");};
 const removeUnitName=(name:string)=>{if(["قطعة","علبة","كرتونة"].includes(name))return;patch("unitNames",unitNames.filter(item=>item!==name));};
 const row=(name:string,detail:ReactNode,remove?:()=>void)=><div key={name} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"11px 0",borderBottom:"1px solid #edf0f5"}}><div><b>{name}</b><div style={{color:"#7b8496",marginTop:4}}>{detail}</div></div>{remove&&<button type="button" style={{...button,background:"#b42318"}} onClick={remove}>حذف</button>}</div>;
 return <div dir="rtl" style={{display:"grid",gap:16,color:"#344054",fontSize:13,minWidth:0,width:"100%"}}>
  <div style={{display:"flex",gap:7,flexWrap:"wrap",minWidth:0}}>{NAV.map(n=><button type="button" key={n.id} onClick={()=>setTab(n.id)} style={{...button,background:tab===n.id?"#3b3396":"#eef0f6",color:tab===n.id?"#fff":"#475467",padding:"8px 11px"}}>{n.label}</button>)}</div>
  {tab==="units"&&<section style={card}><h2>وحدات قياس المنتجات</h2><p style={{margin:0,color:"#667085"}}>الوحدات الأساسية المتاحة افتراضيًا: قطعة، علبة، كرتونة. يمكنك إضافة أسماء أخرى، ثم تحديد معامل تحويل كل وحدة داخل بطاقة المنتج.</p><div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:8}}><input style={input} value={newUnitName} onChange={e=>setNewUnitName(e.target.value)} placeholder="اسم الوحدة الجديدة، مثل: عبوة أو صندوق" onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addUnitName();}}}/><button type="button" style={button} onClick={addUnitName}>＋ إضافة وحدة</button></div>{unitNames.map(name=>row(name,["قطعة","علبة","كرتونة"].includes(name)?"وحدة افتراضية":"وحدة مخصصة",["قطعة","علبة","كرتونة"].includes(name)?undefined:()=>removeUnitName(name)))}<p style={{margin:0,color:"#667085"}}>حذف اسم وحدة من الإعدادات لا يغيّر الوحدات المحفوظة مسبقًا داخل المنتجات.</p></section>}
  {tab==="general"&&<section style={{...card,minWidth:0,width:"100%"}}><h2>الإعدادات العامة</h2><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,280px),320px))",justifyContent:"start",alignItems:"start",gridAutoRows:"minmax(min-content,auto)",gap:14,minWidth:0,width:"100%"}}>
   <Field label="اسم الشركة / المؤسسة *"><input style={input} value={String(general.companyName)} onChange={e=>updateObject("general",general,"companyName",e.target.value)}/></Field>
   <Field label="أرقام الهاتف"><div style={{display:"grid",gap:8}}>
    {(Array.isArray(general.phoneNumbers)?general.phoneNumbers as string[]:[]).map((phone,index)=><div key={index} style={{display:"flex",gap:8,alignItems:"center"}}>
     <input style={{...input,flex:1,minWidth:0}} type="tel" value={phone} placeholder={"رقم الهاتف "+(index+1)} onChange={e=>updateObject("general",general,"phoneNumbers",(Array.isArray(general.phoneNumbers)?general.phoneNumbers as string[]:[]).map((value,i)=>i===index?e.target.value:value))}/>
     <button type="button" style={{...button,background:"#b42318",padding:"7px 12px"}} onClick={()=>updateObject("general",general,"phoneNumbers",(Array.isArray(general.phoneNumbers)?general.phoneNumbers as string[]:[]).filter((_,i)=>i!==index))}>×</button>
    </div>)}
    <button type="button" style={{...button,justifySelf:"start"}} onClick={()=>updateObject("general",general,"phoneNumbers",[...(Array.isArray(general.phoneNumbers)?general.phoneNumbers as string[]:[]),""])}>+ إضافة رقم هاتف</button>
   </div></Field>
   <div style={{gridColumn:"1 / -1",padding:"10px 12px",border:"1px solid #e1e6ef",borderRadius:9,background:"#f8f7fc"}}>
    <Toggle label="إظهار اسم النشاط والتخصص أعلى الفواتير" checked={general.showBusinessIdentityOnInvoices===true} onChange={v=>updateObject("general",general,"showBusinessIdentityOnInvoices",v)}/>
    
   </div>
   <Field label="الدولة"><select style={input} value={String(general.country)} onChange={e=>updateObject("general",general,"country",e.target.value)}>{["جمهورية مصر العربية","المملكة العربية السعودية","الإمارات العربية المتحدة","دولة الكويت","دولة قطر","مملكة البحرين","سلطنة عُمان","الجمهورية اليمنية","المملكة الأردنية الهاشمية","دولة فلسطين","الجمهورية اللبنانية","الجمهورية العربية السورية","جمهورية العراق","الجمهورية الجزائرية الديمقراطية الشعبية","المملكة المغربية","الجمهورية التونسية","دولة ليبيا","جمهورية السودان","جمهورية الصومال الفيدرالية","جمهورية جيبوتي","جمهورية القمر المتحدة","الجمهورية الإسلامية الموريتانية"].map(country=><option key={country}>{country}</option>)}</select></Field>
   
   <Field label="السجل التجاري"><input style={input} value={String(general.businessRegistrationNumber||"")} onChange={e=>updateObject("general",general,"businessRegistrationNumber",e.target.value)}/></Field>
   <Field label="الرقم الضريبي"><><input style={input} type="text" inputMode="numeric" maxLength={15} value={String(general.taxNumber||"")} onChange={e=>updateObject("general",general,"taxNumber",e.target.value.replace(/\D/g,"").slice(0,15))}/><small style={{color:"#667085"}}>عادةً يتكون الرقم الضريبي من 15 رقمًا.</small></></Field>
   <Field label="شعار المنشأة"><><input style={input} type="file" accept="image/*,.svg,.bmp,.gif,.ico" onChange={async e=>{const inputElement=e.currentTarget;const file=inputElement.files?.[0];if(!file)return;try{if(file.size>5*1024*1024)throw new Error("حجم الشعار يجب ألا يتجاوز 5 ميجابايت.");const extension=file.name.split(".").pop()?.toLowerCase()||"";const allowed=["png","jpg","jpeg","webp","svg","bmp","gif","ico"];if(!(file.type.startsWith("image/")||allowed.includes(extension)))throw new Error("صيغة الصورة غير مدعومة. اختر PNG أو JPG أو WEBP أو SVG أو BMP أو GIF أو ICO.");const dataUrl=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(new Error("تعذرت قراءة ملف الشعار من الجهاز."));reader.onabort=()=>reject(new Error("تم إلغاء قراءة ملف الشعار."));reader.readAsDataURL(file);});if(extension!=="svg"&&file.type!=="image/svg+xml"){await new Promise<void>((resolve,reject)=>{const image=new Image();image.onload=()=>resolve();image.onerror=()=>reject(new Error("الملف ليس صورة صالحة أو أن صيغة الصورة غير قابلة للعرض على هذا الجهاز."));image.src=dataUrl;});}updateObject("general",general,"logoDataUrl",dataUrl);setNotice("تم تحميل الشعار محليًا. احفظ الإعدادات لتثبيته.");}catch(error){setNotice(error instanceof Error?error.message:"تعذر تحميل الشعار.");}finally{inputElement.value="";}}}/><small style={{color:"#667085"}}>PNG أو JPG أو WEBP أو SVG أو BMP أو GIF أو ICO، بحد أقصى 5 ميجابايت. تتم قراءة الصورة محليًا دون إنترنت.</small>{general.logoDataUrl&&<div style={{display:"flex",alignItems:"center",gap:10}}><img src={String(general.logoDataUrl)} alt="شعار المنشأة" style={{width:72,height:72,objectFit:"contain",border:"1px solid #e1e6ef",borderRadius:8,padding:5}}/><button type="button" style={{...button,background:"#b42318"}} onClick={()=>updateObject("general",general,"logoDataUrl","")}>إزالة الشعار</button></div>}</></Field>
   <Field label="المدينة"><input style={input} value={String(general.city)} onChange={e=>updateObject("general",general,"city",e.target.value)}/></Field>
   <Field label="المنطقة / المحافظة"><input style={input} value={String(general.governorate)} onChange={e=>updateObject("general",general,"governorate",e.target.value)}/></Field>
   
  </div></section>}
  {tab==="sales"&&<section style={card}><h2>إعدادات المبيعات</h2>{([["allowEditSalesAccount","السماح بتحرير حساب المبيعات"],["requireSellerOnSales","إلزام تحديد البائع عند إصدار فاتورة المبيعات"],["enableSalesResponsible","تفعيل مسؤول المبيعات"],["showCustomerPurchaseNumbers","إظهار أرقام شراء العميل"],["allowEditPrice","السماح بتحرير سعر المنتج"],["enableMinimumSalePrice","تفعيل أقل سعر بيع للمنتج"],["allowBelowCostSale","السماح بالبيع بأقل من سعر التكلفة"],["itemDiscount","تفعيل الخصم على مستوى المنتج"],["invoiceDiscount","تفعيل الخصم على مستوى الفاتورة"],["accountingDiscount","تفعيل الخصم المحاسبي"],["allowCreateProductInInvoice","إظهار إنشاء منتج جديد أثناء إنشاء الفاتورة"],["enableSettlement","تفعيل التسوية"]] as [keyof typeof defaults.sales,string][]).map(([k,l])=><Toggle key={k} label={l} checked={Boolean(sales[k])} onChange={v=>updateObject("sales",sales,k,v)}/>)}</section>}
  {tab==="pos"&&<section style={card}><h2>إعدادات نقاط البيع</h2>
   <Field label="الحد الأقصى لعجز النقدية في الجلسة (اتركه فارغًا بلا حد)"><input style={input} type="number" min="0" step="0.01" value={String(pos.maxShortagePerSession??"")} onChange={e=>updateObject("pos",pos,"maxShortagePerSession",e.target.value===""?"":Math.max(0,Number(e.target.value)||0))} placeholder="بدون حد"/></Field>
   <section style={{display:"grid",gap:12,border:"1px solid #e1e6ef",borderRadius:10,padding:14}}>
    <h3 style={{margin:0}}>أجهزة نقاط البيع وربط صناديقها</h3>
    
    <button type="button" style={button} onClick={()=>{setNewPosDeviceName("");setNewPosDeviceTreasury("");setPosDeviceModalOpen(true);}}>＋ إضافة جهاز نقاط بيع</button>
    {posDevices.map(device=><div key={String(device.id)} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",borderTop:"1px solid #edf0f5",paddingTop:10}}>
      <div style={{flex:"1 1 260px"}}><b>{String(device.name||"جهاز بدون اسم")}</b><div style={{color:"#667085"}}>{branches.find(b=>b.id===device.branchId)?.n||"فرع غير متاح"} · {treasuries.find(t=>t.id===device.treasuryId)?.name||"صندوق غير متاح"} · {device.active===false?"موقوف":"نشط"}</div>
       <label style={{display:"flex",alignItems:"center",gap:7,marginTop:7}}><input type="checkbox" checked={device.autoOpenDrawer===true} onChange={e=>updatePosDevice(String(device.id),{autoOpenDrawer:e.target.checked})}/><span>فتح الدرج تلقائيًا بعد البيع النقدي</span></label>
       <label style={{display:"flex",alignItems:"center",gap:7,marginTop:7}}><input type="checkbox" checked={device.manualOpenDrawer===true} onChange={e=>updatePosDevice(String(device.id),{manualOpenDrawer:e.target.checked})}/><span>السماح للكاشير بفتح الدرج يدويًا</span></label>
       <select aria-label={"نمط الجهاز "+String(device.name||"")} style={{...input,marginTop:7,maxWidth:330}} value={String(device.sessionMode||"custody")} onChange={e=>updatePosDevice(String(device.id),{sessionMode:e.target.value})}><option value="custody">Custody · عهدة موظف (تسليم عند الإغلاق)</option><option value="drawer">Drawer · درج نقدي (ترحيل الباقي للجلسة التالية)</option></select>
      </div>
      <button type="button" style={{...button,background:device.active===false?"#18794e":"#b42318"}} onClick={()=>updatePosDevice(String(device.id),{active:device.active===false})}>{device.active===false?"تفعيل":"إيقاف"}</button>
    </div>)}
    {posDeviceTreasuries.filter(t=>!t.receive||!t.issue).length>0&&<small style={{color:"#b54708"}}>توجد صناديق نقاط بيع لا تسمح بالاستلام والصرف معًا؛ لن يمكن ربطها بجهاز حتى تفعيل الإذنين.</small>}
   </section>
   <Field label="طرق الدفع المتاحة"><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:8}}>{methods.map(method=><Toggle key={method.id} label={method.name} checked={selectedPosMethods.includes(method.id)} onChange={checked=>{if(!checked&&selectedPosMethods.length<=1){setNotice("يجب إبقاء طريقة دفع واحدة على الأقل مفعّلة.");return;}updateObject("pos",pos,"allowedPaymentMethods",checked?[...selectedPosMethods,method.id]:selectedPosMethods.filter(id=>id!==method.id));}}/>)}</div>{!methods.length&&<small style={{color:"#667085"}}>أضف طرق الدفع أولًا من تبويب طرق الدفع.</small>}</Field><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}><Field label="طريقة الدفع الافتراضية"><select style={input} value={String(pos.defaultPaymentMethod)} onChange={e=>updateObject("pos",pos,"defaultPaymentMethod",e.target.value)}>{(methods.length?methods.map(m=>m.name):["نقدي","فيزا","تحويل بنكي"]).map(m=><option key={m}>{m}</option>)}</select></Field><Field label="قالب الفاتورة"><select style={input} value={String(pos.templateId)} onChange={e=>updateObject("pos",pos,"templateId",e.target.value)}><option value="">قالب النظام الافتراضي</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}><Toggle label="طباعة الفاتورة بعد الإنشاء" checked={Boolean(pos.printAfterCreate)} onChange={v=>updateObject("pos",pos,"printAfterCreate",v)}/><Toggle label="عرض الفاتورة بعد الإنشاء" checked={Boolean(pos.showInvoiceAfterCreate)} onChange={v=>updateObject("pos",pos,"showInvoiceAfterCreate",v)}/><Toggle label="إظهار لوحة أرقام البحث عن المنتجات" checked={Boolean(pos.showOnScreenKeypad)} onChange={v=>updateObject("pos",pos,"showOnScreenKeypad",v)}/></div></section>}
  {tab==="purchases"&&<section style={card}><h2>إعدادات المشتريات</h2>{([["allowEditPrice","السماح بتعديل سعر الشراء"],["itemDiscount","تفعيل الخصم على مستوى البند"],["invoiceDiscount","تفعيل الخصم على مستوى الفاتورة"],["requireApproval","اشتراط اعتماد طلبات الشراء"]] as [keyof typeof defaults.purchases,string][]).map(([k,l])=><Toggle key={k} label={l} checked={Boolean(purchases[k])} onChange={v=>updateObject("purchases",purchases,k,v)}/>)}</section>}
  {tab==="product_lists"&&<section style={card}><h2>قوائم المنتجات</h2><button type="button" style={button} onClick={()=>{setNewProductList("");setProductListModalOpen(true);}}>＋ إضافة قائمة منتجات</button>{productLists.length?productLists.map(name=>row(name,"قائمة منتجات",()=>setProductLists(old=>old.filter(x=>x!==name)))):<p style={{color:"#7b8496"}}>لا توجد قوائم منتجات معرفة.</p>}<h3 style={{margin:"10px 0 0"}}>ربط القوائم بالفروع</h3>{branches.map(branch=><Field key={branch.id} label={branch.n}><select style={input} disabled={busy} value={String(branch.productList||"")} onChange={e=>void assignBranchList(branch,"productList",e.target.value)}><option value="">بدون قائمة محددة</option>{productLists.map(name=><option key={name} value={name}>{name}</option>)}</select></Field>)}</section>}
  {tab==="partner_lists"&&<section style={card}><h2>قوائم العملاء والموردين</h2><button type="button" style={button} onClick={()=>{setNewPartnerList("");setPartnerListModalOpen(true);}}>＋ إضافة قائمة عملاء وموردين</button>{partnerLists.length?partnerLists.map(name=>row(name,"قائمة عملاء وموردين",()=>setPartnerLists(old=>old.filter(x=>x!==name)))):<p style={{color:"#7b8496"}}>لا توجد قوائم عملاء وموردين معرفة.</p>}<h3 style={{margin:"10px 0 0"}}>ربط القوائم بالفروع</h3>{branches.map(branch=><Field key={branch.id} label={branch.n}><select style={input} disabled={busy} value={String(branch.partnerList||"")} onChange={e=>void assignBranchList(branch,"partnerList",e.target.value)}><option value="">بدون قائمة محددة</option>{partnerLists.map(name=><option key={name} value={name}>{name}</option>)}</select></Field>)}</section>}
  {tab==="inventory"&&<section style={card}><h2>إعدادات المخزون</h2><Field label="الضريبة الافتراضية لفواتير الشراء"><select style={input} value={String(inventory.defaultTaxId)} onChange={e=>updateObject("inventory",inventory,"defaultTaxId",e.target.value)}><option value="">بدون ضريبة</option>{taxes.map(t=><option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}</select></Field><Toggle label="السماح بالمخزون السالب" checked={Boolean(inventory.allowNegativeStock)} onChange={v=>updateObject("inventory",inventory,"allowNegativeStock",v)}/></section>}
  {tab==="clients"&&<section style={card}><h2>إعدادات العملاء</h2><Toggle label="السماح بتعديل حساب العميل" checked={Boolean(clients.allowEditAccount)} onChange={v=>updateObject("clients",clients,"allowEditAccount",v)}/><Toggle label="تفعيل الموظف المسؤول عن العميل" checked={Boolean(clients.enableResponsibleEmployee)} onChange={v=>updateObject("clients",clients,"enableResponsibleEmployee",v)}/></section>}
  {tab==="accounting"&&<section style={card}><h2>إعدادات المحاسبة</h2><Toggle label="تفعيل مراكز التكلفة" checked={Boolean(accounting.enableCostCenters)} onChange={v=>updateObject("accounting",accounting,"enableCostCenters",v)}/></section>}
  {tab==="finance"&&<section style={card}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>بنود المصروفات</h2></div><button type="button" style={button} onClick={()=>{setNewName("");setNewExpenseAccount("");setNewExpenseTaxId("");setExpenseCategoryModalOpen(true);}}>＋ إضافة بند مصروف</button></div><Field label="العملة الافتراضية للنظام"><select style={input} value={baseCurrency} onChange={e=>setBaseCurrency(e.target.value)}>{currencies.map(currency=><option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}</select></Field>{expenses.length?expenses.map(x=>row(x.name,(snapshot.financeAccounts.find(a=>a.code===x.account)?.name||"بدون حساب")+(taxes.find(t=>t.id===x.taxId)?.name?" · "+taxes.find(t=>t.id===x.taxId)?.name:""),()=>patch("expenseCategories",expenses.filter(y=>y.id!==x.id)))):<p style={{color:"#7b8496"}}>لا توجد بنود مخصصة بعد. يمكنك إضافة بنود وربطها بدليل الحسابات.</p>}</section>}
  {tab==="hr"&&<section style={card}><h2>إعدادات الموارد البشرية والرواتب والإجازات</h2><Toggle label="اشتراط تسجيل الحضور قبل إنشاء مسير الراتب" checked={Boolean(hr.requireAttendance)} onChange={v=>updateObject("hr",hr,"requireAttendance",v)}/><Field label="عدد ساعات يوم العمل"><input style={input} type="number" min="1" max="24" value={Number(hr.workdayHours)} onChange={e=>updateObject("hr",hr,"workdayHours",Number(e.target.value))}/></Field><hr style={{border:0,borderTop:"1px solid #e1e6ef",width:"100%"}}/><h3>أقسام الموظفين</h3><button type="button" style={button} onClick={()=>{setSelectedDepartmentGroups([]);setHrQuickAddOpen("departments");}}>＋ إضافة أقسام من النظام</button>{asArray<{id:string;name:string}>(hr.departments,[]).map(item=>row(item.name,"قسم موارد بشرية",()=>updateObject("hr",hr,"departments",asArray<{id:string;name:string}>(hr.departments,[]).filter(x=>x.id!==item.id))))}<hr style={{border:0,borderTop:"1px solid #e1e6ef",width:"100%"}}/><h3>بنود الرواتب</h3><button type="button" style={button} onClick={()=>{setNewPayrollItemName("");setHrQuickAddOpen("payrollItem");}}>＋ إضافة بند راتب</button>{asArray<{id:string;name:string;type:string;calculationType?:string;accountCode?:string}>(hr.payrollItems,[]).map(item=>row(item.name,item.type+" · "+String(item.calculationType||"مبلغ ثابت")+" · حساب "+String(item.accountCode||"غير محدد"),()=>updateObject("hr",hr,"payrollItems",asArray<{id:string;name:string;type:string;calculationType?:string;accountCode?:string}>(hr.payrollItems,[]).filter(x=>x.id!==item.id))))}{!asArray(hr.payrollItems,[]).length&&<p style={{color:"#7b8496",margin:0}}>لا توجد بنود رواتب مخصصة.</p>}<hr style={{border:0,borderTop:"1px solid #e1e6ef",width:"100%"}}/><h3>أنواع الإجازات</h3><button type="button" style={button} onClick={()=>{setNewLeaveTypeName("");setNewLeaveTypePay("بأجر كامل");setNewLeaveTypePercent("75");setHrQuickAddOpen("leaveType");}}>＋ إضافة نوع إجازة</button>{asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]).map(item=><div key={item.id} style={{display:"grid",gridTemplateColumns:"1fr 130px 100px auto",gap:8,alignItems:"center"}}><input style={input} value={item.name} onChange={e=>updateObject("hr",hr,"leaveTypes",asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]).map(x=>x.id===item.id?{...x,name:e.target.value}:x))}/><select style={input} value={item.pay} onChange={e=>updateObject("hr",hr,"leaveTypes",asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]).map(x=>x.id===item.id?{...x,pay:e.target.value,paidPercent:e.target.value==="بأجر كامل"?100:e.target.value==="بدون أجر"?0:x.paidPercent??75}:x))}><option>بأجر كامل</option><option>بأجر جزئي</option><option>بدون أجر</option></select><input style={input} type="number" min="0" max="100" disabled={item.pay!=="بأجر جزئي"} value={item.paidPercent??75} onChange={e=>updateObject("hr",hr,"leaveTypes",asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]).map(x=>x.id===item.id?{...x,paidPercent:Number(e.target.value)}:x))}/><button type="button" style={{...button,background:"#b42318"}} onClick={()=>updateObject("hr",hr,"leaveTypes",asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]).filter(x=>x.id!==item.id))}>حذف</button></div>)}<hr style={{border:0,borderTop:"1px solid #e1e6ef",width:"100%"}}/><h3>سياسات الإجازات</h3><button type="button" style={button} onClick={()=>{setNewLeavePolicyName("");setNewLeavePolicyDays("21");setNewLeavePolicyConsecutive("30");setHrQuickAddOpen("leavePolicy");}}>＋ إضافة سياسة إجازة</button>{asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]).map(item=><div key={item.id} style={{display:"grid",gridTemplateColumns:"1fr 100px 120px auto",gap:8,alignItems:"center"}}><input style={input} value={item.name} onChange={e=>updateObject("hr",hr,"leavePolicies",asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]).map(x=>x.id===item.id?{...x,name:e.target.value}:x))}/><input style={input} type="number" min="0" max="365" value={item.annualDays} onChange={e=>updateObject("hr",hr,"leavePolicies",asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]).map(x=>x.id===item.id?{...x,annualDays:Number(e.target.value)}:x))}/><input style={input} type="number" min="1" max="365" value={item.maxConsecutiveDays} onChange={e=>updateObject("hr",hr,"leavePolicies",asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]).map(x=>x.id===item.id?{...x,maxConsecutiveDays:Number(e.target.value)}:x))}/><button type="button" style={{...button,background:"#b42318"}} onClick={()=>updateObject("hr",hr,"leavePolicies",asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]).filter(x=>x.id!==item.id))}>حذف</button></div>)}<Field label="سياسة إجازات عامة (اختياري)"><textarea style={{...input,minHeight:90,resize:"vertical"}} value={String(hr.leavePolicy||"")} onChange={e=>updateObject("hr",hr,"leavePolicy",e.target.value)} placeholder="ملاحظات وسياسة الإجازات المعتمدة للمنشأة"/></Field></section>}
  {tab==="taxes"&&<section style={card}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h2>تعريف الضرائب</h2><button style={button} type="button" onClick={()=>setTaxModalOpen(true)}>＋ إضافة ضريبة</button></div>{taxes.map(t=><div key={t.id} style={{display:"grid",gridTemplateColumns:"1fr 110px 120px auto",gap:9,alignItems:"center"}}><input style={input} value={t.name} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,name:e.target.value}:x))}/><input style={input} type="number" min="0" max="100" value={t.rate} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,rate:Number(e.target.value)}:x))}/><label><input type="checkbox" checked={t.included} onChange={e=>patch("taxRates",taxes.map(x=>x.id===t.id?{...x,included:e.target.checked}:x))}/> شامل</label><button style={{...button,background:"#b42318"}} type="button" onClick={()=>patch("taxRates",taxes.filter(x=>x.id!==t.id))}>حذف</button></div>)}{!taxes.length&&<p style={{color:"#7b8496"}}>لا توجد ضرائب معرفة. أضف نسبة الضريبة وبيان ما إذا كانت شاملة.</p>}</section>}
  {tab==="payment_methods"&&<section style={card}>
   <h2>طرق الدفع وربط الحسابات</h2>
   
   <button type="button" style={button} onClick={()=>{setNewName("");setNewMethodTreasury("");setNewMethodFeeEnabled(false);setNewMethodFeeRate("0");setPaymentMethodModalOpen(true);}}>＋ إضافة طريقة دفع</button>
   {methods.map(m=><div key={m.id} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10,border:"1px solid #e1e6ef",borderRadius:10,padding:12,alignItems:"end"}}>
    <Field label="اسم طريقة الدفع"><input style={input} value={m.name} onChange={e=>patch("paymentMethods",methods.map(x=>x.id===m.id?{...x,name:e.target.value}:x))}/></Field>
    <Field label="نوع الحساب"><select style={input} value={m.accountType} onChange={e=>patch("paymentMethods",methods.map(x=>x.id===m.id?{...x,accountType:e.target.value,treasuryId:""}:x))}><option>الخزائن النقدية</option><option>الحسابات البنكية</option><option>محافظ إلكترونية</option></select></Field>
    <Field label="الخزينة الثابتة"><select style={input} value={m.treasuryId||""} onChange={e=>patch("paymentMethods",methods.map(x=>x.id===m.id?{...x,treasuryId:e.target.value}:x))}><option value="">غير محدد · اختيار عند الدفع</option>{treasuriesForPaymentCategory(m.accountType).map(t=><option key={t.id} value={t.id}>{t.name} · {(t.type==="bank"&&t.branchIds?.length?t.branchIds:[t.branchId]).map(id=>snapshot.branches.find(b=>b.id===id)?.n).filter(Boolean).join("، ")||"فرع غير محدد"}</option>)}</select></Field>
    <Field label="نسبة الرسوم %"><input style={input} type="number" min="0" max="100" step="0.01" value={String(m.feeRate??0)} disabled={!m.feeEnabled} onChange={e=>patch("paymentMethods",methods.map(x=>x.id===m.id?{...x,feeRate:Number(e.target.value)||0}:x))}/></Field>
    <Toggle label="تفعيل الرسوم" checked={Boolean(m.feeEnabled)} onChange={v=>patch("paymentMethods",methods.map(x=>x.id===m.id?{...x,feeEnabled:v}:x))}/>
    <button type="button" style={{...button,background:"#b42318"}} onClick={()=>patch("paymentMethods",methods.filter(x=>x.id!==m.id))}>حذف الطريقة</button>
   </div>)}
   {!methods.length&&<p style={{color:"#7b8496"}}>لا توجد طرق دفع معرفة بعد.</p>}
   
  </section>}
  {tab==="custom_fields"&&<section style={card}>
   <h2>مجموعات وحقول إضافية</h2>
   <p style={{margin:0,color:"#667085"}}>أنشئ مجموعة ثم أضف إليها حقولًا لكل نوع مستند أو بطاقة. تُحفظ القيم مع السجل، ويمكن استخدامها في البحث وقالب الطباعة.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:9}}>
    <Field label="اسم المجموعة"><input style={input} value={newGroup} onChange={e=>setNewGroup(e.target.value)} placeholder="مثال: تفاصيل السيارة"/></Field>
    <Field label="اسم الحقل"><input style={input} value={newName} onChange={e=>setNewName(e.target.value)} placeholder="مثال: رقم اللوحة"/></Field>
    <Field label="يظهر في"><select style={input} value={newCustomEntity} onChange={e=>setNewCustomEntity(e.target.value)}>
     {["فواتير المبيعات","عروض الأسعار","أوامر البيع","فواتير المشتريات","طلبات الشراء","أوامر الشراء","العملاء","الموردون","المنتجات"].map(entity=><option key={entity}>{entity}</option>)}<option>الموظفون</option>
    </select></Field>
    <Field label="نوع الحقل"><select style={input} value={newCustomType} onChange={e=>setNewCustomType(e.target.value)}>
     {["نص","نص طويل","رقم","تاريخ","مربع تحديد","قائمة اختيار","بريد إلكتروني"].map(type=><option key={type}>{type}</option>)}
    </select></Field>
    <Field label="موضع الحقل في النموذج"><select style={input} value={newCustomPosition} onChange={e=>setNewCustomPosition(e.target.value as "beforeLines"|"afterLines"|"end")}>
     <option value="beforeLines">قبل البنود</option><option value="afterLines">بعد البنود</option><option value="end">نهاية النموذج</option>
    </select></Field>
    {newCustomType==="قائمة اختيار"&&<Field label="خيارات القائمة (افصل بينها بفاصلة)"><input style={input} value={newCustomOptions} onChange={e=>setNewCustomOptions(e.target.value)} placeholder="تويوتا، نيسان، هيونداي"/></Field>}
   </div>
   <Toggle label="حقل مطلوب" checked={newCustomRequired} onChange={setNewCustomRequired}/>
   <button style={button} type="button" onClick={addCustomField}>+ إضافة حقل</button>
   {customFields.length?customFields.map(field=><div key={field.id} style={{display:"grid",gap:9,border:"1px solid #e1e6ef",borderRadius:10,padding:12}}>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8}}>
     <Field label="المجموعة"><input style={input} value={field.group} onChange={e=>updateCustomField(field.id,{group:e.target.value})}/></Field>
     <Field label="اسم الحقل"><input style={input} value={field.name} onChange={e=>updateCustomField(field.id,{name:e.target.value})}/></Field>
     <Field label="الكيان"><select style={input} value={field.entity} onChange={e=>updateCustomField(field.id,{entity:e.target.value})}>{["فواتير المبيعات","عروض الأسعار","أوامر البيع","فواتير المشتريات","طلبات الشراء","أوامر الشراء","العملاء","الموردون","المنتجات"].map(entity=><option key={entity}>{entity}</option>)}<option>الموظفون</option></select></Field>
     <Field label="النوع"><select style={input} value={field.type} onChange={e=>updateCustomField(field.id,{type:e.target.value})}>{["نص","نص طويل","رقم","تاريخ","مربع تحديد","قائمة اختيار","بريد إلكتروني"].map(type=><option key={type}>{type}</option>)}</select></Field>
     <Field label="موضع الحقل"><select style={input} value={field.position||"end"} onChange={e=>updateCustomField(field.id,{position:e.target.value as "beforeLines"|"afterLines"|"end"})}><option value="beforeLines">قبل البنود</option><option value="afterLines">بعد البنود</option><option value="end">نهاية النموذج</option></select></Field>
     <Field label="مفتاح القالب"><input style={{...input,direction:"ltr"}} value={field.key||field.id} onChange={e=>updateCustomField(field.id,{key:e.target.value.trim().toLowerCase().replace(/[^a-z0-9_]/g,"")})}/></Field>
    </div>
    {field.type==="قائمة اختيار"&&<Field label="خيارات القائمة (افصل بينها بفاصلة)"><input style={input} value={(field.options||[]).join("، ")} onChange={e=>updateCustomField(field.id,{options:e.target.value.split(/[,،]/).map(value=>value.trim()).filter(Boolean)})}/></Field>}
    <Toggle label="حقل مطلوب" checked={Boolean(field.required)} onChange={value=>updateCustomField(field.id,{required:value})}/>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
     <code dir="ltr" style={{fontSize:12,background:"#f5f6fa",padding:"5px 8px",borderRadius:6}}>{String.fromCharCode(123,123)+"invoice.custom_fields."+(field.key||field.id)+String.fromCharCode(125,125)}</code>
     <button type="button" style={{...button,background:"#b42318"}} onClick={()=>patch("customFields",customFields.filter(item=>item.id!==field.id))}>حذف الحقل</button>
    </div>
   </div>):<p style={{color:"#7b8496"}}>لا توجد حقول إضافية معرفة بعد.</p>}
  </section>}
  {tab==="coding"&&<section style={card}>
    <h2>تكويد المستندات</h2>
    <p style={{margin:0,color:"#667085",lineHeight:1.8}}>يُنشأ رقم المستند من البادئة والسنة ورمز الفرع والقيم الثابتة ثم التسلسل. يبدأ كل فرع من تسلسله المحفوظ بصورة مستقلة.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12}}>
     <Field label="البادئة"><input style={input} value={String(coding.prefix)} onChange={e=>updateObject("coding",coding,"prefix",e.target.value.replace(/[^A-Za-z0-9_-]/g,"").slice(0,16))}/></Field>
     <Field label="الفاصل"><select style={input} value={String(coding.separator||"-")} onChange={e=>updateObject("coding",coding,"separator",e.target.value)}><option value="-">شرطة (-)</option><option value="/">شرطة مائلة (/)</option><option value="_">شرطة سفلية (_)</option></select></Field>
     <Field label="طول التسلسل"><input style={input} type="number" min="1" max="10" value={Number(coding.length)} onChange={e=>updateObject("coding",coding,"length",Math.min(10,Math.max(1,Number(e.target.value)||1)))}/></Field>
     <Field label="قيم ثابتة إضافية"><input style={input} value={asArray<string>(coding.fixedValues,[]).join("، ")} placeholder="مثال: فرع، مبيعات" onChange={e=>updateObject("coding",coding,"fixedValues",e.target.value.split(/[,،]/).map(value=>value.trim()).filter(Boolean).slice(0,5))}/></Field>
    </div>
    <div style={{display:"grid",gap:10}}>
     <b>بداية التسلسل لكل فرع</b>
     {branches.map(branch=><div key={branch.id} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(120px,180px)",gap:10,alignItems:"center",padding:"9px 0",borderBottom:"1px solid #edf0f5"}}>
      <div><b>{branch.n}</b><small style={{display:"block",color:"#667085"}}>رمز الفرع: {branch.key||branch.id}</small></div>
      <Field label="التسلسل الحالي"><input style={input} type="number" min="1" value={Number(asRecord(coding.branchSequences)[branch.id]??coding.sequence??1)} onChange={e=>updateObject("coding",coding,"branchSequences",{...asRecord(coding.branchSequences),[branch.id]:Math.max(1,Math.trunc(Number(e.target.value)||1))})}/></Field>
     </div>)}
     {!branches.length&&<p>لا توجد فروع نشطة لضبط تسلسلها.</p>}
    </div>
    <div style={{background:"#f5f6fa",padding:13,borderRadius:8}}>
     مثال الرقم التالي: <b dir="ltr">{[String(coding.prefix||"INV"),String(new Date().getFullYear()).slice(-2),String(branches[0]?.key||"1"),...asArray<string>(coding.fixedValues,[])].join(String(coding.separator||"-"))+String(coding.separator||"-")+String(Math.max(1,Number(asRecord(coding.branchSequences)[branches[0]?.id||""]??coding.sequence)||1)).padStart(Math.min(10,Math.max(1,Number(coding.length)||6)),"0")}</b>
     <small style={{display:"block",marginTop:6,color:"#667085"}}>تُطبق الصيغة حاليًا على فواتير المبيعات والمشتريات والمرتجعات ونقاط البيع. لا تُطبّق تلقائيًا على طلبات الشراء والسندات والمنتجات والعملاء والموردين والتحويلات؛ لكل نوع منها يلزم ربط مستقل قبل تفعيل التكويد عليه. لكل فرع عدّاد مستقل.</small>
    </div>
   </section>}
  {tab==="printer"&&<section style={card}><h2>إعدادات الطابعة</h2><DesktopPrinterSettings posDevices={posDevices.map(device=>({id:String(device.id),name:String(device.name||"جهاز نقاط البيع"),active:device.active!==false}))}/></section>}
  {posDeviceModalOpen && <ErpModal title="إضافة جهاز نقاط البيع" description="اربط الجهاز بفرع وصندوق نقدي مستقل، ثم اختر طريقة إدارة درج النقدية." onClose={()=>setPosDeviceModalOpen(false)}>
   <div style={{display:"grid",gap:12}}>
    <Field label="اسم الجهاز"><input style={input} value={newPosDeviceName} onChange={e=>setNewPosDeviceName(e.target.value)} placeholder="جهاز نقاط بيع الفرع الرئيسي"/></Field>
    <Field label="الفرع"><select style={input} value={newPosDeviceBranch} onChange={e=>{setNewPosDeviceBranch(e.target.value);setNewPosDeviceTreasury("");}}>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></Field>
    <Field label="صندوق نقاط البيع"><select style={input} value={newPosDeviceTreasury} onChange={e=>setNewPosDeviceTreasury(e.target.value)}><option value="">اختر الصندوق</option>{posDeviceTreasuries.filter(t=>t.branchId===newPosDeviceBranch).map(t=><option key={t.id} value={t.id}>{t.name} · {t.code}</option>)}</select></Field>
    <Field label="نمط الجهاز"><select style={input} value={newPosDeviceMode} onChange={e=>setNewPosDeviceMode(e.target.value as "custody"|"drawer")}><option value="custody">Custody · عهدة موظف</option><option value="drawer">Drawer · درج نقدي يرحّل رصيده للجلسة التالية</option></select></Field>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setPosDeviceModalOpen(false)}>إلغاء</button><button type="button" style={button} disabled={!newPosDeviceName.trim()||!newPosDeviceTreasury} onClick={addPosDevice}>حفظ الجهاز</button></div>
   </div>
  </ErpModal>}
  {productListModalOpen && <ErpModal title="إضافة قائمة منتجات" onClose={()=>setProductListModalOpen(false)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم القائمة"><input style={input} autoFocus value={newProductList} onChange={e=>setNewProductList(e.target.value)} placeholder="اسم قائمة المنتجات"/></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setProductListModalOpen(false)}>إلغاء</button><button type="button" style={button} onClick={()=>{const name=newProductList.trim();if(!name)return;if(productLists.some(x=>x.toLowerCase()===name.toLowerCase())){setNotice("قائمة المنتجات موجودة بالفعل.");return;}setProductLists(old=>[...old,name]);setNewProductList("");setProductListModalOpen(false);}}>حفظ القائمة</button></div></div>
  </ErpModal>}
  {partnerListModalOpen && <ErpModal title="إضافة قائمة عملاء وموردين" onClose={()=>setPartnerListModalOpen(false)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم القائمة"><input style={input} autoFocus value={newPartnerList} onChange={e=>setNewPartnerList(e.target.value)} placeholder="اسم القائمة"/></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setPartnerListModalOpen(false)}>إلغاء</button><button type="button" style={button} onClick={()=>{const name=newPartnerList.trim();if(!name)return;if(partnerLists.some(x=>x.toLowerCase()===name.toLowerCase())){setNotice("قائمة العملاء والموردين موجودة بالفعل.");return;}setPartnerLists(old=>[...old,name]);setNewPartnerList("");setPartnerListModalOpen(false);}}>حفظ القائمة</button></div></div>
  </ErpModal>}
  {expenseCategoryModalOpen && <ErpModal title="إضافة بند مصروف" description="اربط بند المصروف بحساب محاسبي وضريبة افتراضية عند الحاجة." onClose={()=>setExpenseCategoryModalOpen(false)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم بند المصروف"><input style={input} autoFocus value={newName} onChange={e=>setNewName(e.target.value)} placeholder="اسم بند المصروف"/></Field><Field label="الحساب الافتراضي للبند"><select style={input} value={newExpenseAccount} onChange={e=>setNewExpenseAccount(e.target.value)}><option value="">بدون ربط حساب</option>{snapshot.financeAccounts.map(a=><option key={a.code} value={a.code}>{a.code} - {a.name}</option>)}</select></Field><Field label="الضريبة الافتراضية"><select style={input} value={newExpenseTaxId} onChange={e=>setNewExpenseTaxId(e.target.value)}><option value="">بدون ضريبة</option>{taxes.map(t=><option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}</select></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setExpenseCategoryModalOpen(false)}>إلغاء</button><button type="button" style={button} onClick={()=>{if(!newName.trim())return;addTextItem("expenseCategories",expenses,newName,{account:newExpenseAccount,taxId:newExpenseTaxId});setNewExpenseTaxId("");setExpenseCategoryModalOpen(false);}}>حفظ البند</button></div></div>
  </ErpModal>}
  {taxModalOpen && <ErpModal title="إضافة ضريبة" onClose={()=>setTaxModalOpen(false)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم الضريبة"><input style={input} autoFocus value={newTaxName} onChange={e=>setNewTaxName(e.target.value)}/></Field><Field label="النسبة %"><input style={input} type="number" min="0" max="100" step="0.01" value={newTaxRate} onChange={e=>setNewTaxRate(e.target.value)}/></Field><Toggle label="الضريبة شاملة السعر" checked={newTaxIncluded} onChange={setNewTaxIncluded}/><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setTaxModalOpen(false)}>إلغاء</button><button type="button" style={button} onClick={addTax}>حفظ الضريبة</button></div></div>
  </ErpModal>}
  {paymentMethodModalOpen && <ErpModal title="إضافة طريقة دفع" description="يمكن ربط طريقة الدفع بحساب ثابت أو ترك اختيار الحساب للمستخدم وقت الدفع." onClose={()=>setPaymentMethodModalOpen(false)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم طريقة الدفع"><input style={input} autoFocus value={newName} onChange={e=>setNewName(e.target.value)} placeholder="مثال: تحويل بنكي"/></Field><Field label="نوع الحساب"><select style={input} value={newMethodAccount} onChange={e=>{setNewMethodAccount(e.target.value);setNewMethodTreasury("");}}><option>الخزائن النقدية</option><option>الحسابات البنكية</option><option>محافظ إلكترونية</option></select></Field><Field label="الحساب الثابت (اختياري)"><select style={input} value={newMethodTreasury} onChange={e=>setNewMethodTreasury(e.target.value)}><option value="">غير محدد · اختيار الحساب عند الدفع</option>{treasuriesForPaymentCategory(newMethodAccount).map(t=><option key={t.id} value={t.id}>{t.name} · {(t.type==="bank"&&t.branchIds?.length?t.branchIds:[t.branchId]).map(id=>snapshot.branches.find(b=>b.id===id)?.n).filter(Boolean).join("، ")||"فرع غير محدد"}</option>)}</select></Field><Field label="نسبة رسوم الوسيلة %"><input style={input} type="number" min="0" max="100" step="0.01" value={newMethodFeeRate} onChange={e=>setNewMethodFeeRate(e.target.value)} disabled={!newMethodFeeEnabled}/></Field><Toggle label="تفعيل رسوم طريقة الدفع" checked={newMethodFeeEnabled} onChange={setNewMethodFeeEnabled}/><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setPaymentMethodModalOpen(false)}>إلغاء</button><button type="button" style={button} disabled={!newName.trim()||!Number.isFinite(Number(newMethodFeeRate))||Number(newMethodFeeRate)<0||Number(newMethodFeeRate)>100} onClick={()=>{if(!newName.trim())return;patch("paymentMethods",[...methods,{id:makeId(),name:newName.trim(),accountType:newMethodAccount,treasuryId:newMethodTreasury,feeEnabled:newMethodFeeEnabled,feeRate:newMethodFeeEnabled?Number(newMethodFeeRate):0}]);setNewName("");setNewMethodTreasury("");setNewMethodFeeEnabled(false);setNewMethodFeeRate("0");setPaymentMethodModalOpen(false);}}>حفظ طريقة الدفع</button></div></div>
  </ErpModal>}
  {hrQuickAddOpen==="departments" && <ErpModal title="إضافة أقسام الموظفين" description="اختر قسمًا واحدًا أو أكثر من مجموعات صفحات النظام." onClose={()=>setHrQuickAddOpen(null)} wide>
   <div style={{display:"grid",gap:12}}><div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button type="button" style={button} onClick={()=>setSelectedDepartmentGroups(availableDepartmentGroups)}>تحديد الكل</button><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setSelectedDepartmentGroups([])}>إلغاء التحديد</button></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8}}>{availableDepartmentGroups.map(group=><label key={group} style={{display:"flex",alignItems:"center",gap:8,padding:"9px 10px",border:"1px solid #e1e6ef",borderRadius:8,cursor:"pointer"}}><input type="checkbox" checked={selectedDepartmentGroups.includes(group)} onChange={e=>setSelectedDepartmentGroups(current=>e.target.checked?[...current,group]:current.filter(item=>item!==group))}/><span>{group}</span></label>)}</div><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setHrQuickAddOpen(null)}>إلغاء</button><button type="button" style={button} disabled={!selectedDepartmentGroups.length} onClick={()=>{addDepartmentGroups();setHrQuickAddOpen(null);}}>إضافة الأقسام المحددة</button></div></div>
  </ErpModal>}
  {hrQuickAddOpen==="payrollItem" && <ErpModal title="إضافة بند راتب" onClose={()=>setHrQuickAddOpen(null)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم بند الراتب"><input style={input} value={newPayrollItemName} onChange={e=>setNewPayrollItemName(e.target.value)} placeholder="اسم بند الراتب"/></Field><Field label="النوع"><select style={input} value={newPayrollItemType} onChange={e=>{setNewPayrollItemType(e.target.value);setNewPayrollItemAccount(e.target.value==="استقطاع"?"2104":"5102");}}><option>استحقاق</option><option>استقطاع</option></select></Field><Field label="طريقة الاحتساب"><select style={input} value={newPayrollItemCalculation} onChange={e=>setNewPayrollItemCalculation(e.target.value)}><option>مبلغ ثابت</option><option>نسبة من الأساسي</option></select></Field><Field label="الحساب المحاسبي"><select style={input} value={newPayrollItemAccount} onChange={e=>setNewPayrollItemAccount(e.target.value)}><option value="5102">مصروف الرواتب (5102)</option><option value="2104">استقطاعات رواتب مستحقة (2104)</option>{snapshot.financeAccounts.filter(account=>account.active).map(account=><option key={account.code} value={account.code}>{account.name} ({account.code})</option>)}</select></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setHrQuickAddOpen(null)}>إلغاء</button><button type="button" style={button} onClick={()=>{if(!newPayrollItemName.trim())return;updateObject("hr",hr,"payrollItems",[...asArray<{id:string;name:string;type:string;calculationType?:string;accountCode?:string}>(hr.payrollItems,[]),{id:makeId(),name:newPayrollItemName.trim(),type:newPayrollItemType,calculationType:newPayrollItemCalculation,accountCode:newPayrollItemAccount}]);setNewPayrollItemName("");setHrQuickAddOpen(null);}}>حفظ البند</button></div></div>
  </ErpModal>}
  {hrQuickAddOpen==="leaveType" && <ErpModal title="إضافة نوع إجازة" onClose={()=>setHrQuickAddOpen(null)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم نوع الإجازة"><input style={input} value={newLeaveTypeName} onChange={e=>setNewLeaveTypeName(e.target.value)}/></Field><Field label="سياسة الأجر"><select style={input} value={newLeaveTypePay} onChange={e=>setNewLeaveTypePay(e.target.value)}><option>بأجر كامل</option><option>بأجر جزئي</option><option>بدون أجر</option></select></Field><Field label="نسبة الأجر المدفوع %"><input style={input} type="number" min="0" max="100" value={newLeaveTypePercent} disabled={newLeaveTypePay!=="بأجر جزئي"} onChange={e=>setNewLeaveTypePercent(e.target.value)}/></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setHrQuickAddOpen(null)}>إلغاء</button><button type="button" style={button} onClick={()=>{if(!newLeaveTypeName.trim())return;updateObject("hr",hr,"leaveTypes",[...asArray<{id:string;name:string;pay:string;paidPercent?:number}>(hr.leaveTypes,[]),{id:makeId(),name:newLeaveTypeName.trim(),pay:newLeaveTypePay,paidPercent:newLeaveTypePay==="بأجر كامل"?100:newLeaveTypePay==="بدون أجر"?0:Number(newLeaveTypePercent)}]);setNewLeaveTypeName("");setHrQuickAddOpen(null);}}>حفظ نوع الإجازة</button></div></div>
  </ErpModal>}
  {hrQuickAddOpen==="leavePolicy" && <ErpModal title="إضافة سياسة إجازة" onClose={()=>setHrQuickAddOpen(null)}>
   <div style={{display:"grid",gap:12}}><Field label="اسم السياسة"><input style={input} value={newLeavePolicyName} onChange={e=>setNewLeavePolicyName(e.target.value)}/></Field><Field label="الأيام السنوية"><input style={input} type="number" min="0" max="365" value={newLeavePolicyDays} onChange={e=>setNewLeavePolicyDays(e.target.value)}/></Field><Field label="أقصى أيام متتالية"><input style={input} type="number" min="1" max="365" value={newLeavePolicyConsecutive} onChange={e=>setNewLeavePolicyConsecutive(e.target.value)}/></Field><div style={{display:"flex",gap:8}}><button type="button" style={{...button,background:"#eef0f6",color:"#475467"}} onClick={()=>setHrQuickAddOpen(null)}>إلغاء</button><button type="button" style={button} onClick={()=>{if(!newLeavePolicyName.trim())return;updateObject("hr",hr,"leavePolicies",[...asArray<{id:string;name:string;annualDays:number;maxConsecutiveDays:number;prorate:boolean}>(hr.leavePolicies,[]),{id:makeId(),name:newLeavePolicyName.trim(),annualDays:Number(newLeavePolicyDays),maxConsecutiveDays:Number(newLeavePolicyConsecutive),prorate:true}]);setNewLeavePolicyName("");setHrQuickAddOpen(null);}}>حفظ السياسة</button></div></div>
  </ErpModal>}

  <div style={{display:"flex",justifyContent:"flex-start"}}><button type="button" disabled={busy} style={{...button,opacity:busy ? 0.65 : 1}} onClick={()=>save()}>{busy?"جارٍ الحفظ…":"حفظ الإعدادات"}</button></div>
 </div>;
}
