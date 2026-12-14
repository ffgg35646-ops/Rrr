import test from "node:test";
import assert from "node:assert/strict";
import { buildBusinessSystemReport } from "../lib/business-system-reports.ts";

const modules=[
 {key:"module-01",label:"لوحة التحكم"},
 {key:"module-02",label:"العملاء"},
 {key:"module-03",label:"المبيعات"},
 {key:"module-10",label:"التقارير"}
];

test("business reports aggregate persisted module rows instead of creating report records",()=>{
 const result=buildBusinessSystemReport({
  "module-02":[
   {id:"p1",name:"عميل 1",date:"2026-12-01",status:"نشط"},
   {id:"p2",name:"عميل 2",createdAt:"2026-12-05T10:00:00.000Z",status:"نشط"}
  ],
  "module-03":[{id:"s1",invoiceNo:"INV-1",date:"2026-12-04",total:250,paid:100,status:"مدفوعة"}]
 },modules);
 assert.equal(result.count,3);
 assert.equal(result.total,250);
 assert.equal(result.sections.length,2);
 assert.equal(result.entries.length,3);
});

test("business report date filters include both endpoints and exclude undated records",()=>{
 const result=buildBusinessSystemReport({
  "module-02":[
   {id:"before",date:"2026-11-30",amount:10},
   {id:"from",date:"2026-12-01",amount:20},
   {id:"to",date:"2026-12-10",amount:30},
   {id:"after",date:"2026-12-11",amount:40},
   {id:"undated",name:"بدون تاريخ",amount:50}
  ]
 },modules,"2026-12-01","2026-12-10");
 assert.deepEqual(result.entries.map(row=>row.id),["to","from"]);
 assert.equal(result.count,2);
 assert.equal(result.total,50);
});

test("business report supports filtering a single module and resolves record labels",()=>{
 const result=buildBusinessSystemReport({
  "module-02":[{id:"p1",name:"أحمد",date:"2026-12-01"}],
  "module-03":[{id:"s1",code:"INV-55",date:"2026-12-02",amount:75}]
 },modules,"","","module-03");
 assert.equal(result.sections.length,1);
 assert.equal(result.sections[0].label,"المبيعات");
 assert.equal(result.entries[0].label,"INV-55");
 assert.equal(result.total,75);
});
