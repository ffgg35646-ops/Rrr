"use client";
import { useEffect,useMemo,useState, type CSSProperties } from "react";
import { formatMoney } from "@/lib/shop-data";
type Variant={id:string;name:string;price:number;stock:number};
type Addon={id:string;name:string;price:number};
type Item={id:string;name:string;description:string;imageUrl:string;category:string;price:number;unit:string;stock:number;available:boolean;addons:Addon[];variants:Variant[]};
type Menu={title:string;phone:string;address:string;language?:string;branchName?:string;currencyCode?:string;logoUrl?:string;coverUrl?:string;primaryColor?:string;acceptingOrders?:boolean;openingHours?:string;openingTime?:string;closingTime?:string;scheduleEnabled?:boolean;serviceModes?:{dineIn:boolean;pickup:boolean;delivery:boolean};tables:Array<{id:string;name:string}>;deliveryZones:Array<{id:string;name:string;fee:number;minimum:number}>;promotions:Array<{id:string;title:string;code:string;kind:string;value:number}>};
type Line={itemId:string;variantId?:string;quantity:number;addons:Addon[];note:string};
export default function PublicMenu({params}:{params:Promise<{slug:string}>}) {
 const [slug,setSlug]=useState("");const [menu,setMenu]=useState<Menu|null>(null);const [items,setItems]=useState<Item[]>([]);
 const [lines,setLines]=useState<Line[]>([]);const [category,setCategory]=useState("الكل");const [search,setSearch]=useState("");
 const [selectedVariants,setSelectedVariants]=useState<Record<string,string>>({});const [selectedAddons,setSelectedAddons]=useState<Record<string,string[]>>({});const [itemNotes,setItemNotes]=useState<Record<string,string>>({});
 const [name,setName]=useState("");const [phone,setPhone]=useState("");const [address,setAddress]=useState("");const [note,setNote]=useState("");
 const [mode,setMode]=useState("pickup");const [tableId,setTableId]=useState("");const [zoneId,setZoneId]=useState("");const [coupon,setCoupon]=useState("");
 const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [orderId,setOrderId]=useState("");const [orderStatus,setOrderStatus]=useState("");const [orderDriver,setOrderDriver]=useState("");const [rejectionReason,setRejectionReason]=useState("");const [rating,setRating]=useState(0);const [review,setReview]=useState("");
 useEffect(()=>{void params.then(({slug:s})=>{setSlug(s);fetch("/api/menu/"+encodeURIComponent(s)).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error);setMenu(d.menu);setItems(d.items);const q=new URLSearchParams(window.location.search);if(q.get("table")){setMode("dineIn");setTableId(q.get("table")||"");}}).catch(e=>setMessage(e.message));});},[params]);
 useEffect(()=>{if(!slug||!orderId)return;let active=true;const poll=async()=>{try{const r=await fetch("/api/menu/"+encodeURIComponent(slug)+"?orderId="+encodeURIComponent(orderId),{cache:"no-store"});const d=await r.json();if(active&&r.ok){setOrderStatus(d.status||"");setOrderDriver(d.driver||"");setRejectionReason(d.rejectionReason||"");}}catch{}};void poll();const timer=window.setInterval(()=>void poll(),8000);return()=>{active=false;window.clearInterval(timer);};},[slug,orderId]);
 const money=(v:number)=>formatMoney(v,menu?.currencyCode||"EGP");
 const categories=useMemo(()=>["الكل",...Array.from(new Set(items.map(i=>i.category)))],[items]);
 const zone=menu?.deliveryZones.find(z=>z.id===zoneId);
 const subtotal=lines.reduce((sum,l)=>{const item=items.find(i=>i.id===l.itemId);const variant=item?.variants.find(v=>v.id===l.variantId);return sum+((variant?.price??item?.price??0)+l.addons.reduce((a,b)=>a+b.price,0))*l.quantity;},0);
 const promotion=menu?.promotions.find(p=>p.code.toUpperCase()===coupon.trim().toUpperCase());
 const discount=promotion?Math.min(subtotal,promotion.kind==="fixed"?promotion.value:subtotal*Math.min(100,promotion.value)/100):0;
 const delivery=mode==="delivery"?(zone?.fee||0):0;const total=Math.max(0,subtotal-discount+delivery);
 function add(item:Item,variantId?:string){const variant=item.variants.find(v=>v.id===variantId);const available=variant?.stock??item.stock;const existing=lines.find(l=>l.itemId===item.id&&l.variantId===variantId);if((existing?.quantity||0)>=Math.min(99,available)){setMessage("الكمية المطلوبة أكبر من المتاح.");return;}const addons=item.addons.filter(a=>(selectedAddons[item.id]||[]).includes(a.id));setLines(old=>{const index=old.findIndex(l=>l.itemId===item.id&&l.variantId===variantId&&l.addons.map(a=>a.id).join(",")===addons.map(a=>a.id).join(",")&&l.note===(itemNotes[item.id]||""));if(index<0)return [...old,{itemId:item.id,variantId,quantity:1,addons,note:itemNotes[item.id]||""}];return old.map((l,i)=>i===index?{...l,quantity:l.quantity+1}:l);});}
 async function submit(){if(!menu?.acceptingOrders){setMessage("استقبال الطلبات متوقف حاليًا.");return;}if(!name.trim()||!phone.trim()||!lines.length){setMessage("أدخل الاسم ورقم الهاتف وأضف أصنافًا للسلة.");return;}if(mode==="dineIn"&&!tableId){setMessage("اختر رقم التربيزة.");return;}if(mode==="delivery"&&(!zoneId||address.trim().length<5)){setMessage("اختر منطقة التوصيل واكتب العنوان بالتفصيل.");return;}if(mode==="delivery"&&zone&&subtotal<zone.minimum){setMessage("الحد الأدنى لهذه المنطقة "+money(zone.minimum));return;}setBusy(true);try{const r=await fetch("/api/menu/"+encodeURIComponent(slug),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customerName:name,phone,address,note,lines,serviceType:mode,tableId,zoneId,couponCode:coupon})});const d=await r.json();if(!r.ok)throw new Error(d.error);setOrderId(d.orderId);setOrderStatus("اتبعث");setLines([]);setMessage("تم إرسال طلبك. رقم الطلب: "+d.orderId);}catch(e){setMessage(e instanceof Error?e.message:"تعذر إرسال الطلب.");}finally{setBusy(false);}}
 if(!menu)return <main dir="rtl" style={{padding:30,textAlign:"center"}}>{message||"جارٍ تحميل المنيو..."}</main>;
 const primary=menu.primaryColor||"#6d28d9";
 const statusLabels=["اتبعث","اتقبل","بيتحضر","جاهز","اتسلم"];
 const statusIndex=({ "جديد":0,"مقبول":1,"قيد التجهيز":2,"جاهز":3,"تم التسليم":4 } as Record<string,number>)[orderStatus]??(orderStatus==="اتبعث"?0:-1);
 async function orderAction(action:string,extra:Record<string,unknown>={}){if(!orderId)return;try{const r=await fetch("/api/menu/"+encodeURIComponent(slug),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,orderId,...extra})});const d=await r.json();if(!r.ok)throw new Error(d.error);setMessage(d.message||"تم إرسال الطلب.");}catch(e){setMessage(e instanceof Error?e.message:"تعذر تنفيذ الطلب.");}}
 async function sendRating(){if(!rating)return;await orderAction("rate-order",{rating,review});}
 const pageDir=menu.language==="en"?"ltr":"rtl";
 const visibleItems=items.filter(i=>(category==="الكل"||i.category===category)&&(!search||i.name.includes(search)||i.description.includes(search)));
 const itemCount=lines.reduce((sum,line)=>sum+line.quantity,0);
 const inputStyle:CSSProperties={width:"100%",boxSizing:"border-box",padding:"12px 14px",border:"1px solid #e5e7eb",borderRadius:12,fontSize:14,background:"#fff"};
 const panelStyle:CSSProperties={background:"#fff",border:"1px solid #ececf1",borderRadius:20,padding:18,boxShadow:"0 8px 28px rgba(24,24,40,.04)"};
 return <main lang={menu.language||"ar"} dir={pageDir} style={{minHeight:"100vh",background:"#f7f7fb",fontFamily:"Arial,sans-serif",color:"#202333",paddingBottom:30}}>
 <div style={{maxWidth:1120,margin:"auto",padding:"18px 16px 36px"}}>
   <header style={{borderRadius:24,overflow:"hidden",background:"#fff",border:"1px solid #ececf1",boxShadow:"0 12px 34px rgba(24,24,40,.06)",marginBottom:22}}>
     {menu.coverUrl&&<div style={{height:210,background:"#eee",overflow:"hidden"}}><img src={menu.coverUrl} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/></div>}
     <div style={{padding:"20px 22px",display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}>
       {menu.logoUrl&&<img src={menu.logoUrl} alt="" style={{width:76,height:76,borderRadius:20,objectFit:"cover",border:"1px solid #eee",background:"#fff"}}/>}
       <div style={{flex:1,minWidth:180}}>
         <h1 style={{fontSize:26,margin:"0 0 8px",fontWeight:800}}>{menu.title}</h1>
         <p style={{margin:0,color:"#667085",lineHeight:1.8}}>{[menu.address,menu.phone].filter(Boolean).join(" · ")}</p>
         {(menu.openingHours||menu.scheduleEnabled)&&<p style={{margin:"5px 0 0",color:"#667085",fontSize:13}}>{menu.openingHours||("مواعيد استقبال الطلبات: "+menu.openingTime+" - "+menu.closingTime)}</p>}
       </div>
       <span style={{padding:"8px 13px",borderRadius:30,fontSize:13,fontWeight:700,background:menu.acceptingOrders?"#ecfdf3":"#fff1f0",color:menu.acceptingOrders?"#067647":"#b42318"}}>{menu.acceptingOrders?"يستقبل الطلبات الآن":"استقبال الطلبات متوقف"}</span>
     </div>
     {menu.promotions.length>0&&<div style={{padding:"0 22px 18px",display:"flex",gap:9,flexWrap:"wrap"}}>{menu.promotions.map(p=><span key={p.id} style={{background:"#f5f1ff",borderRadius:12,padding:"9px 13px",color:primary,fontSize:13,fontWeight:700}}>{p.title}{p.code?" · "+p.code:""}</span>)}</div>}
   </header>
   {!menu.acceptingOrders&&<div role="status" style={{padding:14,background:"#fff1f0",border:"1px solid #fecdca",borderRadius:14,color:"#b42318",marginBottom:18}}>استقبال الطلبات متوقف حاليًا. يمكنك تصفح الأصناف، لكن لن تتمكن من إرسال طلب جديد.</div>}
   <section style={{display:"flex",alignItems:"end",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:12}}>
     <div><h2 style={{fontSize:22,margin:"0 0 5px"}}>قائمة الطعام</h2><p style={{margin:0,color:"#667085",fontSize:13}}>اختار الأصناف التي تريدها، ثم راجع طلبك قبل الإرسال.</p></div>
     <div style={{fontSize:13,color:"#667085"}}>{visibleItems.length} صنف</div>
   </section>
   <input aria-label="بحث في المنيو" placeholder="ابحث عن وجبة أو مشروب..." value={search} onChange={e=>setSearch(e.target.value)} style={inputStyle}/>
   <nav aria-label="أقسام المنيو" style={{display:"flex",gap:8,overflowX:"auto",padding:"13px 0 18px",position:"sticky",top:0,zIndex:5,background:"#f7f7fb"}}>
     {categories.map(c=><button key={c} onClick={()=>setCategory(c)} style={{padding:"10px 16px",borderRadius:30,border:category===c?"1px solid "+primary:"1px solid #e5e7eb",background:category===c?primary:"#fff",color:category===c?"#fff":"#344054",fontWeight:700,whiteSpace:"nowrap",cursor:"pointer"}}>{c}</button>)}
   </nav>
   {visibleItems.length===0?<div style={{...panelStyle,textAlign:"center",padding:32,color:"#667085"}}>لا توجد أصناف مطابقة للبحث أو القسم المحدد.</div>:
   <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,245px),1fr))",gap:16}}>
     {visibleItems.map(item=><article key={item.id} style={{background:"#fff",border:"1px solid #ececf1",borderRadius:20,overflow:"hidden",boxShadow:"0 5px 18px rgba(24,24,40,.035)",display:"flex",flexDirection:"column"}}>
       {item.imageUrl?<img src={item.imageUrl} alt={item.name} style={{width:"100%",height:174,objectFit:"cover",background:"#f2f2f4"}}/>:<div aria-hidden="true" style={{height:110,display:"grid",placeItems:"center",background:"#f3f0fa",color:primary,fontSize:34}}>✦</div>}
       <div style={{padding:15,display:"flex",flexDirection:"column",flex:1}}>
         <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:8}}><h3 style={{margin:"0 0 7px",fontSize:17}}>{item.name}</h3><strong style={{color:primary,whiteSpace:"nowrap"}}>{money(item.price)}</strong></div>
         {item.description&&<p style={{color:"#667085",fontSize:13,lineHeight:1.65,margin:"0 0 10px"}}>{item.description}</p>}
         {item.variants.length>0&&<label style={{fontSize:13,color:"#475467",marginTop:4}}>الحجم / الاختيار<select value={selectedVariants[item.id]||""} onChange={e=>setSelectedVariants(v=>({...v,[item.id]:e.target.value}))} style={{...inputStyle,marginTop:6}}><option value="">اختر الحجم</option>{item.variants.map(v=><option key={v.id} value={v.id} disabled={v.stock<1}>{v.name} · {money(v.price)}</option>)}</select></label>}
         {item.addons.length>0&&<div style={{marginTop:10}}><strong style={{fontSize:13}}>إضافات اختيارية</strong>{item.addons.map(a=><label key={a.id} style={{display:"flex",alignItems:"center",gap:7,fontSize:13,marginTop:7,color:"#475467"}}><input type="checkbox" checked={(selectedAddons[item.id]||[]).includes(a.id)} onChange={e=>setSelectedAddons(v=>({...v,[item.id]:e.target.checked?[...(v[item.id]||[]),a.id]:(v[item.id]||[]).filter(id=>id!==a.id)}))}/>{a.name} (+{money(a.price)})</label>)}</div>}
         <input aria-label={"ملاحظات "+item.name} placeholder="ملاحظات خاصة (اختياري)" value={itemNotes[item.id]||""} onChange={e=>setItemNotes(v=>({...v,[item.id]:e.target.value}))} style={{...inputStyle,marginTop:12,fontSize:13}}/>
         <button disabled={!item.available||item.stock<1||!menu.acceptingOrders||(item.variants.length>0&&!selectedVariants[item.id])} onClick={()=>add(item,selectedVariants[item.id]||undefined)} style={{width:"100%",padding:12,marginTop:11,border:0,borderRadius:12,background:(!item.available||item.stock<1)? "#e5e7eb":primary,color:(!item.available||item.stock<1)?"#667085":"#fff",fontWeight:700,cursor:"pointer"}}>{!item.available||item.stock<1?"غير متاح":"أضف إلى الطلب +"}</button>
       </div>
     </article>)}
   </section>}
   <section id="menu-cart" style={{...panelStyle,marginTop:24,scrollMarginTop:20}}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:14}}>
       <div><h2 style={{fontSize:21,margin:"0 0 5px"}}>مراجعة الطلب</h2><p style={{margin:0,color:"#667085",fontSize:13}}>راجع الكميات والإضافات ثم أدخل بيانات الاستلام.</p></div>
       <span style={{background:"#f3f0fa",color:primary,padding:"7px 12px",borderRadius:30,fontWeight:700,fontSize:13}}>{itemCount} قطعة</span>
     </div>
     {lines.length===0?<div style={{padding:18,textAlign:"center",border:"1px dashed #d0d5dd",borderRadius:14,color:"#667085"}}>لم تضف أي أصناف بعد. ارجع لقائمة الطعام واختر ما يناسبك.</div>:
       <div style={{display:"grid",gap:10}}>{lines.map((l,i)=>{const item=items.find(x=>x.id===l.itemId);const variant=item?.variants.find(v=>v.id===l.variantId);const unit=(variant?.price??item?.price??0)+l.addons.reduce((sum,a)=>sum+a.price,0);return <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"11px 0",borderBottom:"1px solid #f0f0f3",flexWrap:"wrap"}}>
         <div style={{minWidth:140,flex:1}}><strong>{item?.name||"صنف"}</strong><div style={{fontSize:12,color:"#667085",marginTop:4}}>{[variant?.name,l.addons.map(a=>a.name).join("، "),l.note].filter(Boolean).join(" · ")}</div><small style={{color:"#667085"}}>{money(unit)} للقطعة</small></div>
         <div style={{display:"flex",alignItems:"center",gap:8}}><button aria-label="تقليل الكمية" onClick={()=>setLines(old=>old.map((x,n)=>n===i?{...x,quantity:Math.max(1,x.quantity-1)}:x))} style={{width:32,height:32,border:"1px solid #e5e7eb",borderRadius:9,background:"#fff"}}>−</button><b>{l.quantity}</b><button aria-label="زيادة الكمية" onClick={()=>setLines(old=>old.map((x,n)=>n===i?{...x,quantity:Math.min(99,x.quantity+1)}:x))} style={{width:32,height:32,border:"1px solid #e5e7eb",borderRadius:9,background:"#fff"}}>+</button><button onClick={()=>setLines(old=>old.filter((_,n)=>n!==i))} style={{border:0,background:"transparent",color:"#b42318",padding:6}}>حذف</button></div>
       </div>;})}</div>}
     <h3 style={{fontSize:16,margin:"20px 0 10px"}}>1. طريقة الاستلام</h3>
     <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:9}}>{([{id:"dineIn",label:"تناول داخل المكان",enabled:menu.serviceModes?.dineIn},{id:"pickup",label:"استلام من المحل",enabled:menu.serviceModes?.pickup},{id:"delivery",label:"توصيل للعنوان",enabled:menu.serviceModes?.delivery}] as const).filter(m=>m.enabled!==false).map(m=><button key={m.id} onClick={()=>setMode(m.id)} style={{padding:12,borderRadius:12,border:mode===m.id?"2px solid "+primary:"1px solid #e5e7eb",background:mode===m.id?"#f5f1ff":"#fff",color:mode===m.id?primary:"#344054",fontWeight:700}}>{m.label}</button>)}</div>
     {mode==="dineIn"&&<label style={{display:"block",marginTop:12,fontSize:13}}>رقم الطاولة<select value={tableId} onChange={e=>setTableId(e.target.value)} style={{...inputStyle,marginTop:6}}><option value="">اختر الطاولة</option>{menu.tables.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
     {mode==="delivery"&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,marginTop:12}}><label style={{fontSize:13}}>منطقة التوصيل<select value={zoneId} onChange={e=>setZoneId(e.target.value)} style={{...inputStyle,marginTop:6}}><option value="">اختر المنطقة</option>{menu.deliveryZones.map(z=><option key={z.id} value={z.id}>{z.name} · رسوم {money(z.fee)} · حد أدنى {money(z.minimum)}</option>)}</select></label><label style={{fontSize:13}}>العنوان بالتفصيل<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="الشارع ورقم العقار والعلامة المميزة" style={{...inputStyle,marginTop:6}}/></label></div>}
     <h3 style={{fontSize:16,margin:"20px 0 10px"}}>2. بيانات التواصل</h3>
     <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
       <label style={{fontSize:13}}>الاسم<input value={name} onChange={e=>setName(e.target.value)} placeholder="اسمك" style={{...inputStyle,marginTop:6}}/></label>
       <label style={{fontSize:13}}>رقم الهاتف<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="رقم يمكن التواصل عليه" style={{...inputStyle,marginTop:6}}/></label>
       <label style={{fontSize:13}}>كود الخصم (اختياري)<input value={coupon} onChange={e=>setCoupon(e.target.value.toUpperCase())} placeholder="أدخل الكود" style={{...inputStyle,marginTop:6}}/></label>
       <label style={{fontSize:13}}>ملاحظات الطلب<input value={note} onChange={e=>setNote(e.target.value)} placeholder="أي تعليمات إضافية" style={{...inputStyle,marginTop:6}}/></label>
     </div>
     <div style={{marginTop:18,padding:15,background:"#f8f7fb",borderRadius:14,lineHeight:2}}>
       <div style={{display:"flex",justifyContent:"space-between"}}><span>قيمة الأصناف</span><b>{money(subtotal)}</b></div>
       <div style={{display:"flex",justifyContent:"space-between"}}><span>الخصم</span><b>{money(discount)}</b></div>
       <div style={{display:"flex",justifyContent:"space-between"}}><span>رسوم التوصيل</span><b>{money(delivery)}</b></div>
       <div style={{display:"flex",justifyContent:"space-between",borderTop:"1px solid #e4e1eb",paddingTop:10,marginTop:7,fontSize:19}}><strong>الإجمالي</strong><strong style={{color:primary}}>{money(total)}</strong></div>
     </div>
     <button disabled={busy||!menu.acceptingOrders||!lines.length} onClick={()=>void submit()} style={{width:"100%",padding:15,marginTop:14,border:0,borderRadius:13,background:(!menu.acceptingOrders||!lines.length)?"#d0d5dd":primary,color:"#fff",fontWeight:800,fontSize:16,cursor:"pointer"}}>{busy?"جارٍ إرسال الطلب...":"تأكيد الطلب وإرساله"}</button>
     {message&&<p role="status" style={{padding:12,background:"#f5f1ff",borderRadius:10,color:"#493080",lineHeight:1.6}}>{message}</p>}
   </section>
   {orderId&&<section style={{...panelStyle,marginTop:18}}><h2 style={{marginTop:0}}>متابعة طلبك</h2><p>رقم الطلب: <strong>{orderId}</strong></p><div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{statusLabels.map((s,i)=><span key={s} style={{padding:"8px 11px",borderRadius:20,background:i<=statusIndex?"#e8ddff":"#f2f2f2",color:i<=statusIndex?primary:"#777",fontSize:13}}>{s}</span>)}</div><p style={{color:"#667085",fontSize:13}}>تتحدث الحالة تلقائيًا عند تحديثها من المحل.</p>{orderStatus==="ملغي"&&<p style={{color:"#b42318"}}>تم رفض الطلب: {rejectionReason||"يرجى التواصل مع المحل."}</p>}{orderDriver&&<p>مندوب التوصيل: {orderDriver}</p>}{mode==="dineIn"&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}><button onClick={()=>void orderAction("waiter-call")}>طلب الويتر</button><button onClick={()=>void orderAction("request-bill")}>طلب الحساب</button></div>}{orderStatus==="تم التسليم"&&<div style={{marginTop:14}}><h3>قيّم تجربتك</h3><div>{[1,2,3,4,5].map(n=><button key={n} onClick={()=>setRating(n)} style={{fontSize:24,color:n<=rating?"#d99b00":"#aaa",border:0,background:"transparent"}}>★</button>)}</div><textarea value={review} onChange={e=>setReview(e.target.value)} placeholder="تعليقك (اختياري)" style={{...inputStyle,marginTop:8}}/><button onClick={()=>void sendRating()} style={{marginTop:8,padding:10,borderRadius:10,border:0,background:primary,color:"#fff"}}>إرسال التقييم</button></div>}</section>}
   <footer style={{textAlign:"center",color:"#98a2b3",fontSize:12,padding:"22px 0 0"}}>نتمنى لك تجربة طيبة</footer>
 </div>
 {itemCount>0&&<button onClick={()=>document.getElementById("menu-cart")?.scrollIntoView({behavior:"smooth",block:"start"})} style={{position:"fixed",bottom:16,left:16,zIndex:20,padding:"13px 18px",border:0,borderRadius:30,background:primary,color:"#fff",fontWeight:800,boxShadow:"0 8px 24px rgba(0,0,0,.2)"}}>عرض الطلب · {itemCount} قطعة · {money(total)}</button>}
 </main>;
}
