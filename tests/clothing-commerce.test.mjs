import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const op = (type, payload, id) => ({ id, type, payload, createdAt: "2026-12-13T12:00:00.000Z" });
const withTestItem = () => applyShopOperation(createDefaultSnapshot(), op("item.save", {
  item: { id: "item-1", code: "1001", n: "صنف اختبار", bar: "6220001001", cat: "اختبار", unit: "قطعة", cost: 18, price: 25, min: 10, stock: { "branch-main": 40 } }
}, "seed-test-item"));

test("clothing delivery order validates address and posts a sale when delivered", () => {
  let state = withTestItem();
  const order = { id:"ship-1", code:"SHP-000001", partyId:"party-cash", phone:"01000000000", address:"طنطا - شارع البحر", branchId:"branch-main",
    lines:[{itemId:"item-1",q:2,p:25,cost:18}], shippingFee:40, total:90, status:"جديد", company:"", trackingNo:"", notes:"", createdAt:"" };
  state = applyShopOperation(state, op("delivery.create", {order}, "ship-create"));
  assert.equal(state.deliveryOrders.length,1);
  assert.equal(state.items.find(x=>x.id==="item-1").stock["branch-main"],40);
  state = applyShopOperation(state, op("delivery.update", {orderId:"ship-1",status:"قيد التجهيز"}, "ship-pack"));
  state = applyShopOperation(state, op("delivery.update", {orderId:"ship-1",status:"خرج للشحن"}, "ship-out"));
  state = applyShopOperation(state, op("delivery.update", {orderId:"ship-1",status:"تم التسليم"}, "ship-delivered"));
  assert.equal(state.deliveryOrders[0].status,"تم التسليم");
  assert.equal(state.docs.length,1);
  assert.equal(state.docs[0].total,90);
  assert.equal(state.items.find(x=>x.id==="item-1").stock["branch-main"],38);
  assert.equal(state.parties.find(x=>x.id==="party-cash").bal,90);
  assert.throws(()=>applyShopOperation(state,op("delivery.update",{orderId:"ship-1",status:"ملغي"},"ship-cancel")),/تم تسليمه/);
});

test("promotions validate value, target, and date range", () => {
  let state=createDefaultSnapshot();
  const promotion={id:"offer-1",name:"خصم الصيف",kind:"p",value:15,target:"all",targetId:"",startsAt:"2026-12-01",endsAt:"2026-12-31",active:true};
  state=applyShopOperation(state,op("promotion.save",{promotion},"offer-save"));
  assert.equal(state.clothingPromotions[0].value,15);
  assert.throws(()=>applyShopOperation(state,op("promotion.save",{promotion:{...promotion,id:"bad",value:150}},"offer-bad")),/قيمة العرض/);
});

test("cashier discount limit blocks unauthorized discount and accepts manager approval", () => {
  let state=withTestItem();
  state=applyShopOperation(state,op("cashier.discount.limit",{percent:10},"discount-limit"));
  const invoice={id:"sale-disc",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:6,total:44,refId:null,sellerId:null,pay:-1,paidAmount:0,date:"2026-12-13",hour:12,createdAt:""};
  assert.throws(()=>applyShopOperation(state,op("invoice.create",{invoice},"discount-rejected")),/اعتماد مدير/);
  state=applyShopOperation(state,op("invoice.create",{invoice:{...invoice,id:"sale-disc-approved",discountApprovedBy:"manager"}},"discount-approved"));
  assert.equal(state.docs[0].disc,6);
});

test("capital additions and withdrawals reconcile cash and preserve a movement trail", () => {
  let state=createDefaultSnapshot();
  const start=state.balances[0];
  state=applyShopOperation(state,op("capital.move",{kind:"إضافة",amount:1000,account:0,note:"رأس مال افتتاحي"},"capital-add"));
  assert.equal(state.balances[0],start+1000);
  state=applyShopOperation(state,op("capital.move",{kind:"سحب",amount:250,account:0,note:"سحب مالك"},"capital-withdraw"));
  assert.equal(state.balances[0],start+750);
  assert.equal(state.capitalMovements.length,2);
  assert.throws(()=>applyShopOperation(state,op("capital.move",{kind:"سحب",amount:999999,account:0},"capital-too-much")),/لا يكفي/);
});


