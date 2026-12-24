import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultSnapshot, applyShopOperation, normaliseSnapshot } from "../lib/shop-data.ts";
import { transitionPublicMenuOrder } from "../lib/menu-order-workflow.ts";

const at = new Date("2026-12-14T10:00:00.000Z");
const operation = (type,payload,id) => ({type,payload,id,createdAt:at.toISOString()});
const transition = (snapshot,order,status,paymentAccount,at) => transitionPublicMenuOrder(
  snapshot,order,status,paymentAccount,{applyShopOperation,normaliseSnapshot},at
);
function seeded() {
  let snapshot=createDefaultSnapshot();
  snapshot=applyShopOperation(snapshot,operation("item.save",{item:{
    id:"menu-item-1",code:"MENU-1",n:"منتج من المنيو",bar:"62210001",cat:"عام",unit:"قطعة",
    cost:40,price:100,min:0,stock:{"branch-main":5},variants:[]
  }},"seed-menu-item"));
  return snapshot;
}
function order(overrides={}) {
 return {id:"menu-order-123",branchId:"branch-main",customerName:"عميل المنيو",phone:"01000000000",address:"شارع 1",lines:[{itemId:"menu-item-1",name:"منتج من المنيو",quantity:2,price:100}],total:200,status:"جديد",...overrides};
}

test("accepting a public menu order creates one sale invoice and reduces branch stock",()=>{
 const result=transition(seeded(),order(),"قيد التجهيز",-1,at);
 assert.equal(result.snapshot.docs.length,1);
 assert.equal(result.snapshot.docs[0].name,"المبيعات");
 assert.equal(result.snapshot.docs[0].total,200);
 assert.equal(result.snapshot.docs[0].pay,-1);
 assert.equal(result.snapshot.items[0].stock["branch-main"],3);
 assert.equal(result.snapshot.parties.find(p=>p.phone==="01000000000").bal,200);
 assert.equal(result.operations.filter(op=>op.type==="invoice.create").length,1);
 assert.ok(result.patch.invoiceId);
});

test("delivering a prepared order can collect cash and settle its linked invoice once",()=>{
 const prepared=transition(seeded(),order(),"قيد التجهيز",-1,at);
 const ready=transition(prepared.snapshot,{...order(),...prepared.patch},"جاهز",-1,new Date("2026-12-14T10:05:00.000Z"));
 const savedOrder={...order(),...prepared.patch,...ready.patch};
 const delivered=transition(ready.snapshot,savedOrder,"تم التسليم",0,new Date("2026-12-14T10:10:00.000Z"));
 assert.equal(delivered.snapshot.docs[0].paidAmount,200);
 assert.equal(delivered.snapshot.balances[0],200);
 assert.equal(delivered.snapshot.parties.find(p=>p.phone==="01000000000").bal,0);
 assert.equal(delivered.snapshot.vouchers.length,1);
 assert.equal(delivered.operations.filter(op=>op.type==="voucher.create").length,1);
});

test("delivering an order without collecting leaves the customer balance outstanding",()=>{
 const prepared=transition(seeded(),order(),"قيد التجهيز",-1,at);
 const ready=transition(prepared.snapshot,{...order(),...prepared.patch},"جاهز",-1,new Date("2026-12-14T10:05:00.000Z"));
 const savedOrder={...order(),...prepared.patch,...ready.patch};
 const delivered=transition(ready.snapshot,savedOrder,"تم التسليم",-1,new Date("2026-12-14T10:10:00.000Z"));
 assert.equal(delivered.snapshot.docs[0].paidAmount,0);
 assert.equal(delivered.snapshot.balances[0],0);
 assert.equal(delivered.snapshot.parties.find(p=>p.phone==="01000000000").bal,200);
 assert.equal(delivered.operations.filter(op=>op.type==="voucher.create").length,0);
 assert.equal(delivered.patch.paymentStatus,"آجل / لم يتم التحصيل");
});

