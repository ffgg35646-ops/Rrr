import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
const op=(type,payload,id)=>({id,type,payload,createdAt:"2026-12-14T12:00:00.000Z"});
function seeded(stock=0){return applyShopOperation(createDefaultSnapshot(),op("item.save",{item:{id:"item-delete-1",code:"DEL-001",n:"صنف اختبار",bar:"6221234567890",cat:"اختبار",unit:"قطعة",cost:10,price:15,min:0,stock:{"branch-main":stock},variants:[]}},"seed"));}
test("unused zero-stock item can be permanently deleted",()=>{let s=seeded();s=applyShopOperation(s,op("item.delete",{itemId:"item-delete-1"},"delete"));assert.equal(s.items.length,0);});
test("stocked item cannot be permanently deleted",()=>{const s=seeded(4);assert.throws(()=>applyShopOperation(s,op("item.delete",{itemId:"item-delete-1"},"delete-stocked")),/له رصيدًا/);assert.equal(s.items.length,1);});
test("item referenced by an invoice cannot be permanently deleted",()=>{const s=seeded();s.docs.push({id:"old-invoice",cart:[{itemId:"item-delete-1",q:1,p:15}]});assert.throws(()=>applyShopOperation(s,op("item.delete",{itemId:"item-delete-1"},"delete-invoice")),/مرتبط بفواتير/);});
test("driving-school certificates require completed training, attendance and passed theory/practical exams",()=>{
 let s=createDefaultSnapshot();
 s.systemSettings.preferences={...s.systemSettings.preferences,businessSystems:{"driving-school":{
  "module-02":[{id:"trainee-1",traineeNo:"T-1",name:"متدرب",nationalId:"123",registrationDate:"2026-01-01",status:"مكتمل"}],
  "module-03":[{id:"instructor-1",name:"مدرب",status:"متاح"}],
  "module-04":[{id:"vehicle-1",vehicle:"سيارة",plateNo:"س-1",status:"جاهزة"}],
  "module-05":[{id:"lesson-1",trainee:"متدرب",instructor:"مدرب",vehicle:"سيارة",lessonNo:"L-1",lessonDate:"2026-12-10",startTime:"10:00",endTime:"12:00",hours:2}],
  "module-06":[{id:"curriculum-1",lessonNo:"L-1",title:"تدريب قيادة",duration:120,content:"تدريب عملي"}],
  "module-07":[{id:"attendance-1",trainee:"متدرب",instructor:"مدرب",lessonNo:"L-1",lessonDate:"2026-12-10",hours:2,attendance:"حضر"}],
  "module-08":[{id:"exam-1",trainee:"متدرب",examDate:"2026-12-11",examType:"نظري",score:90,result:"ناجح"},{id:"exam-2",trainee:"متدرب",examDate:"2026-12-12",examType:"عملي",score:95,result:"ناجح"}],
  "module-09":[],
  "module-10":[]
 }}};
 const record={id:"cert-1",certificateNo:"DS-2026-001",trainee:"متدرب",nationalId:"123",program:"تدريب قيادة",completionDate:"2026-12-13",hours:2,instructor:"مدرب",result:"ناجح",issuedAt:"2026-12-14",issuedBy:"مدرسة"};
 s=applyShopOperation(s,op("business.record.save",{systemKey:"driving-school",moduleKey:"module-10",record},"save-cert"));
 const rows=s.systemSettings.preferences.businessSystems["driving-school"]["module-10"];
 assert.equal(rows.length,1);assert.equal(rows[0].certificateNo,"DS-2026-001");
 assert.throws(()=>applyShopOperation(s,op("business.record.save",{systemKey:"driving-school",moduleKey:"module-10",record:{...record,id:"cert-2"}},"save-duplicate")),/رقم الشهادة مسجل بالفعل/);
 assert.throws(()=>applyShopOperation(s,op("business.record.save",{systemKey:"driving-school",moduleKey:"module-10",record:{...record,id:"cert-3",nationalId:"999"}},"save-id-mismatch")),/رقم الهوية/);
 assert.throws(()=>applyShopOperation(s,op("business.record.save",{systemKey:"driving-school",moduleKey:"module-10",record:{...record,id:"cert-4",hours:3}},"save-too-many-hours")),/ساعات الحضور/);
});