test("shipment tracking metadata updates only the selected order", () => {
  let state = withTestItem();
  const makeOrder = (id, code) => ({
    id, code, partyId:"party-cash", phone:"01000000000", address:"طنطا",
    branchId:"branch-main", lines:[{itemId:"item-1",q:1,p:25,cost:18}],
    shippingFee:0, status:"جديد", company:"", trackingNo:"", notes:""
  });
  state = applyShopOperation(state, op("delivery.create", {order:makeOrder("ship-a","SHP-000001")}, "ship-a-create"));
  state = applyShopOperation(state, op("delivery.create", {order:makeOrder("ship-b","SHP-000002")}, "ship-b-create"));
  state = applyShopOperation(state, op("delivery.update", {
    orderId:"ship-a", status:"قيد التجهيز", company:"شركة أ", trackingNo:"TRACK-A"
  }, "ship-a-update"));
  assert.deepEqual(
    state.deliveryOrders.map(order => [order.id, order.company, order.trackingNo]),
    [["ship-b", "", ""], ["ship-a", "شركة أ", "TRACK-A"]]
  );
});

test("clothing shipment UI keeps tracking fields keyed by order and handles failed actions", () => {
  const source = readFileSync(new URL("../components/clothing-commerce-screen.tsx", import.meta.url), "utf8");
  assert.match(source, /companyByOrder\[o\.id\]/);
  assert.match(source, /trackingByOrder\[o\.id\]/);
  assert.match(source, /nextShipmentStatuses\(o\.status\)/);
  assert.match(source, /onClick=\{\(\)=>updateOrder\(o\.id,o\.status\)\}/);
  assert.match(source, /company:companyByOrder\[orderId\]/);
  assert.match(source, /catch \(error\) \{ setMessage\(getUserFacingError\(error,/);
  assert.doesNotMatch(source, /setCompany\(company\)/);
  assert.doesNotMatch(source, /setTrackingNo\(trackingNo\)/);
});


test("clothing delivery uses catalog prices, applies the best matching promotion once and tags the sale", () => {
  let state = withTestItem();
  const promotions = [
    {id:"offer-percent",name:"خصم 20%",kind:"p",value:20,target:"all",targetId:"",startsAt:"2026-12-01",endsAt:"2026-12-31",active:true},
    {id:"offer-fixed",name:"خصم 7",kind:"v",value:7,target:"item",targetId:"item-1",startsAt:"2026-12-01",endsAt:"2026-12-31",active:true}
  ];
  for (const promotion of promotions) state = applyShopOperation(state,op("promotion.save",{promotion},"save-"+promotion.id));
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:{
    id:"forged-clothing-discount",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:20,total:30,sourceSystem:"clothing",
    refId:null,sellerId:null,pay:-1,paidAmount:0,date:"2026-12-14",hour:10,createdAt:""
  }},"forged-clothing-discount-op")),/الخصم اليدوي تجاوز الحد/);
  const order = {id:"ship-promo",code:"SHP-PROMO",partyId:"party-cash",phone:"01000000000",address:"طنطا",branchId:"branch-main",
    lines:[{itemId:"item-1",q:2,p:0,cost:0}],shippingFee:40,sourceSystem:"clothing",status:"جديد",company:"",trackingNo:"",notes:""};
  state = applyShopOperation(state,op("delivery.create",{order},"ship-promo-create"));
  assert.equal(state.deliveryOrders[0].lines[0].p,25);
  assert.equal(state.deliveryOrders[0].lines[0].cost,18);
  assert.equal(state.deliveryOrders[0].discountTotal,14);
  assert.equal(state.deliveryOrders[0].total,76);
  state = applyShopOperation(state,op("delivery.update",{orderId:"ship-promo",status:"قيد التجهيز"},"ship-promo-pack"));
  state = applyShopOperation(state,op("delivery.update",{orderId:"ship-promo",status:"خرج للشحن"},"ship-promo-out"));
  state = applyShopOperation(state,op("delivery.update",{orderId:"ship-promo",status:"تم التسليم"},"ship-promo-delivered"));
  assert.equal(state.docs[0].disc,14);
  assert.equal(state.docs[0].total,76);
  assert.equal(state.docs[0].sourceSystem,"clothing");
});

