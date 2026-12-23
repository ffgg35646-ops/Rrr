"use client";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/shop-data";
type Invoice = { storeName:string; code:string; date:string; total:number; discount:number; customer:string; currencyCode?:string; lines:Array<{name:string;quantity:number;price:number}> };
export default function SharedInvoice({ params }: { params: Promise<{ token:string }> }) {
  const [invoice,setInvoice]=useState<Invoice|null>(null); const [error,setError]=useState("");
  const money=(value:number)=>formatMoney(value,invoice?.currencyCode||"EGP");
  useEffect(()=>{ let live=true; void params.then(({token})=>fetch("/api/invoice/"+encodeURIComponent(token)).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"تعذر تحميل الفاتورة");return d.invoice;}).then(v=>{if(live)setInvoice(v);}).catch(e=>{if(live)setError(e.message);})); return ()=>{live=false};},[params]);
  if(error)return <main dir="rtl" style={{padding:32,textAlign:"center"}}>{error}</main>;
  if(!invoice)return <main dir="rtl" style={{padding:32,textAlign:"center"}}>جارٍ تحميل الفاتورة...</main>;
  return <main dir="rtl" style={{maxWidth:720,margin:"32px auto",padding:24,fontFamily:"Arial",background:"#fff",color:"#111",border:"1px solid #ddd",borderRadius:12}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><h1>{invoice.storeName}</h1><h2>فاتورة بيع</h2></div><button onClick={()=>window.print()} style={{padding:"10px 18px"}}>طباعة / PDF</button></div>
    <p>رقم الفاتورة: {invoice.code}<br/>التاريخ: {invoice.date}<br/>العميل: {invoice.customer}</p>
    <table style={{width:"100%",borderCollapse:"collapse"}}><thead><tr><th style={{textAlign:"right",padding:8,borderBottom:"1px solid #ccc"}}>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>{invoice.lines.map((line,i)=><tr key={i}><td style={{padding:8,borderBottom:"1px solid #eee"}}>{line.name}</td><td>{line.quantity}</td><td>{money(line.price)}</td><td>{money(line.price*line.quantity)}</td></tr>)}</tbody></table>
    <p>الخصم: {money(invoice.discount)}<br/><strong>الإجمالي: {money(invoice.total)}</strong></p>
    <style>{'@media print{button{display:none}main{border:0!important;margin:0!important}}'}</style>
  </main>;
}