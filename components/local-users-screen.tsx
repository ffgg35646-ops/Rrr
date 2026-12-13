"use client";
import { useEffect, useState } from "react";
import { localDb, type LocalUserRecord } from "@/lib/local-db";

async function digest(password: string, salt: string) {
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 310000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits)).map(v => v.toString(16).padStart(2, "0")).join("");
}
const makeId=()=>crypto.randomUUID();
const makeSalt=()=>Array.from(crypto.getRandomValues(new Uint8Array(24))).map(v=>v.toString(16).padStart(2,"0")).join("");

export default function LocalUsersScreen({ currentRole, roles, branches }: { currentRole: string; roles: string[]; branches: Array<{id:string;n:string}> }) {
  const [users,setUsers]=useState<LocalUserRecord[]>([]);
  const [username,setUsername]=useState("");
  const [remoteUsername,setRemoteUsername]=useState("");
  const [password,setPassword]=useState("");
  const [role,setRole]=useState<string>(roles.includes("موظف") ? "موظف" : (roles[0] || "موظف"));
  const [branchId,setBranchId]=useState<string>(branches[0]?.id || "*");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const load=async()=>setUsers(await localDb().localUsers.orderBy("username").toArray());
  useEffect(()=>{void load();},[]);
  async function add(event:React.FormEvent){
    event.preventDefault();setMessage("");
    if(currentRole!=="admin"){setMessage("هذه الشاشة متاحة للمدير المحلي فقط.");return;}
    if(username.trim().length<2||password.length<4){setMessage("اكتب اسم مستخدم وكلمة مرور من 4 أحرف على الأقل.");return;}
    setBusy(true);
    try{
      if(await localDb().localUsers.where("username").equals(username.trim()).first())throw new Error("اسم المستخدم موجود بالفعل.");
      const salt=makeSalt(), now=new Date().toISOString();
      await localDb().localUsers.add({id:makeId(),username:username.trim(),remoteUsername:remoteUsername.trim(),role,branchId,salt,passwordHash:await digest(password,salt),active:true,createdAt:now,updatedAt:now});
      setUsername("");setRemoteUsername("");setPassword("");setRole(roles.includes("موظف") ? "موظف" : (roles[0] || "موظف"));setMessage(remoteUsername.trim() ? "تم إنشاء المستخدم المحلي وربطه باسم دخول الموظف الأونلاين. يجب أن تكون كلمة المرور هي نفسها لحساب الموظف." : "تم إنشاء مستخدم محلي فقط. لن تُرفع عملياته إلى السحابة حتى تربطه بحساب موظف أونلاين.");await load();
    }catch(e){setMessage(e instanceof Error?e.message:"تعذر إنشاء المستخدم.");}finally{setBusy(false);}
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
    await localDb().localUsers.update(user.id,{active:!user.active,updatedAt:new Date().toISOString()});await load();
  }
  return <section dir="rtl" style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:20,display:"grid",gap:16}}>
    <div><h2 style={{margin:"0 0 6px"}}>المستخدمون المحليون</h2><p style={{margin:0,color:"#667085"}}>حسابات الدخول المحلي وكلمات مرورها المحفوظة تظل على هذا الكمبيوتر. يمكن ربط المستخدم بحساب موظف أونلاين موجود مسبقًا؛ عندها يتحقق الخادم من كلمة المرور ويطبق صلاحيات الموظف وفرعه عند المزامنة. المستخدم غير المرتبط يعمل محليًا فقط ولا يرفع عملياته.</p></div>
    {currentRole==="admin"&&<form onSubmit={add} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:10}}>
      <label style={{display:"grid",gap:5}}>اسم المستخدم<input value={username} onChange={e=>setUsername(e.target.value)} required style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label>
      <label style={{display:"grid",gap:5}}>اسم المستخدم الأونلاين المرتبط (اختياري)<input value={remoteUsername} onChange={e=>setRemoteUsername(e.target.value)} placeholder="اسم المستخدم أو البريد في حساب الموظف" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label>
      <label style={{display:"grid",gap:5}}>كلمة المرور المحلية / الأونلاين<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/></label><small style={{gridColumn:"1 / -1",color:"#667085",lineHeight:1.7}}>لربط المستخدم بالمزامنة، أنشئ حسابه أولًا من شاشة المستخدمين في الموقع، واكتب اسمه أو بريده هنا واستخدم كلمة المرور نفسها عند أول دخول أونلاين.</small>
      <label style={{display:"grid",gap:5}}>الدور الوظيفي<select value={role} onChange={e=>setRole(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}>{roles.filter(item=>!["owner","admin"].includes(item.toLowerCase())).map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label style={{display:"grid",gap:5}}>الفرع<select value={branchId} onChange={e=>setBranchId(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.n}</option>)}<option value="*">جميع الفروع</option></select></label>
      <button disabled={busy} style={{alignSelf:"end",padding:11,border:0,borderRadius:8,background:"#10213f",color:"#fff"}}>{busy?"جارٍ الحفظ...":"إنشاء المستخدم"}</button>
    </form>}
    {message&&<p role="status" style={{margin:0,color:"#175cd3"}}>{message}</p>}
    <div style={{display:"grid",gap:8}}>{users.map(user=><div key={user.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,borderBottom:"1px solid #eef2f6",padding:"10px 0",flexWrap:"wrap"}}>
      <div><b>{user.username}</b><small style={{display:"block",color:"#667085"}}>{user.username==="admin"?"المدير الافتراضي":user.role} · {branches.find(branch=>branch.id===user.branchId)?.n || (user.branchId==="*"?"جميع الفروع":"—")} · {user.remoteUsername?"مرتبط بحساب أونلاين: "+user.remoteUsername:"محلي فقط"} · {user.active?"نشط":"موقوف"}</small></div>
      {currentRole==="admin"&&<div style={{display:"flex",gap:7}}><button onClick={()=>void reset(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:"#eaf0f8"}}>إعادة تعيين كلمة المرور</button>{user.username!=="admin"&&<button onClick={()=>void toggle(user)} style={{padding:"7px 10px",border:0,borderRadius:7,background:user.active?"#fff1f0":"#ecfdf3",color:user.active?"#b42318":"#027a48"}}>{user.active?"إيقاف":"تفعيل"}</button>}</div>}
    </div>)}</div>
  </section>;
}