test("clothing promotions are trusted only through a delivered server-linked order", () => {
  let state = withTestItem();
  state.items[0].price = 100;
  state.systemSettings.preferences.sales = { ...state.systemSettings.preferences.sales, allowEditPrice: false };
  state.systemSettings.preferences.cashierDiscountLimitPercent = 10;
  state = applyShopOperation(state,op("promotion.save",{promotion:{
    id:"offer-20",name:"عرض 20%",kind:"p",value:20,target:"all",targetId:"",
    startsAt:"2026-12-01",endsAt:"2026-12-31",active:true
  }},"offer-20-save"));
  const deliveryOrder = (id,invoiceId) => ({
    id,invoiceId,code:"SHP-"+id,partyId:"party-cash",phone:"01000000000",address:"طنطا",branchId:"branch-main",
    lines:[{itemId:"item-1",q:1,p:100,cost:18}],shippingFee:0,discountTotal:20,total:80,sourceSystem:"clothing",
    status:"تم التسليم",company:"",trackingNo:"",notes:"",createdAt:"2026-12-14"
  });
  const makeInvoice = (id,disc,deliveryOrderId,price=100) => ({
    id,deliveryOrderId,name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:price,cost:18}],disc,total:price-disc,
    sourceSystem:"clothing",refId:null,sellerId:null,pay:-1,paidAmount:0,
    date:"2026-12-14",hour:10,createdAt:""
  });
  state.deliveryOrders.push(deliveryOrder("delivery-offer","promo-delivery-invoice"));
  state = applyShopOperation(state,op("invoice.create",{invoice:makeInvoice("promo-delivery-invoice",20,"delivery-offer")},"promo-delivery-post"));
  assert.equal(state.docs[0].disc,20);
  assert.equal(state.docs[0].total,80);
  // A regular clothing sale already uses the discounted unit price; an extra manual discount is not exempt.
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:makeInvoice("regular-clothing-sale",15,undefined,80)},"regular-clothing-manual-discount")),/الخصم اليدوي تجاوز الحد/);
  // A mismatched/missing delivery link cannot claim a promotion exemption.
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:makeInvoice("forged-delivery-link",0,"missing-order")},"forged-delivery-link-op")),/فاتورة الشحن لا تطابق/);
  state.deliveryOrders.push(deliveryOrder("delivery-over-limit","promo-delivery-over-limit"));
  assert.throws(() => applyShopOperation(state,op("invoice.create",{invoice:makeInvoice("promo-delivery-over-limit",35,"delivery-over-limit")},"promo-delivery-over-limit-op")),/الخصم اليدوي تجاوز الحد/);
});

test("clothing sales returns inherit the source activity tag for accurate reporting", () => {
  let state = withTestItem();
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"clothing-sale-source",code:"CL-001",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:2,p:25,cost:18}],disc:0,total:50,sourceSystem:"clothing",
    refId:null,sellerId:null,pay:0,paidAmount:50,paymentParts:[{account:0,amount:50}],date:"2026-12-14",hour:10,createdAt:""
  }},"clothing-sale-source-op"));
  state = applyShopOperation(state,op("invoice.create",{invoice:{
    id:"clothing-return-source",code:"CL-RET-001",name:"مرتجع مبيعات",partyId:"party-cash",branchId:"branch-main",
    cart:[{itemId:"item-1",q:1,p:25,cost:18}],disc:0,total:25,refId:"clothing-sale-source",
    sellerId:null,pay:0,paidAmount:0,reason:"عيب",date:"2026-12-14",hour:11,createdAt:""
  }},"clothing-return-source-op"));
  assert.equal(state.docs[0].sourceSystem,"clothing");
});

