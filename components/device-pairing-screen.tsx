"use client";
import { useEffect, useState } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import { getUserFacingError } from "@/lib/user-facing-error";
import { localDb, type AuthSession } from "@/lib/local-db";

type Props={session:AuthSession;onSessionUpdate:(session:AuthSession)=>void};
const randomText=(bytes=32)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map(v=>v.toString(16).padStart(2,"0")).join("");
async function deviceIdentity(){
  const db=localDb();
  let id=(await db.kv.get("deviceId"))?.value as string|undefined;
  let secret=(await db.kv.get("deviceSecret"))?.value as string|undefined;
  const bridge=(window as Window&{rrrDesktop?:{
    getDeviceIdentity?:()=>Promise<{deviceId?:string;deviceSecret?:string}|null>;
    saveDeviceIdentity?:(identity:{deviceId:string;deviceSecret:string})=>Promise<{ok?:boolean}>;
  }}).rrrDesktop;
  if(bridge){
    const native=await bridge.getDeviceIdentity?.();
    if(native?.deviceId&&native.deviceSecret){
      id=native.deviceId;secret=native.deviceSecret;
    }else if(id){
      if(!secret)secret=randomText(32);
      await bridge.saveDeviceIdentity?.({deviceId:id,deviceSecret:secret});
    }
  }
  if(!id)id="dev_"+randomText(16);
  if(!secret)secret=randomText(32);
  await db.kv.put({key:"deviceId",value:id});
  await db.kv.put({key:"deviceSecret",value:secret});
  if(bridge)await bridge.saveDeviceIdentity?.({deviceId:id,deviceSecret:secret});
  return {deviceId:id,deviceSecret:secret};
}
export default function DevicePairingScreen({session,onSessionUpdate}:Props){
  const [desktop,setDesktop]=useState(false);
  const [online,setOnline]=useState(false);
  const [code,setCode]=useState("");
  const [expires,setExpires]=useState("");
  const [entry,setEntry]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [linked,setLinked]=useState(Boolean(session.deviceToken));
  useEffect(()=>{
    setDesktop(Boolean((window as Window&{rrrDesktop?:unknown}).rrrDesktop));
    setOnline(navigator.onLine);
    const on=()=>setOnline(true),off=()=>setOnline(false);
    window.addEventListener("online",on);window.addEventListener("offline",off);
    return ()=>{window.removeEventListener("online",on);window.removeEventListener("offline",off);};
  },[]);
  useEffect(()=>{
    if(!desktop||!session.deviceToken||!online)return;
    void (async()=>{
      const identity=await deviceIdentity();
      const response=await fetch("/api/device/pair/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(identity)});
      const data=await response.json();
      if(!data.linked){
        const next={...session,deviceToken:undefined};
        await localDb().kv.delete("deviceToken");await localDb().kv.put({key:"auth",value:next});
        onSessionUpdate(next);setLinked(false);setMessage("تم فك ربط هذا الجهاز من حساب الموقع. يمكنك إنشاء كود ربط جديد.");
      }else setLinked(true);
    })().catch(()=>undefined);
  },[desktop,session.deviceToken,online]);
  async function createCode(){
    setBusy(true);setMessage("");
    try{
      if(!navigator.onLine)throw new Error("يجب توصيل البرنامج بالإنترنت لإنشاء كود الربط.");
      const identity=await deviceIdentity();
      const response=await fetch("/api/device/pair/request",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(identity)});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر إنشاء الكود.");
      setCode(data.code);setExpires(data.expiresAt);setMessage("انسخ الكود وأدخله في حساب الموقع من جهاز آخر خلال 15 دقيقة.");
      const stopAt=Date.now()+15*60*1000;
      let paired=false;
      while(Date.now()<stopAt){
        await new Promise(resolve=>setTimeout(resolve,4000));
        if(!navigator.onLine)continue;
        const poll=await fetch("/api/device/pair/poll",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(identity)});
        const result=await poll.json();
        if(result.linked&&result.deviceToken){
          const next={...session,deviceToken:result.deviceToken,offline:false};
          paired=true;
          await localDb().kv.put({key:"deviceToken",value:result.deviceToken});
          await localDb().kv.put({key:"auth",value:next});onSessionUpdate(next);setLinked(true);setCode("");setMessage("تم ربط هذا الجهاز بالحساب الأونلاين. بدأت المزامنة.");break;
        }
      }
      if(!paired)setMessage("انتهت مهلة انتظار الربط. أنشئ كودًا جديدًا.");
    }catch(e){setMessage(getUserFacingError(e, "حدث خطأ أثناء الربط."));}
    finally{setBusy(false);}
  }
  async function redeem(){
    setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/device/pair/redeem",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:JSON.stringify({code:entry})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر قبول كود الربط.");
      setEntry("");setMessage(data.message||"تم قبول الكود. انتظر تأكيد البرنامج.");
    }catch(e){setMessage(getUserFacingError(e, "تعذر ربط الحساب."));}
    finally{setBusy(false);}
  }
  async function unlink(){
    if(!window.confirm("فك الربط سيوقف مزامنة الجهاز الحالي. لن يتم حذف بياناته المحلية أو السحابية. هل تريد المتابعة؟"))return;
    setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/device/unlink",{method:"POST",headers:{Authorization:"Bearer "+session.token}});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر فك الربط.");
      setLinked(false);setMessage(data.message||"تم فك الربط.");
    }catch(e){setMessage(getUserFacingError(e, "تعذر فك الربط."));}
    finally{setBusy(false);}
  }
  return <section dir="rtl" style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:20,display:"grid",gap:14}}>
    <div><h2 style={{margin:"0 0 6px"}}>ربط البرنامج الأوفلاين بالحساب الأونلاين</h2><p style={{margin:0,color:"#667085",lineHeight:1.8}}>كل برنامج يحتفظ ببياناته محليًا. الربط اختياري، ويتيح تبادل العمليات عبر خادم المزامنة دون نسخ قاعدة بيانات كاملة فوق الأخرى.</p></div>
    {desktop?<>
      <div style={{padding:12,background:linked?"#ecfdf3":"#eff6ff",borderRadius:9}}><b>{linked?"الجهاز مرتبط بالحساب":"البرنامج غير مرتبط"}</b><p style={{margin:"5px 0 0"}}>{linked?"المزامنة تستخدم رمز جهاز آمنًا ولا تحتاج إدخال بريدك أو كلمة مرور الموقع داخل البرنامج.":"أنشئ كودًا من هذا البرنامج وهو متصل بالإنترنت، ثم أدخله في حساب الموقع من أي جهاز آخر."}</p></div>
      {!linked&&<button disabled={busy||!online} onClick={()=>void createCode()} style={{padding:12,border:0,borderRadius:8,background:"#10213f",color:"#fff"}}>{busy?"في انتظار تأكيد الربط...":"إنشاء كود ربط جديد"}</button>}
      {code&&<div style={{display:"grid",gap:8}}><label>كود الربط (صالح لمدة 15 دقيقة)</label><div style={{fontFamily:"monospace",fontSize:19,letterSpacing:1,wordBreak:"break-all",padding:14,background:"#f3f5f8",borderRadius:8}}>{code}</div><button onClick={()=>void navigator.clipboard.writeText(code)} style={{padding:10,border:0,borderRadius:8}}>نسخ الكود</button><small>ينتهي: {new Date(expires).toLocaleTimeString("ar-EG")}</small></div>}
    </>:<>
      <label style={{display:"grid",gap:7}}>أدخل كود الربط الذي ظهر داخل برنامج Windows
        <input value={entry} onChange={e=>setEntry(e.target.value.toUpperCase().replace(/\s/g,"").slice(0,40))} maxLength={40} placeholder="40 حرفًا" style={{padding:12,border:"1px solid #cbd5e1",borderRadius:8,direction:"ltr",fontFamily:"monospace"}}/>
      </label>
      <button disabled={busy||entry.length!==40||!session.token} onClick={()=>void redeem()} style={{padding:12,border:0,borderRadius:8,background:"#10213f",color:"#fff"}}>{busy?"جارٍ التحقق...":"تأكيد ربط الجهاز بهذا الحساب"}</button>
      <button disabled={busy||!session.token} onClick={()=>void unlink()} style={{padding:11,border:"1px solid #b42318",borderRadius:8,background:"#fff",color:"#b42318"}}>فك ربط الجهاز الحالي</button>
      <small style={{color:"#667085"}}>لا يمكن ربط حساب واحد بأكثر من جهاز نشط. فك الربط لا يحذف أي بيانات.</small>
    </>}
    {message&&<p role="status" style={{margin:0,color:"#175cd3",lineHeight:1.7}}>{message}</p>}
  </section>;
}