test("order workflow rejects skipping preparation and prevents cancellation after stock is posted",()=>{
 assert.throws(()=>transition(seeded(),order(),"تم التسليم",0,at),/لا يمكن نقل الطلب/);
 const prepared=transition(seeded(),order(),"قيد التجهيز",-1,at);
 assert.throws(()=>transition(prepared.snapshot,{...order(),...prepared.patch},"ملغي",-1,at),/لا يمكن نقل الطلب/);
});

test("insufficient inventory prevents order conversion without changing the source snapshot",()=>{
 const snapshot=seeded();
 assert.throws(()=>transition(snapshot,order({lines:[{itemId:"menu-item-1",name:"منتج من المنيو",quantity:9,price:100}],total:900}),"قيد التجهيز",-1,at),/الكمية المطلوبة أكبر من المخزون/);
 assert.equal(snapshot.docs.length,0);
 assert.equal(snapshot.items[0].stock["branch-main"],5);
});

test("a changed product price blocks processing until the customer confirms the new price",()=>{
 const snapshot=seeded();
 snapshot.items[0].price=125;
 assert.throws(()=>transition(snapshot,order(),"قيد التجهيز",-1,at),/تغير سعر أحد الأصناف/);
 assert.equal(snapshot.docs.length,0);
});

test("digital menu endpoint checks both module permission and treasury branch scope", () => {
  const source = readFileSync(new URL("../app/api/menu/manage/route.ts", import.meta.url), "utf8");
  assert.match(source, /canAccessBranchOperation\(currentSnapshot, access, operation\)/);
  assert.match(source, /operation\.type === "voucher\.create"[\s\S]*?canApplyOperation[\s\S]*?canAccessBranchOperation/);
});

test("public invoice and menu API failures use generic non-cacheable responses", () => {
  const invoice = readFileSync(new URL("../app/api/invoice/[token]/route.ts", import.meta.url), "utf8");
  const menu = readFileSync(new URL("../app/api/menu/[slug]/route.ts", import.meta.url), "utf8");
  const license = readFileSync(new URL("../app/api/license/check/route.ts", import.meta.url), "utf8");
  assert.match(invoice, /Cache-Control.*no-store/);
  assert.match(invoice, /تعذر تحميل الفاتورة الآن/);
  assert.match(menu, /تعذر تحميل المنيو الآن/);
  assert.match(menu, /تعذر استقبال الطلب الآن/);
  assert.match(license, /تعذر التحقق من ترخيص الجهاز حاليًا/);
  assert.doesNotMatch(license, /error:\s*message\s*,\s*\{\s*status:\s*503/);
});

test("digital menu invoice includes coupon discount and delivery fee",()=>{
 const result=transition(seeded(),order({total:210,discount:10,deliveryFee:20}),"قيد التجهيز",-1,at);
 assert.equal(result.snapshot.docs[0].disc,10);
 assert.equal(result.snapshot.docs[0].total,210);
 assert.equal(result.snapshot.docs[0].shippingFee,20);
 assert.equal(result.snapshot.items[0].stock["branch-main"],3);
});

test("digital menu add-ons are included in invoice line price without changing stock quantity",()=>{
 const result=transition(seeded(),order({total:240,deliveryFee:20,lines:[{itemId:"menu-item-1",name:"منتج من المنيو",quantity:2,price:100,extraPrice:20,addons:[{id:"cheese",name:"جبنة إضافية",price:20}],note:"بدون بصل"}]}),"قيد التجهيز",-1,at);
 assert.equal(result.snapshot.docs[0].cart[0].p,120);
 assert.equal(result.snapshot.docs[0].cart[0].description,"جبنة إضافية · بدون بصل");
 assert.equal(result.snapshot.docs[0].shippingFee,20);
 assert.equal(result.snapshot.items[0].stock["branch-main"],3);
});
test("public menu exposes waiter, bill, rating and item configuration workflows",()=>{
 const source=readFileSync(new URL("../app/api/menu/[slug]/route.ts",import.meta.url),"utf8");
 assert.match(source,/waiter-call/);
 assert.match(source,/request-bill/);
 assert.match(source,/rate-order/);
 assert.match(source,/settings\.visible !== false/);
 assert.match(source,/settings\.available !== false/);
});