test("clothing shipment states cannot skip steps or cancel after dispatch", () => {
  let state = withTestItem();
  const order = {
    id:"ship-state-1",code:"SHP-STATE-1",partyId:"party-cash",phone:"01000000000",
    address:"طنطا",branchId:"branch-main",
    lines:[{itemId:"item-1",q:1,p:25,cost:18}],
    shippingFee:0,status:"جديد",company:"",trackingNo:"",notes:""
  };
  state = applyShopOperation(state,op("delivery.create",{order},"ship-state-create"));
  assert.throws(()=>applyShopOperation(state,op("delivery.update",{
    orderId:order.id,status:"تم التسليم"
  },"ship-state-skip")),/انتقال حالة الشحنة غير مسموح/);
  state = applyShopOperation(state,op("delivery.update",{
    orderId:order.id,status:"قيد التجهيز",company:"شركة شحن",trackingNo:"TRACK-1"
  },"ship-state-pack"));
  state = applyShopOperation(state,op("delivery.update",{
    orderId:order.id,status:"خرج للشحن",company:"شركة شحن",trackingNo:"TRACK-1"
  },"ship-state-dispatch"));
  assert.throws(()=>applyShopOperation(state,op("delivery.update",{
    orderId:order.id,status:"ملغي"
  },"ship-state-cancel")),/انتقال حالة الشحنة غير مسموح/);
  state = applyShopOperation(state,op("delivery.update",{
    orderId:order.id,status:"خرج للشحن",company:"شركة شحن جديدة",trackingNo:"TRACK-2"
  },"ship-state-tracking"));
  assert.equal(state.deliveryOrders[0].company,"شركة شحن جديدة");
  assert.equal(state.deliveryOrders[0].trackingNo,"TRACK-2");
  assert.equal(state.docs.length,0);
});


test("clothing cashier face exposes sale, return, shipping, and promotions while management has dedicated sections", () => {
  const pos = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const management = readFileSync(new URL("../components/clothing-commerce-screen.tsx", import.meta.url), "utf8");
  assert.match(pos, /tab === "returns"/);
  assert.match(pos, /tab === "shipping"/);
  assert.match(pos, /tab === "offers"/);
  assert.match(pos, /sourceSystem: businessDomainKey \|\| undefined/);
  assert.match(management, /viewMode === "management"/);
  for (const label of ["المخزن", "الموردون", "حسابات الآجل", "رأس المال والأرباح", "الأصناف", "المقاسات والألوان"]) {
    assert.ok(management.includes(label), "missing clothing management section: " + label);
  }
  assert.match(management, /فتح وجه الكاشير/);
  assert.match(management, /viewMode === "management" && <section className="erp-panel"><header className="erp-panel-heading"><h2>إنشاء عرض ترويجي/);
  assert.match(management, /viewMode === "cashier" \? activePromotions : domainPromotions/);
  assert.match(management, /viewMode === "management" && <><th>شركة الشحن/);
});


test("clothing capital movements are tagged to the clothing activity", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("capital.move", {
    kind: "إضافة", amount: 500, account: 0, note: "رأس مال محل الملابس", sourceSystem: "clothing"
  }, "clothing-capital-add"));
  assert.equal(state.capitalMovements[0].sourceSystem, "clothing");
  state = applyShopOperation(state, op("capital.move", {
    kind: "إضافة", amount: 250, account: 0, note: "رأس مال عام"
  }, "general-capital-add"));
  assert.equal(state.capitalMovements.find(x => x.id === "general-capital-add").sourceSystem, undefined);
});


test("legacy clothing offers continue to apply after clothing activity tagging is generalized", () => {
  let state = withTestItem();
  state.clothingPromotions.unshift({
    id: "legacy-clothing-promotion", name: "عرض قديم", kind: "p", value: 20,
    target: "all", targetId: "", startsAt: "2026-12-01", endsAt: "2026-12-31", active: true
  });
  const order = {
    id: "legacy-clothing-order", code: "SHP-LEGACY", partyId: "party-cash",
    phone: "01000000000", address: "طنطا", branchId: "branch-main",
    lines: [{ itemId: "item-1", q: 2, p: 1, cost: 1 }],
    shippingFee: 5, sourceSystem: "clothing-commerce",
    status: "جديد", company: "", trackingNo: "", notes: ""
  };
  state = applyShopOperation(state, op("delivery.create", { order }, "legacy-clothing-delivery"));
  assert.equal(state.deliveryOrders[0].discountTotal, 10);
  assert.equal(state.deliveryOrders[0].total, 45);
});
