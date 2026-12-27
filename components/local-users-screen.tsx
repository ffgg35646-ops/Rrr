"use client";
import { useEffect, useState } from "react";
import { localDb, type AuthSession, type LocalUserRecord } from "@/lib/local-db";
import { PAGE_GROUPS } from "@/lib/platform-catalog";

async function digest(password: string, salt: string) {
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 310000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits)).map(v => v.toString(16).padStart(2, "0")).join("");
}
const makeId=()=>crypto.randomUUID();
const makeSalt=()=>Array.from(crypto.getRandomValues(new Uint8Array(24))).map(v=>v.toString(16).padStart(2,"0")).join("");

export default function LocalUsersScreen({ currentRole, roles, branches, employees, allowedPages = [] }: { currentRole: string; roles: Array<{name:string;pages?:Record<string,boolean>}>; branches: Array<{id:string;n:string}>; employees: Array<{id:string;code?:string;name?:string;status?:string;branchId?:string}>; allowedPages?: string[] }) {
  const manageablePages = Array.from(new Set(allowedPages));
  const initialRole = roles.find(item=>item.name==="موظف")?.name || roles[0]?.name || "موظف";
  const [users,setUsers]=useState<LocalUserRecord[]>([]);
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [email,setEmail]=useState("");
  const [role,setRole]=useState<string>(initialRole);
  const [userPageAccess,setUserPageAccess]=useState<Record<string,boolean>>(()=>Object.fromEntries(manageablePages.map(page=>[page,roles.find(item=>item.name===initialRole)?.pages?.[page]??true])));
  const [branchId,setBranchId]=useState<string>(branches[0]?.id || "*");
  const [message,setMessage]=useState("");
  const [editingId,setEditingId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [userFilter,setUserFilter]=useState<"all"|"online"|"local">("all");
  const load=async()=>setUsers(await localDb().localUsers.orderBy("username").toArray());
  const onlineUsers=users.filter(user=>Boolean(user.remoteUsername?.trim()));
  const localOnlyUsers=users.filter(user=>!user.remoteUsername?.trim());
  const visibleUsers=users.filter(user=>userFilter==="all"||(userFilter==="online"?Boolean(user.remoteUsername?.trim()):!user.remoteUsername?.trim()));
  useEffect(()=>{void load();},[]);
  async function add(event:React.FormEvent){
    event.preventDefault();setMessage("");
    if(currentRole!=="admin"){setMessage("هذه الشاشة متاحة للمدير المحلي فقط.");return;}
    if(username.trim().length<2||(!editingId&&password.length<4)||(password.length>0&&password.length<4)){
      setMessage("اكتب اسم مستخدم وكلمة مرور من 4 أحرف على الأقل.");return;
    }
    setBusy(true);
    try{
      const duplicate=await localDb().localUsers.where("username").equals(username.trim()).first();
      if(duplicate&&duplicate.id!==editingId)throw new Error("اسم المستخدم موجود بالفعل.");
      const now=new Date().toISOString();
      const existing=editingId?await localDb().localUsers.get(editingId):undefined;
      if(editingId&&!existing)throw new Error("المستخدم المطلوب تعديله غير موجود.");
      const salt=password?makeSalt():existing?.salt||makeSalt();
      const passwordHash=password?await digest(password,salt):existing?.passwordHash||await digest("",salt);
      const adminId=String((await localDb().kv.get("localDeviceAdminId"))?.value||"");
      const adminUser=adminId?await localDb().localUsers.get(adminId):undefined;
      const currentSession=(await localDb().kv.get("auth"))?.value as AuthSession|undefined;
      const scopedPages=Object.fromEntries(manageablePages.map(page=>[page,userPageAccess[page]===true]));
       const inheritedDomainKey=existing?.businessDomainKey||adminUser?.businessDomainKey||(currentSession?.deviceOwner?currentSession.user.businessDomainKey:undefined);
      const inheritedDomainName=existing?.businessDomainName||adminUser?.businessDomainName||(currentSession?.deviceOwner?currentSession.user.businessDomainName:undefined);
      const normalizedEmail=email.trim().toLowerCase();
      const values={username:username.trim(),remoteUsername:"",role,branchId,pages:scopedPages,employeeId:existing?.employeeId||undefined,employeeStatusDisabled:existing?.employeeStatusDisabled===true,email:normalizedEmail||undefined,emailVerified:Boolean(existing?.emailVerified===true&&existing.email?.trim().toLowerCase()===normalizedEmail),...(inheritedDomainKey?{businessDomainKey:inheritedDomainKey,businessDomainName:inheritedDomainName||""}:{}),salt,passwordHash,updatedAt:now};
      if(existing) await localDb().localUsers.update(existing.id,values);
      else await localDb().localUsers.add({id:makeId(),...values,active:true,createdAt:now});
      setUsername("");setPassword("");setEmail("");setEditingId(null);
      setRole(initialRole);setUserPageAccess(Object.fromEntries(manageablePages.map(page=>[page,roles.find(item=>item.name===initialRole)?.pages?.[page]??true])));
      setBranchId(branches[0]?.id||"*");
      setMessage("تم حفظ حساب الموظف محليًا. سينتقل حساب الدخول وكلمة المرور المشفّرة إلى الموقع عند المزامنة.");
      await load();
    }catch(e){setMessage(e instanceof Error?e.message:"تعذر حفظ المستخدم.");}finally{setBusy(false);}
  }
  async function verifyEmail(user:LocalUserRecord){
    if(currentRole!=="admin")return;
    if(!user.email?.trim()){setMessage("أضف البريد الإلكتروني للمستخدم واحفظه أولًا.");return;}
    setBusy(true);setMessage("");
    try{
      const auth=(await localDb().kv.get("auth"))?.value as AuthSession|undefined;
      if(!auth?.token)throw new Error("سجّل دخول الأدمن أونلاين قبل إرسال رابط توثيق البريد.");
      const response=await fetch("/api/staff-users/email-verification",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+auth.token},body:JSON.stringify({userId:user.id,username:user.username,email:user.email})});
      const data=await response.json() as {error?:string;message?:string;verified?:boolean};
      if(!response.ok)throw new Error(data.error||"تعذر إرسال رابط التأكيد.");
      await localDb().localUsers.update(user.id,{emailVerified:data.verified===true,updatedAt:new Date().toISOString()});
      setMessage(data.message||"تم إرسال رابط التأكيد.");
      await load();
    }catch(e){setMessage(e instanceof Error?e.message:"تعذر إرسال رابط التأكيد.");}
    finally{setBusy(false);}
  }
  async function refreshEmailStatus(user:LocalUserRecord){
    setBusy(true);setMessage("");
    try{
      const auth=(await localDb().kv.get("auth"))?.value as AuthSession|undefined;
      if(!auth?.token)throw new Error("سجّل دخول الأدمن أونلاين لتحديث حالة البريد.");
      const response=await fetch("/api/staff-users/email-verification?userId="+encodeURIComponent(user.id),{headers:{Authorization:"Bearer "+auth.token}});
      const data=await response.json() as {error?:string;email?:string;verified?:boolean};
      if(!response.ok)throw new Error(data.error||"تعذر تحديث حالة البريد.");
      await localDb().localUsers.update(user.id,{email:data.email||user.email,emailVerified:data.verified===true,updatedAt:new Date().toISOString()});
      setMessage(data.verified?"تم تأكيد البريد الإلكتروني. يمكنك مزامنة حساب المستخدم الآن.":"لم يتم تأكيد البريد بعد. افتح رسالة البريد واضغط رابط التأكيد.");
      await load();
    }catch(e){setMessage(e instanceof Error?e.message:"تعذر تحديث حالة البريد.");}
    finally{setBusy(false);}
  }
  async function reset(user:LocalUserRecord){
    if(currentRole!=="admin")return;
    const next=window.prompt("اكتب كلمة المرور الجديدة للمستخدم: "+user.username);
    if(next===null)return;
    if(next.length<4){setMessage("كلمة المرور يجب ألا تقل عن 4 أحرف.");return;}
    const salt=makeSalt();
    await localDb().localUsers.update(user.id,{salt,passwordHash:await digest(next,salt),updatedAt:new Date().toISOString()});
    setMessage("تم تغيير كلمة المرور محليًا.");await load();
  }
  async function toggle(user:LocalUserRecord){
    if(currentRole!=="admin"||user.username==="admin")return;
    if(!user.active&&user.employeeStatusDisabled){setMessage("لا يمكن تفعيل الحساب قبل إعادة تنشيط ملف الموظف المرتبط.");return;}
    await localDb().localUsers.update(user.id,{active:!user.active,updatedAt:new Date().toISOString()});await load();
  }
  return <section dir="rtl" style={{background:"#fff",border:"1px solid #e7e0ef",borderRadius:16,padding:22,display:"grid",gap:17,color:"#2b203a",boxShadow:"0 5px 18px rgba(44,25,73,.045)"}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:14,flexWrap:"wrap",paddingBottom:14,borderBottom:"1px solid #eee9f3"}}>
      <div><span style={{fontSize:11,fontWeight:800,color:"#7958a6"}}>إدارة الحسابات</span><h2 style={{margin:"3px 0 5px",fontSize:22}}>المستخدمون</h2><p style={{margin:0,color:"#786e86",lineHeight:1.8,fontSize:13}}>حسابات الموظفين المحلية. تنتقل الحسابات وكلمات المرور المشفّرة تلقائيًا إلى الموقع، وتُستقبل حسابات الموقع على Windows عند المزامنة.</p></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <div style={{background:"#f8f5fb",border:"1px solid #eee7f5",borderRadius:10,padding:"9px 12px",minWidth:88}}><small style={{display:"block",color:"#847895"}}>الإجمالي</small><b style={{fontSize:18}}>{users.length}</b></div>
        <div style={{background:"#f1f8f5",border:"1px solid #dcefe5",borderRadius:10,padding:"9px 12px",minWidth:88}}><small style={{display:"block",color:"#4b8067"}}>أونلاين</small><b style={{fontSize:18,color:"#16734b"}}>{onlineUsers.length}</b></div>
        <div style={{background:"#f5f2fa",border:"1px solid #e8e0f2",borderRadius:10,padding:"9px 12px",minWidth:88}}><small style={{display:"block",color:"#806e98"}}>محلي فقط</small><b style={{fontSize:18,color:"#5d3f8d"}}>{localOnlyUsers.length}</b></div>
      </div>
    </header>
    {currentRole==="admin"&&<form onSubmit={add} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:10}}>
      <h3 style={{gridColumn:"1 / -1",margin:"0 0 2px"}}>{editingId?"تعديل حساب محلي":"إنشاء حساب محلي"}</h3>
      <label style={{display:"grid",gap:5}}>اسم المستخدم<input value={username} onChange={e=>setUsername(e.target.value)} required style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label>
      <label style={{display:"grid",gap:5}}>البريد الإلكتروني للمزامنة<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label>
      

      <label style={{display:"grid",gap:5}}>كلمة المرور المحلية<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required={!editingId} placeholder={editingId?"اتركها كما هي بدون تغيير":"4 أحرف على الأقل"} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label><small style={{gridColumn:"1 / -1",color:"#667085",lineHeight:1.7}}>أنشئ حساب الدخول محليًا أو على الموقع؛ المزامنة تنقل الحساب وبيانات الدخول بين الطرفين. ملف الموظف يُدار بشكل مستقل من الموارد البشرية، والمدير المحلي لا ينتقل ضمن حسابات الموظفين.</small>
      <>
        <label style={{display:"grid",gap:5}}>الدور الوظيفي المحلي<select value={role} onChange={e=>setRole(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}>{roles.filter(item=>!["owner","admin"].includes(item.name.toLowerCase())).map(item=><option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
        <label style={{display:"grid",gap:5}}>الفرع المحلي<select value={branchId} onChange={e=>setBranchId(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.n}</option>)}<option value="*">جميع الفروع</option></select></label>
      </>
      <section style={{gridColumn:"1 / -1",display:"grid",gap:9,border:"1px solid #e1e6ef",borderRadius:10,padding:12}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}><b>الصفحات المسموح بها لهذا المستخدم</b><div style={{display:"flex",gap:7}}><button type="button" onClick={()=>setUserPageAccess(Object.fromEntries(manageablePages.map(page=>[page,true])))} style={{padding:"6px 10px",border:0,borderRadius:7,background:"#eee8f7"}}>تحديد الكل</button><button type="button" onClick={()=>setUserPageAccess(Object.fromEntries(manageablePages.map(page=>[page,false])))} style={{padding:"6px 10px",border:0,borderRadius:7,background:"#f2eef8"}}>إلغاء التحديد</button></div></div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>{Object.entries(PAGE_GROUPS).map(([group,pages])=>{const visible=pages.filter(page=>manageablePages.includes(page));return visible.length?<div key={group} style={{border:"1px solid #edf0f5",borderRadius:8,padding:9,display:"grid",gap:6}}><b>{group}</b>{visible.map(page=><label key={page} style={{display:"flex",alignItems:"center",gap:7,fontWeight:400}}><input type="checkbox" checked={userPageAccess[page]===true} onChange={event=>setUserPageAccess(old=>({...old,[page]:event.target.checked}))}/>{page}</label>)}</div>:null;})}</div>
      </section>
      <div style={{display:"flex",gap:7,alignSelf:"end"}}><button disabled={busy} style={{padding:11,border:0,borderRadius:8,background:"#10213f",color:"#fff"}}>{busy?"جارٍ الحفظ...":editingId?"حفظ التعديلات":"إنشاء المستخدم"}</button>{editingId&&<button type="button" disabled={busy} onClick={()=>{setEditingId(null);setUsername("");setPassword("");setEmail("");setRole(initialRole);setUserPageAccess(Object.fromEntries(manageablePages.map(page=>[page,roles.find(item=>item.name===initialRole)?.pages?.[page]??true])));}} style={{padding:11,border:0,borderRadius:8,background:"#64748b",color:"#fff"}}>إلغاء</button>}</div>
    </form>}
    {message&&<p role="status" style={{margin:0,padding:11,borderRadius:9,background:"#f1f8f5",border:"1px solid #d9eee2",color:"#176b48",fontSize:13,lineHeight:1.8}}>{message}</p>}
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
      <div><h3 style={{margin:"0 0 4px",fontSize:16}}>قائمة المستخدمين</h3><small style={{color:"#81758e"}}>فلتر سريع حسب نوع الحساب.</small></div>
      <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
        {(["all","online","local"] as const).map(filter=><button key={filter} type="button" onClick={()=>setUserFilter(filter)} aria-pressed={userFilter===filter} style={{padding:"8px 12px",borderRadius:9,border:userFilter===filter?"1px solid #6541a5":"1px solid #e5dfed",background:userFilter===filter?"#5b3698":"#fff",color:userFilter===filter?"#fff":"#5d526e",fontWeight:700,cursor:"pointer",fontSize:12}}>{filter==="all"?"الكل":filter==="online"?"أونلاين فقط":"محلي فقط"} · {filter==="all"?users.length:filter==="online"?onlineUsers.length:localOnlyUsers.length}</button>)}
      </div>
    </div>
    <div style={{display:"grid",gap:9}}>{visibleUsers.map(user=><div key={user.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,border:"1px solid #eee9f3",borderRadius:12,padding:"13px 14px",background:"#fff",flexWrap:"wrap"}}>
      <div><b style={{color:"#312440"}}>{user.username}</b><small style={{display:"block",color:"#80758c",marginTop:4}}>{user.username==="admin"?"المدير الافتراضي":user.role} · {branches.find(branch=>branch.id===user.branchId)?.n || (user.branchId==="*"?"جميع الفروع":"—")} · {employees.find(employee=>employee.id===user.employeeId)?.name||"حساب مستقل"}{user.remoteUsername?" · "+user.remoteUsername:""}</small>{user.email&&<small style={{display:"block",color:user.emailVerified?"#20744c":"#b54708",marginTop:4}}>{user.email} · {user.emailVerified?"بريد موثق":"بانتظار توثيق البريد"}</small>}</div>
      <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
        <span style={{padding:"4px 9px",borderRadius:99,background:user.remoteUsername?"#edf8f2":"#f2eef8",color:user.remoteUsername?"#20744c":"#65458e",fontSize:11,fontWeight:800}}>{"محلي"}</span>
        <span style={{padding:"4px 9px",borderRadius:99,background:user.active?"#edf8f2":"#fff2f0",color:user.active?"#20744c":"#b42318",fontSize:11,fontWeight:700}}>{user.active?"نشط":"موقوف"}</span>
      {currentRole==="admin"&&<div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{user.username!=="admin"&&<button onClick={()=>{setEditingId(user.id);setUsername(user.username);setPassword("");setEmail(user.email||"");setRole(user.role);setBranchId(user.branchId||"*");setUserPageAccess(Object.fromEntries(manageablePages.map(page=>[page,typeof user.pages?.[page]==="boolean"?user.pages[page]:(roles.find(item=>item.name===user.role)?.pages?.[page]??true)])));setMessage("");}} style={{padding:"7px 10px",border:0,borderRadius:7,background:"#eaf0f8"}}>تعديل الحساب</button>}<button onClick={()=>void reset(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:"#eaf0f8"}}>إعادة تعيين كلمة المرور</button>{user.username!=="admin"&&user.email&&<><button disabled={busy} onClick={()=>void verifyEmail(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:"#eee8f7",color:"#5d3f8d"}}>{user.emailVerified?"إعادة توثيق البريد":"إرسال رابط التوثيق"}</button><button disabled={busy} onClick={()=>void refreshEmailStatus(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:"#eef4fa"}}>تحديث حالة البريد</button></>}{user.username!=="admin"&&<button onClick={()=>void toggle(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:user.active?"#fff1f0":"#ecfdf3",color:user.active?"#b42318":"#027a48"}}>{user.active?"إيقاف":"تفعيل"}</button>}</div>}
      </div>
    </div>)}
    {!visibleUsers.length&&<div style={{padding:24,textAlign:"center",border:"1px dashed #ddd4e8",borderRadius:12,color:"#80758c"}}>لا توجد حسابات في هذا النوع.</div>}
    </div>
  </section>;
}
