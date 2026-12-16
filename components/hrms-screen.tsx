"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import { hasModulePermission, type AccessContext } from "@/lib/access-control";
import type { AuthSession } from "@/lib/local-db";
import type { ShopSnapshot, HRMSRecord } from "@/lib/shop-data";

type Row = HRMSRecord;
type HRData = { employees:Row[]; attendance:Row[]; leaves:Row[]; payroll:Row[]; loans:Row[]; shifts:Row[]; rewards:Row[]; applicants:Row[]; evaluations:Row[]; contracts:Row[]; [key:string]:Row[] };
const empty:HRData={employees:[],attendance:[],leaves:[],payroll:[],loans:[],shifts:[],rewards:[],applicants:[],evaluations:[],contracts:[]};
const tabs=["لوحة HRMS","الموظفون","العقود","الحضور والانصراف","الإجازات","المرتبات","السلف والقروض","الورديات","الجزاءات والمكافآت","التوظيف","التقييمات","التقارير"];
const configs:Record<string,{kind:string;title:string;fields:Array<[string,string,string?]>;columns:Array<[string,string]>;status?:string[]}>={
 "الموظفون":{kind:"employees",title:"تسجيل موظف جديد",fields:[["code","كود الموظف"],["username","اسم المستخدم المرتبط بالحساب"],["name","اسم الموظف"],["nationalId","رقم الهوية"],["phone","الهاتف"],["email","البريد الإلكتروني","email"],["department","القسم"],["jobTitle","المسمى الوظيفي"],["hireDate","تاريخ التعيين","date"],["contractType","نوع العقد"],["contractEnd","نهاية العقد","date"],["basicSalary","الراتب الأساسي","number"],["shiftId","معرّف الوردية"],["branchId","الفرع","branch"]],columns:[["code","الكود"],["name","الموظف"],["department","القسم"],["jobTitle","الوظيفة"],["phone","الهاتف"],["basicSalary","الراتب الأساسي"]]},
 "العقود":{kind:"contracts",title:"إضافة عقد موظف",fields:[["branchId","الفرع","branch"],["department","القسم"],["jobTitle","المسمى الوظيفي"],["leavePolicy","سياسة الإجازات"],["description","وصف العقد"],["startDate","تاريخ البداية","date"],["durationMonths","مدة العقد بالشهور","number"],["endDate","تاريخ الانتهاء","date"],["autoRenew","التجديد التلقائي"] ,["basicSalary","الراتب الأساسي","number"],["allowances","الاستحقاقات","number"],["deductions","الاستقطاعات","number"],["notes","ملاحظات"]],columns:[["employeeId","الموظف"],["branchId","الفرع"],["department","القسم"],["jobTitle","المسمى الوظيفي"],["startDate","البداية"],["endDate","النهاية"],["basicSalary","الراتب"],["status","الحالة"]]},
 "الحضور والانصراف":{kind:"attendance",title:"تسجيل الحضور والانصراف",fields:[["date","التاريخ","date"],["checkIn","وقت الحضور","time"],["checkOut","وقت الانصراف","time"],["lateMinutes","دقائق التأخير","number"],["status","الحالة"]],columns:[["employeeId","الموظف"],["date","التاريخ"],["checkIn","الحضور"],["checkOut","الانصراف"],["lateMinutes","التأخير"],["status","الحالة"]]},
 "الإجازات":{kind:"leaves",title:"طلب إجازة",fields:[["type","نوع الإجازة"],["from","من","date"],["to","إلى","date"],["days","عدد الأيام","number"],["reason","السبب"]],columns:[["employeeId","الموظف"],["type","النوع"],["from","من"],["to","إلى"],["days","الأيام"],["status","الحالة"]],status:["معتمد","مرفوض"]},
 "المرتبات":{kind:"payroll",title:"إنشاء مسير راتب",fields:[["month","الشهر","month"],["basic","الراتب الأساسي","number"],["allowances","البدلات","number"],["deductions","الخصومات","number"]],columns:[["employeeId","الموظف"],["month","الشهر"],["basic","الأساسي"],["allowances","البدلات"],["deductions","الخصومات"],["net","الصافي"],["status","الحالة"]],status:["معتمد","مرفوض"]},
 "السلف والقروض":{kind:"loans",title:"طلب سلفة أو قرض",fields:[["amount","قيمة السلفة","number"],["installments","عدد الأقساط","number"],["date","التاريخ","date"],["reason","السبب"]],columns:[["employeeId","الموظف"],["amount","القيمة"],["paid","المسدد"],["remaining","المتبقي"],["installments","الأقساط"],["monthly","القسط الشهري"],["status","الحالة"]],status:["معتمد","مرفوض"]},
 "الورديات":{kind:"shifts",title:"إضافة وردية",fields:[["name","اسم الوردية"],["start","بداية الوردية","time"],["end","نهاية الوردية","time"],["graceMinutes","سماح التأخير بالدقائق","number"],["days","أيام العمل (افصل بفاصلة)"]],columns:[["name","الوردية"],["start","من"],["end","إلى"],["graceMinutes","السماح"],["days","الأيام"]]},
 "الجزاءات والمكافآت":{kind:"rewards",title:"تسجيل جزاء أو مكافأة",fields:[["kind","النوع"],["amount","القيمة","number"],["date","التاريخ","date"],["reason","السبب"]],columns:[["employeeId","الموظف"],["kind","النوع"],["amount","القيمة"],["date","التاريخ"],["reason","السبب"]]},
 "التوظيف":{kind:"applicants",title:"إضافة متقدم وظيفة",fields:[["name","اسم المتقدم"],["phone","الهاتف"],["email","البريد الإلكتروني","email"],["jobTitle","الوظيفة"],["interviewDate","موعد المقابلة","date"],["notes","ملاحظات"]],columns:[["name","المتقدم"],["phone","الهاتف"],["jobTitle","الوظيفة"],["interviewDate","المقابلة"],["stage","المرحلة"]],status:["مقابلة","مقبول","مرفوض","تم التعيين"]},
 "التقييمات":{kind:"evaluations",title:"تقييم أداء موظف",fields:[["date","تاريخ التقييم","date"],["score","الدرجة من 100","number"],["evaluator","المقيّم"],["notes","ملاحظات"]],columns:[["employeeId","الموظف"],["date","التاريخ"],["score","الدرجة"],["evaluator","المقيّم"],["notes","ملاحظات"]]}
};
const today=()=>new Date().toLocaleDateString("en-CA");
const makeId=()=>typeof crypto!=="undefined"&&"randomUUID"in crypto?crypto.randomUUID():"hr-"+Date.now()+"-"+Math.random().toString(16).slice(2);
const money=(n:number)=>Number(n||0).toLocaleString("ar-EG",{maximumFractionDigits:2})+" ج.م";
export default function HrmsScreen({snapshot,onCommit,userRole,username,authSession}:{snapshot:ShopSnapshot;onCommit:(type:string,payload:Record<string,unknown>)=>Promise<void>;userRole:string;username:string;authSession?:AuthSession}) {
 const hr=(snapshot.hrms||empty) as HRData;
 const [tab,setTab]=useState(tabs[0]); const [form,setForm]=useState<Record<string,string>>({});
 const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false);
 const [payoutAccount,setPayoutAccount]=useState("0");
 const [repaymentAmounts,setRepaymentAmounts]=useState<Record<string,string>>({});
 const role=String(userRole||"").toLowerCase();
 const privilegedRole=["owner","admin"].includes(role) && (!authSession?.localUser || Boolean(authSession.remoteStaff) || (Boolean(authSession.deviceOwner) && !Boolean(authSession.remoteStaff)));
 const access:AccessContext={privileged:privilegedRole,roleName:userRole,branchId:String(authSession?.user.branchId || (privilegedRole ? "*" : ""))};
 const canViewData=hasModulePermission(snapshot,access,"الموارد البشرية","view");
 const canAddData=hasModulePermission(snapshot,access,"الموارد البشرية","add");
 const canEditData=hasModulePermission(snapshot,access,"الموارد البشرية","edit");
 const isEmployee=role==="موظف"||role==="employee";
 const allowedTabs=!canViewData?[]:(isEmployee?["لوحة HRMS","الحضور والانصراف","الإجازات","المرتبات","التقييمات"]:role==="المحاسبة"||role==="accounting"?["لوحة HRMS","المرتبات","السلف والقروض","التقارير"]:role==="المدير"||role==="manager"?["لوحة HRMS","التقييمات","التقارير"]:role==="مدير الموارد البشرية"||role==="hr"||role==="hr_manager"||role==="admin"||role==="مدير النظام"?tabs:[]);
 const ownEmployee=hr.employees.find(e=>String(e.username||"").toLowerCase()===String(username||"").toLowerCase());
 const visibleRows=(kind:string)=>{const all=rows(kind);return isEmployee?all.filter(r=>r.employeeId===ownEmployee?.id||kind==="employees"&&r.id===ownEmployee?.id):all;};
 const rows=(kind:string):Row[]=>hr[kind]||[];
 const employeeName=(id:string)=>hr.employees.find(e=>e.id===id)?.name||"—";
 const set=(key:string,value:string)=>setForm(p=>({...p,[key]:value}));
 const commit=async(kind:string,record:Row)=>{setBusy(true);setMessage("");try{await onCommit("hrms.save",{kind,record});setForm({});setMessage("تم الحفظ محليًا وسيتم مزامنته تلقائيًا.");}catch(e){setMessage(getUserFacingError(e, "تعذر الحفظ."));}finally{setBusy(false);}};
 const changeStatus=async(kind:string,recordId:string,status:string)=>{setBusy(true);try{await onCommit("hrms.status",{kind,recordId,status,account:Number(payoutAccount)});setMessage("تم تحديث الحالة وحفظ أثرها المالي والمحاسبي.");}catch(e){setMessage(getUserFacingError(e, "تعذر تحديث الحالة."));}finally{setBusy(false);}};
 const repayLoan=async(record:Row)=>{const amount=Number(repaymentAmounts[record.id]||record.monthly||0);if(!Number.isFinite(amount)||amount<=0){setMessage("أدخل قيمة قسط صحيحة أكبر من صفر.");return;}setBusy(true);try{await onCommit("hrms.loan.repayment",{loanId:record.id,amount,account:Number(payoutAccount)});setRepaymentAmounts(current=>({...current,[record.id]:""}));setMessage("تم تسجيل تحصيل القسط وتحديث الخزينة والقيد المحاسبي.");}catch(e){setMessage(getUserFacingError(e, "تعذر تسجيل سداد القسط."));}finally{setBusy(false);}};
 const punchAttendance=async(action:"in"|"out")=>{
  const employeeId=isEmployee?ownEmployee?.id:form.employeeId;
  if(!employeeId){setMessage("اختر الموظف أولًا.");return;}
  const date=today();
  const now=new Date();
  const time=String(now.getHours()).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0");
  const existing=hr.attendance.find(a=>a.employeeId===employeeId&&a.date===date);
  if(action==="in"&&existing?.checkIn){setMessage("تم تسجيل الحضور لهذا الموظف اليوم بالفعل.");return;}
  if(action==="out"&&!existing?.checkIn){setMessage("يجب تسجيل الحضور أولًا قبل الانصراف.");return;}
  if(action==="out"&&existing?.checkOut){setMessage("تم تسجيل الانصراف لهذا الموظف اليوم بالفعل.");return;}
  let lateMinutes=Number(existing?.lateMinutes||0);
  if(action==="in"){
   const employee=hr.employees.find(e=>e.id===employeeId);
   const shift=hr.shifts.find(item=>String(item.id||"")===String(employee?.shiftId||"")||String(item.name||"")===String(employee?.shiftId||""))||(hr.shifts.length===1?hr.shifts[0]:undefined);
   if(shift?.start){
    const [sh,sm]=String(shift.start).split(":").map(Number);
    const [nh,nm]=time.split(":").map(Number);
    const late=(nh*60+nm)-(sh*60+sm)-Number(shift.graceMinutes||0);
    lateMinutes=Math.max(0,late);
   }
  }
  const record:Row={...(existing||{}),id:existing?.id||makeId(),employeeId,date,checkIn:action==="in"?time:String(existing?.checkIn||""),checkOut:action==="out"?time:String(existing?.checkOut||""),lateMinutes,status:action==="in"?"حاضر":"انصرف"};
  await commit("attendance",record);
 };
 const submit=(fn:()=>void)=>(e:FormEvent)=>{e.preventDefault();fn();};
 const input=(key:string,label:string,type="text")=><label className="erp-field" key={key}><span>{label}</span>{type==="branch"?<select value={form[key]||snapshot.branches.find(b=>b.primary&&!b.off)?.id||snapshot.branches.find(b=>!b.off)?.id||""} required onChange={e=>set(key,e.target.value)}>{snapshot.branches.filter(b=>!b.off).map(branch=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</select>:<input type={type} value={form[key]||""} required onChange={e=>set(key,e.target.value)}/>}</label>;
 const selectEmployee=isEmployee?null:<label className="erp-field"><span>الموظف</span><select required value={form.employeeId||""} onChange={e=>set("employeeId",e.target.value)}><option value="">اختر الموظف</option>{hr.employees.map(e=><option key={e.id} value={e.id}>{e.code} — {e.name}</option>)}</select></label>;
 const table=(columns:Array<[string,string]>,data:Row[],kind:string):ReactNode=><div className="erp-table-wrap"><table className="erp-table"><thead><tr>{columns.map(([,label])=><th key={label}>{label}</th>)}{configs[tab]?.status&&canEditData&&<th>الإجراء</th>}</tr></thead><tbody>{data.length?data.map(r=><tr key={r.id}>{columns.map(([key])=><td key={key}>{key==="employeeId"?employeeName(String(r[key]||"")):key==="basic"||key==="allowances"||key==="deductions"||key==="net"||key==="amount"||key==="paid"||key==="remaining"||key==="monthly"?money(Number(r[key]||0)):Array.isArray(r[key])?r[key].join("، "):String(r[key]??"—")}</td>)}{configs[tab]?.status&&canEditData&&!isEmployee&&<td>{r.status==="معتمد"&&(kind==="payroll"||kind==="loans")?<div style={{display:"grid",gap:6}}><select aria-label="حساب الصرف" value={payoutAccount} onChange={event=>setPayoutAccount(event.target.value)}><option value="0">الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option></select><button type="button" className="erp-action primary" disabled={busy} onClick={()=>void changeStatus(kind,r.id,"تم الصرف")}>صرف من الحساب</button></div>:kind==="loans"&&r.status==="تم الصرف"&&Number(r.remaining??Math.max(0,Number(r.amount||0)-Number(r.paid||0)))>0?<div style={{display:"grid",gap:6}}><input aria-label="قيمة القسط" type="number" min="0.01" max={Number(r.remaining??0)} step="0.01" value={repaymentAmounts[r.id]??String(r.monthly||"")} onChange={event=>setRepaymentAmounts(current=>({...current,[r.id]:event.target.value}))}/><select aria-label="حساب تحصيل القسط" value={payoutAccount} onChange={event=>setPayoutAccount(event.target.value)}><option value="0">الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option></select><button type="button" className="erp-action primary" disabled={busy} onClick={()=>void repayLoan(r)}>تسجيل سداد القسط</button></div>:kind==="loans"&&r.status==="مسدد بالكامل"?<span>مسدد بالكامل</span>:((kind==="leaves"&&["معتمد","مرفوض"].includes(String(r.status||"")))||(kind==="payroll"&&["مرفوض","تم الصرف"].includes(String(r.status||"")))||(kind==="loans"&&r.status==="مرفوض"))?<span>{r.status}</span>:configs[tab].status!.map(s=><button key={s} type="button" className="erp-action secondary" disabled={busy||r.status===s} onClick={()=>void changeStatus(kind,r.id,s)}>{s}</button>)}</td>}</tr>):<tr><td className="erp-empty" colSpan={columns.length+1}>لا توجد بيانات مسجلة.</td></tr>}</tbody></table></div>;
 const config=configs[tab];
 if(!canViewData||!allowedTabs.includes(tab)) return <div className="erp-workspace"><h1>ليس لديك صلاحية لعرض هذا القسم.</h1></div>;
 const saveForm=()=>{
  if(!config)return;
  const kind=config.kind;const record:Row={...form,id:makeId(),status:kind==="employees"?"نشط":kind==="leaves"||kind==="loans"?"معلق":kind==="payroll"?"مسودة":kind==="applicants"?"متقدم جديد":undefined};
  if(isEmployee&&ownEmployee)record.employeeId=ownEmployee.id;
  if(kind==="employees"){record.code=record.code||"EMP-"+String(hr.employees.length+1).padStart(4,"0");record.branchId=String(record.branchId||snapshot.branches.find(b=>b.primary&&!b.off)?.id||snapshot.branches.find(b=>!b.off)?.id||"");if(!record.branchId){setMessage("اختر فرعًا نشطًا للموظف.");return;}record.basicSalary=Number(record.basicSalary||0);record.hireDate=record.hireDate||today();}
  if(["attendance","leaves","payroll","loans","rewards","evaluations","contracts"].includes(kind)&&!record.employeeId){setMessage("اختر الموظف أولًا.");return;}
  if(kind==="attendance"){record.date=record.date||today();record.lateMinutes=Number(record.lateMinutes||0);const old=hr.attendance.find(a=>a.employeeId===record.employeeId&&a.date===record.date);if(old)record.id=old.id;}
  if(kind==="leaves"){record.days=Number(record.days||0);if(!record.from||!record.to||record.days<=0){setMessage("أدخل فترة الإجازة وعدد أيام صحيح.");return;}}
  if(kind==="payroll"){const emp=hr.employees.find(e=>e.id===record.employeeId);record.basic=Number(record.basic||emp?.basicSalary||0);record.allowances=Number(record.allowances||0);record.deductions=Number(record.deductions||0);record.net=record.basic+record.allowances-record.deductions;record.month=record.month||today().slice(0,7);}
  if(kind==="loans"){record.amount=Number(record.amount||0);record.installments=Number(record.installments||1);if(record.amount<=0||!Number.isInteger(record.installments)||record.installments<1){setMessage("أدخل مبلغًا وعدد أقساط صحيحًا.");return;}record.monthly=Math.round((record.amount/record.installments)*100)/100;record.paid=0;record.remaining=record.amount;record.date=record.date||today();}
  if(kind==="contracts"){record.durationMonths=Number(record.durationMonths||0);record.basicSalary=Number(record.basicSalary||0);record.allowances=Number(record.allowances||0);record.deductions=Number(record.deductions||0);record.autoRenew=String(record.autoRenew||"لا");record.status="نشط";record.startDate=String(record.startDate||today());if(!record.endDate&&record.durationMonths>0){const d=new Date(record.startDate+"T12:00:00");d.setMonth(d.getMonth()+record.durationMonths);record.endDate=d.toLocaleDateString("en-CA");}if(record.endDate&&record.endDate<record.startDate){setMessage("تاريخ انتهاء العقد يجب أن يكون بعد تاريخ البداية.");return;}if(!record.branchId)record.branchId=String(hr.employees.find(e=>e.id===record.employeeId)?.branchId||"");}
  if(kind==="rewards")record.amount=Number(record.amount||0);
  if(kind==="evaluations"){record.score=Number(record.score||0);if(record.score<0||record.score>100){setMessage("الدرجة يجب أن تكون من 0 إلى 100.");return;}}
  if(kind==="shifts")record.days=String(record.days||"الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس").split(",").map((x:string)=>x.trim());
  if(kind==="rewards"&&!record.kind)record.kind="مكافأة";
  if(kind==="applicants")record.stage="متقدم جديد";
  void commit(kind,record);
 };
 if(tab==="لوحة HRMS"||tab==="التقارير"){
  const cards:Array<[string,string|number]>=tab==="لوحة HRMS"?[["إجمالي الموظفين",visibleRows("employees").length],["الموظفون النشطون",visibleRows("employees").filter(e=>e.status==="نشط").length],["طلبات الإجازة المعلقة",visibleRows("leaves").filter(x=>x.status==="معلق").length],["طلبات السلف المعلقة",visibleRows("loans").filter(x=>x.status==="معلق").length],["مسيرات الرواتب",visibleRows("payroll").length],["المتقدمون للتوظيف",visibleRows("applicants").length]]:[["إجمالي صافي الرواتب",money(visibleRows("payroll").reduce((s,p)=>s+Number(p.net||0),0))],["إجمالي التأخير بالدقائق",visibleRows("attendance").reduce((s,a)=>s+Number(a.lateMinutes||0),0)],["أيام الإجازات المعتمدة",visibleRows("leaves").filter(l=>l.status==="معتمد").reduce((s,l)=>s+Number(l.days||0),0)],["قيمة السلف",money(visibleRows("loans").filter(l=>["معتمد","تم الصرف"].includes(String(l.status||""))).reduce((s,l)=>s+Number(l.amount||0),0))]];
  return <div className="erp-workspace"><header className="erp-page-title"><div><span>RRR · HRMS</span><h1>نظام إدارة الموارد البشرية</h1></div><small>إدارة شؤون العاملين</small></header><nav className="erp-tabs">{allowedTabs.map(t=><button type="button" key={t} className={"erp-tab "+(tab===t?"active":"")} onClick={()=>setTab(t)}>{t}</button>)}</nav><div className="erp-summary-grid">{cards.map(([l,v])=><article className="erp-summary" key={String(l)}><small>{l}</small><b>{v}</b></article>)}</div>{tab==="التقارير"&&table([["name","الموظف"],["department","القسم"],["attendance","سجلات الحضور"],["late","التأخير بالدقائق"],["salary","الراتب الأساسي"]],visibleRows("employees").map(e=>({id:e.id,name:e.name,department:e.department,attendance:hr.attendance.filter(a=>a.employeeId===e.id).length,late:hr.attendance.filter(a=>a.employeeId===e.id).reduce((s,a)=>s+Number(a.lateMinutes||0),0),salary:money(Number(e.basicSalary||0))})),"")}{tab==="لوحة HRMS"&&table([["employeeId","الموظف"],["date","التاريخ"],["checkIn","الحضور"],["checkOut","الانصراف"],["lateMinutes","التأخير"]],visibleRows("attendance").slice(0,10),"")}</div>;
 }
 const readOnlyEmployee=isEmployee&&["payroll","evaluations"].includes(config.kind);
 return <div className="erp-workspace"><header className="erp-page-title"><div><span>RRR · HRMS</span><h1>نظام إدارة الموارد البشرية</h1></div><small>إدارة شؤون العاملين</small></header><nav className="erp-tabs">{allowedTabs.map(t=><button type="button" key={t} className={"erp-tab "+(tab===t?"active":"")} onClick={()=>{setTab(t);setForm({});}}>{t}</button>)}</nav>{message&&<div className="erp-message" role="status">{message}</div>}{!readOnlyEmployee&&canAddData&&<section className="erp-panel"><h2>{config.title}</h2><form className="erp-form-grid" onSubmit={submit(saveForm)}>{["attendance","leaves","payroll","loans","rewards","evaluations","contracts"].includes(config.kind)&&selectEmployee}{config.kind==="attendance"&&<div className="erp-form-actions"><button type="button" className="erp-action primary" disabled={busy} onClick={()=>void punchAttendance("in")}>تسجيل حضور الآن</button><button type="button" className="erp-action secondary" disabled={busy} onClick={()=>void punchAttendance("out")}>تسجيل انصراف الآن</button></div>}{config.fields.map(([key,label,type])=>input(key,label,type||"text"))}<div className="erp-form-actions"><button className="erp-action primary" disabled={busy}>حفظ</button></div></form></section>}{table(config.columns,visibleRows(config.kind),config.kind)}</div>;
}
