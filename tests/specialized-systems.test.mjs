import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

function restaurantSnapshot() {
  const state = createDefaultSnapshot();
  state.businessSystems = {
      restaurant: {
        "module-02": [
          { id: "table-1", tableNo: "1", area: "الصالة الرئيسية", seats: 4, status: "متاحة" },
          { id: "table-2", tableNo: "2", area: "الصالة الرئيسية", seats: 2, status: "محجوزة" }
        ],
        "module-03": [
          {
            id: "menu-rice", itemCode: "MEAL-01", name: "وجبة أرز",
            unitPrice: 90, available: "نعم",
            recipe: "RICE-01:0.20\nCHICKEN-01:0.10"
          }
        ],
        "module-08": [
          { id: "ingredient-rice", itemCode: "RICE-01", name: "أرز", quantity: 12, cost: 20 },
          { id: "ingredient-chicken", itemCode: "CHICKEN-01", name: "دجاج", quantity: 10, cost: 100 }
        ]
      }
    };
  return state;
}

function saveBusiness(state, id, systemKey, moduleKey, record, time = "2026-12-14T10:00:00.000Z") {
  return applyShopOperation(state, {
    id,
    type: "business.record.save",
    baseVersion: state.version,
    createdAt: time,
    payload: { systemKey, moduleKey, record }
  });
}

function deleteBusiness(state, id, systemKey, moduleKey, recordId) {
  return applyShopOperation(state, {
    id,
    type: "business.record.delete",
    baseVersion: state.version,
    createdAt: "2026-12-14T10:30:00.000Z",
    payload: { systemKey, moduleKey, recordId }
  });
}

function makeDineInOrder(overrides = {}) {
  const order = {
    id: "restaurant-order-1",
    orderNo: "R-1001",
    tableNo: "1",
    waiter: "موظف الصالة",
    itemCode: "MEAL-01",
    itemName: "وجبة أرز",
    quantity: 3,
    unitPrice: 90,
    discount: 0,
    total: 270,
    paid: 0,
    paymentMethod: "نقدي",
    date: "2026-12-14",
    status: "جديد",
    ...overrides
  };
  if (!Array.isArray(order.lines)) order.lines = [{ itemCode: String(order.itemCode), itemName: String(order.itemName), quantity: Number(order.quantity), unitPrice: Number(order.unitPrice) }];
  return order;
}

test("cashier is available under sales/POS only and is not duplicated in specialized systems", () => {
  const app = read("../app/page.tsx");
  const catalog = read("../lib/platform-catalog.ts");
  const workspace = read("../components/erp-workspace.tsx");
  const guide = read("../components/business-systems-screen.tsx");
  assert.match(app, /"المبيعات": \[[^\]]*"نقاط البيع"/s);
  assert.doesNotMatch(app, /"الأنظمة المتخصصة": \[[^\]]*"نظام الكاشير"/s);
  assert.doesNotMatch(guide, /key: "cashier", name: "نظام الكاشير"/);
  assert.match(guide, /name: "نظام إدارة الملابس"/);
  assert.match(workspace, /page === "نظام الكاشير" \|\| page === "نقاط البيع" \|\| page === "الكاشير"\) return <Stable\.PosScreen \/>;/);
  const posScreen = workspace.slice(workspace.indexOf("function PosScreen()"), workspace.indexOf("function ShiftScreen()"));
  assert.ok(posScreen.indexOf("const [branchId, setBranchId]") < posScreen.indexOf("const blank = (): Cart"), "cashier branch state must initialize before the first cart reads it");
  assert.ok(workspace.includes('page === "إدارة نشاط الملابس" || page === "نظام إدارة الملابس") return <CommerceOperationsScreen snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} viewMode="management" sourceSystem="clothing-commerce" businessLabel="محل الملابس" />;'));
  assert.doesNotMatch(catalog, /"الأنظمة المتخصصة": \[[^\]]*"إدارة نشاط الملابس"/s);
});

test("restaurant appears in the specialized menu with recipes, kitchen queue and receipt printing", () => {
  const app = read("../app/page.tsx");
  const guide = read("../components/business-systems-screen.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  assert.match(app, /"نظام إدارة المطاعم"/);
  assert.match(app, /"نظام إدارة الملاعب": "⚽"/);
  assert.match(guide, /key: "restaurant", name: "نظام إدارة المطاعم"/);
  assert.match(guide, /وصفة الوجبة/);
  assert.match(guide, /طباعة إيصال 80 مم/);
  assert.match(guide, /تذكرة المطبخ/);
  assert.match(workspace, /"نظام إدارة المطاعم"/);
  assert.match(workspace, /"نظام إدارة الملاعب"/);
});

test("restaurant sale consumes every recipe ingredient and creates a linked kitchen ticket", () => {
  const initial = restaurantSnapshot();
  const sold = saveBusiness(initial, "op-order", "restaurant", "module-04", makeDineInOrder());
  const system = sold.businessSystems.restaurant;

  assert.equal(system["module-08"].find(row => row.itemCode === "RICE-01").quantity, 11.4);
  assert.equal(system["module-08"].find(row => row.itemCode === "CHICKEN-01").quantity, 9.7);
  assert.equal(system["module-02"].find(row => row.tableNo === "1").status, "مشغولة");
  assert.equal(system["module-02"].find(row => row.tableNo === "2").status, "محجوزة");
  assert.deepEqual(system["module-04"][0]._stockConsumption, [
    { itemCode: "RICE-01", quantity: 0.6 },
    { itemCode: "CHICKEN-01", quantity: 0.3 }
  ]);

  const ticket = system["module-06"].find(row => row.orderId === "restaurant-order-1");
  assert.ok(ticket, "sale should automatically create a kitchen ticket");
  assert.equal(ticket.orderNo, "R-1001");
  assert.equal(ticket.status, "انتظار");
  assert.equal(ticket.itemName, "وجبة أرز × 3");
});

test("restaurant ignores client-supplied menu prices and recalculates order totals from the saved menu", () => {
  const initial = restaurantSnapshot();
  const forged = makeDineInOrder({
    quantity: 3,
    unitPrice: 1,
    total: 3,
    lines: [{ itemCode: "MEAL-01", itemName: "وجبة أرز", quantity: 3, unitPrice: 1 }]
  });
  const saved = saveBusiness(initial, "op-forged-menu-price", "restaurant", "module-04", forged);
  const order = saved.businessSystems.restaurant["module-04"][0];
  assert.equal(order.lines[0].unitPrice, 90);
  assert.equal(order.subtotal, 270);
  assert.equal(order.total, 270);
});

test("restaurant orders support multiple menu items and combine repeated ingredient consumption", () => {
  const initial = restaurantSnapshot();
  const system = initial.businessSystems.restaurant;
  system["module-03"].push({ id: "menu-sandwich", itemCode: "SAND-01", name: "ساندويتش دجاج", unitPrice: 50, available: "نعم", recipe: "RICE-01:0.10\nBREAD-01:0.25" });
  system["module-08"].push({ id: "ingredient-bread", itemCode: "BREAD-01", name: "خبز", quantity: 20, cost: 5 });
  const order = makeDineInOrder({
    id: "multi-order", orderNo: "R-MULTI", itemName: "وجبة أرز × 3، ساندويتش دجاج × 2",
    quantity: 5, total: 370,
    lines: [
      { itemCode: "MEAL-01", itemName: "وجبة أرز", quantity: 3, unitPrice: 90 },
      { itemCode: "SAND-01", itemName: "ساندويتش دجاج", quantity: 2, unitPrice: 50 }
    ]
  });
  const sold = saveBusiness(initial, "op-multi-order", "restaurant", "module-04", order);
  const result = sold.businessSystems.restaurant;
  assert.equal(result["module-08"].find(row => row.itemCode === "RICE-01").quantity, 11.2);
  assert.equal(result["module-08"].find(row => row.itemCode === "CHICKEN-01").quantity, 9.7);
  assert.equal(result["module-08"].find(row => row.itemCode === "BREAD-01").quantity, 19.5);
  assert.equal(result["module-06"][0].lines.length, 2);
  assert.equal(result["module-04"][0].subtotal, 370);
});
test("restaurant order edits reverse the old recipe usage and apply the new quantity", () => {
  const initial = restaurantSnapshot();
  const sold = saveBusiness(initial, "op-order", "restaurant", "module-04", makeDineInOrder());
  const edited = saveBusiness(
    sold,
    "op-order-edit",
    "restaurant",
    "module-04",
    makeDineInOrder({ quantity: 4, total: 360 }),
    "2026-12-14T10:10:00.000Z"
  );
  const system = edited.businessSystems.restaurant;
  assert.equal(system["module-08"].find(row => row.itemCode === "RICE-01").quantity, 11.2);
  assert.equal(system["module-08"].find(row => row.itemCode === "CHICKEN-01").quantity, 9.6);
  assert.equal(system["module-06"].filter(row => row.orderId === "restaurant-order-1").length, 1);
  assert.equal(system["module-06"][0].quantity, 4);
});

test("recipe edits do not rewrite stock already consumed by an existing order", () => {
  const initial = restaurantSnapshot();
  const sold = saveBusiness(initial, "op-order", "restaurant", "module-04", makeDineInOrder());
  const menu = sold.businessSystems.restaurant["module-03"][0];
  const changedMenu = saveBusiness(
    sold,
    "op-menu-edit",
    "restaurant",
    "module-03",
    { ...menu, recipe: "RICE-01:0.50" },
    "2026-12-14T10:15:00.000Z"
  );
  const deleted = deleteBusiness(changedMenu, "op-order-delete", "restaurant", "module-04", "restaurant-order-1");
  const stock = deleted.businessSystems.restaurant["module-08"];
  assert.equal(stock.find(row => row.itemCode === "RICE-01").quantity, 12);
  assert.equal(stock.find(row => row.itemCode === "CHICKEN-01").quantity, 10);
  assert.equal(deleted.businessSystems.restaurant["module-06"].length, 0);
  assert.equal(deleted.businessSystems.restaurant["module-02"].find(row => row.tableNo === "1").status, "متاحة");
});

test("restaurant kitchen statuses update the linked dine-in order and release the table after delivery", () => {
  const initial = restaurantSnapshot();
  const sold = saveBusiness(initial, "op-order", "restaurant", "module-04", makeDineInOrder());
  const system = sold.businessSystems.restaurant;
  const ticket = system["module-06"][0];

  const preparing = saveBusiness(sold, "op-kitchen-preparing", "restaurant", "module-06", { ...ticket, status: "قيد التحضير" });
  assert.equal(preparing.businessSystems.restaurant["module-04"][0].status, "قيد التجهيز");

  const readyTicket = preparing.businessSystems.restaurant["module-06"][0];
  const ready = saveBusiness(preparing, "op-kitchen-ready", "restaurant", "module-06", { ...readyTicket, status: "جاهز" });
  assert.equal(ready.businessSystems.restaurant["module-04"][0].status, "جاهز");

  const readyTicketAgain = ready.businessSystems.restaurant["module-06"][0];
  const delivered = saveBusiness(ready, "op-kitchen-delivered", "restaurant", "module-06", { ...readyTicketAgain, status: "تم التسليم" });
  const result = delivered.businessSystems.restaurant;
  assert.equal(result["module-04"][0].status, "تم التسليم");
  assert.equal(result["module-02"].find(row => row.tableNo === "1").status, "متاحة");
});

test("cancelling an order restores recipe stock, releases its table and reverses payment", () => {
  const sold = saveBusiness(restaurantSnapshot(), "op-order", "restaurant", "module-04", makeDineInOrder({ paid: 120 }));
  const cancelled = saveBusiness(sold, "op-cancel", "restaurant", "module-04", makeDineInOrder({ status: "ملغي", paid: 120 }), "2026-12-14T10:20:00.000Z");
  const system = cancelled.businessSystems.restaurant;
  assert.equal(system["module-08"].find(row => row.itemCode === "RICE-01").quantity, 12);
  assert.equal(system["module-08"].find(row => row.itemCode === "CHICKEN-01").quantity, 10);
  assert.equal(system["module-02"].find(row => row.tableNo === "1").status, "متاحة");
  assert.equal(system["module-06"].some(row => row.orderId === "restaurant-order-1"), false);
  assert.equal(cancelled.balances[0], 0);
});
test("restaurant kitchen tickets cannot be deleted while an order is active", () => {
  const sold = saveBusiness(restaurantSnapshot(), "op-order", "restaurant", "module-04", makeDineInOrder());
  const ticket = sold.businessSystems.restaurant["module-06"][0];
  assert.throws(
    () => deleteBusiness(sold, "op-ticket-delete", "restaurant", "module-06", ticket.id),
    /لا يمكن حذف تذكرة مطبخ/
  );
});

test("restaurant rejects missing menu items, invalid recipes, and insufficient ingredients without partial stock changes", () => {
  const initial = restaurantSnapshot();
  const noMenu = makeDineInOrder({ itemCode: "UNKNOWN" });
  assert.throws(() => saveBusiness(initial, "op-no-menu", "restaurant", "module-04", noMenu), /غير موجودة في قائمة الطعام/);

  const menu = initial.businessSystems.restaurant["module-03"][0];
  const badRecipe = saveBusiness(initial, "op-bad-recipe", "restaurant", "module-03", { ...menu, recipe: "RICE-01:0" });
  assert.throws(() => saveBusiness(badRecipe, "op-bad-order", "restaurant", "module-04", makeDineInOrder()), /صيغة الوصفة غير صحيحة|أكبر من صفر/);

  const shortStock = restaurantSnapshot();
  shortStock.businessSystems.restaurant["module-08"][0].quantity = 0.2;
  assert.throws(() => saveBusiness(shortStock, "op-short-stock", "restaurant", "module-04", makeDineInOrder()), /لا تكفي/);
  assert.equal(shortStock.businessSystems.restaurant["module-08"][0].quantity, 0.2);
});

test("restaurant delivery orders require customer contact and address", () => {
  const initial = restaurantSnapshot();
  const order = makeDineInOrder({ id: "delivery-1", orderNo: "D-1001", tableNo: "", customer: "", phone: "", address: "" });
  assert.throws(() => saveBusiness(initial, "op-delivery", "restaurant", "module-05", order), /اسم العميل والهاتف وعنوان التوصيل/);
});

test("restaurant purchases add ingredient stock", () => {
  const initial = restaurantSnapshot();
  const purchased = saveBusiness(initial, "op-purchase", "restaurant", "module-07", {
    id: "restaurant-purchase-1", invoiceNo: "P-1001", supplier: "مورد الخامات",
    itemCode: "RICE-01", itemName: "أرز", quantity: 5,
    unitCost: 20, total: 100, paid: 0, date: "2026-12-14"
  }, "2026-12-14T11:00:00.000Z");
  assert.equal(purchased.businessSystems.restaurant["module-08"].find(row => row.itemCode === "RICE-01").quantity, 17);
});

test("restaurant cannot delete ingredients referenced by a menu recipe", () => {
  const initial = restaurantSnapshot();
  const system = initial.businessSystems.restaurant;
  assert.throws(
    () => deleteBusiness(initial, "op-delete-ingredient", "restaurant", "module-08", "ingredient-rice"),
    /لا يمكن حذف خامة مرتبطة بوصفة/
  );
});

test("restaurant payments update the shared cash ledger and order deletion reverses the movement", () => {
  const initial = restaurantSnapshot();
  const sold = saveBusiness(initial, "op-paid-order", "restaurant", "module-04", makeDineInOrder({ id: "paid-order-1", orderNo: "R-2001", paid: 120 }), "2026-12-14T12:00:00.000Z");
  assert.equal(sold.balances[0], 120);
  assert.equal(sold.expenses.some(entry => entry.sourceSystem === "restaurant" && entry.sourceRecordId === "paid-order-1"), true);
  const deleted = deleteBusiness(sold, "op-paid-order-delete", "restaurant", "module-04", "paid-order-1");
  assert.equal(deleted.balances[0], 0);
  assert.equal(deleted.expenses.some(entry => entry.sourceSystem === "restaurant" && entry.sourceRecordId === "paid-order-1"), false);
});

test("every configured navigation item has a real page route or supported dynamic route", () => {
  const app = read("../app/page.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  const menu = app.match(/const MENU: Record<string, string\[]> = \{([\s\S]*?)\n\};/);
  assert.ok(menu, "main navigation MENU must be defined");
  const menuItems = [...menu[1].matchAll(/"[^"]+": \[([^\]]*)\]/g)].flatMap(group => [...group[1].matchAll(/"([^"]+)"/g)].map(match => match[1]));
  const explicitRoutes = new Set([...workspace.matchAll(/(?:page|contentPage)\s*===\s*"([^"]+)"/g)].map(match => match[1]));
  const dynamicList = workspace.match(/const BUSINESS_SYSTEM_PAGES = \[([^\]]+)\]/);
  assert.ok(dynamicList, "specialized system route list must be defined");
  const specializedRoutes = new Set([...dynamicList[1].matchAll(/"([^"]+)"/g)].map(match => match[1]));
  const externalRoutes = new Set(["المزامنة"]);
  assert.match(app,/activePage === "المزامنة"\s*\?\s*\(/);
  assert.match(app,/SyncWorkspaceScreen/);
  const missing = menuItems.filter(item => !explicitRoutes.has(item) && !specializedRoutes.has(item) && !externalRoutes.has(item));
  assert.deepEqual(missing, [], "every visible menu item must resolve to a page component");
});


test("specialized business records are assigned to an active branch for branch-scoped access", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /initial\.branchId = snapshot\.branches\.find/);
  assert.match(screen, /values\.branchId = branchId/);
  assert.match(screen, /اختر فرعًا نشطًا لهذا السجل/);
  assert.match(screen, /value=\{form\.branchId \|\| snapshot\.branches\.find/);
});


test("pharmacy returns must reference a sale and only accepted quantities return to stock", () => {
  const initial = createDefaultSnapshot();
  initial.balances[0] = 500;
  initial.systemSettings.preferences = {
    ...initial.systemSettings.preferences,
    businessSystems: {
      pharmacy: {
        "module-03": [{id:"sale-1",invoiceNo:"S-100",itemCode:"DRUG-1",quantity:5,unitPrice:20,total:100}],
        "module-04": [{id:"batch-1",itemCode:"DRUG-1",name:"دواء",quantity:10,expiry:"2027-12-31"}],
        "module-07": []
      }
    }
  };
  const pending = saveBusiness(initial,"return-pending","pharmacy","module-07",{
    id:"return-1",returnNo:"RET-1",originalInvoice:"S-100",itemCode:"DRUG-1",quantity:2,unitPrice:20,reason:"تالف",status:"قيد المراجعة"
  });
  let pharmacy = pending.businessSystems.pharmacy;
  assert.equal(pharmacy["module-04"][0].quantity,10);
  assert.equal(pending.expenses.some(entry=>entry.id==="business-finance:pharmacy:return-1"),false);

  const accepted = saveBusiness(pending,"return-accept","pharmacy","module-07",{
    ...pharmacy["module-07"][0],status:"مقبول"
  });
  pharmacy = accepted.businessSystems.pharmacy;
  assert.equal(pharmacy["module-04"][0].quantity,12);
  assert.equal(accepted.expenses.find(entry=>entry.id==="business-finance:pharmacy:return-1")?.amount,40);

  assert.throws(() => saveBusiness(accepted,"return-over","pharmacy","module-07",{
    id:"return-2",returnNo:"RET-2",originalInvoice:"S-100",itemCode:"DRUG-1",quantity:4,unitPrice:20,reason:"تالف",status:"مقبول"
  }),/كمية المرتجعات تتجاوز/);
  assert.throws(() => deleteBusiness(accepted,"delete-sale-with-return","pharmacy","module-03","sale-1"),/مرتبطة بمرتجع/);

  const deletedReturn = deleteBusiness(accepted,"delete-return","pharmacy","module-07","return-1");
  assert.equal(deletedReturn.businessSystems.pharmacy["module-04"][0].quantity,10);
  assert.equal(deletedReturn.expenses.some(entry=>entry.id==="business-finance:pharmacy:return-1"),false);
  assert.equal(deletedReturn.balances[0],500);
});

test("computer-shop returns are linked to completed sales and approval controls stock and refunds", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 1000;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "computer-shop": {
        "module-05": [{ id:"stock-1", itemCode:"SSD-1", code:"SSD-1", name:"SSD", quantity:10 }],
        "module-06": [],
        "module-11": []
      }
    }
  };
  state = saveBusiness(state,"pc-sale","computer-shop","module-06",{
    id:"pc-sale-1",transactionType:"بيع",invoiceNo:"PC-100",customer:"عميل",itemCode:"SSD-1",quantity:3,unitPrice:100,paid:300,status:"مكتملة"
  });
  const pending = saveBusiness(state,"pc-return-pending","computer-shop","module-11",{
    id:"pc-return-1",returnNo:"PC-RET-1",originalInvoice:"PC-100",itemCode:"SSD-1",quantity:1,reason:"عطل",date:"2026-12-14",status:"قيد المراجعة"
  });
  assert.equal(pending.businessSystems["computer-shop"]["module-05"][0].quantity,7);
  assert.equal(pending.expenses.some(entry=>entry.id==="business-finance:computer-shop:pc-return-1"),false);
  const accepted = saveBusiness(pending,"pc-return-accept","computer-shop","module-11",{
    ...pending.businessSystems["computer-shop"]["module-11"][0],status:"مقبول"
  });
  assert.equal(accepted.businessSystems["computer-shop"]["module-05"][0].quantity,8);
  assert.equal(accepted.expenses.find(entry=>entry.id==="business-finance:computer-shop:pc-return-1")?.amount,100);
  assert.equal(accepted.balances[0],1200);
  assert.throws(()=>saveBusiness(accepted,"pc-return-over","computer-shop","module-11",{
    id:"pc-return-2",returnNo:"PC-RET-2",originalInvoice:"PC-100",itemCode:"SSD-1",quantity:3,reason:"زيادة",date:"2026-12-14",status:"قيد المراجعة"
  }),/كمية المرتجعات تتجاوز/);
  assert.throws(()=>deleteBusiness(accepted,"pc-delete-source","computer-shop","module-06","pc-sale-1"),/مرتبطة بمرتجع/);
  const deleted = deleteBusiness(accepted,"pc-delete-return","computer-shop","module-11","pc-return-1");
  assert.equal(deleted.businessSystems["computer-shop"]["module-05"][0].quantity,7);
  assert.equal(deleted.balances[0],1300);
});

test("spare-parts returns only restore stock and post refunds when accepted", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 1000;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "spare-parts": {
        "module-05": [{ id:"stock-1", itemCode:"FILTER-1", code:"FILTER-1", name:"فلتر زيت", quantity:20 }],
        "module-07": [],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state, "parts-sale", "spare-parts", "module-07", {
    id:"sale-1", transactionType:"بيع", invoiceNo:"SP-100", customer:"عميل", itemCode:"FILTER-1",
    quantity:4, unitPrice:25, paid:100
  });
  const pending = saveBusiness(state, "parts-return-pending", "spare-parts", "module-09", {
    id:"return-1", returnNo:"RET-1", originalInvoice:"SP-100", itemCode:"FILTER-1",
    quantity:2, reason:"قطعة غير مناسبة", date:"2026-12-14", status:"قيد المراجعة"
  });
  assert.equal(pending.businessSystems["spare-parts"]["module-05"][0].quantity,16);
  assert.equal(pending.expenses.some(entry => entry.id === "business-finance:spare-parts:return-1"),false);

  const accepted = saveBusiness(pending, "parts-return-accept", "spare-parts", "module-09", {
    ...pending.businessSystems["spare-parts"]["module-09"][0],
    status:"مقبول"
  });
  assert.equal(accepted.businessSystems["spare-parts"]["module-05"][0].quantity,18);
  assert.equal(accepted.expenses.find(entry => entry.id === "business-finance:spare-parts:return-1")?.amount,50);
  assert.equal(accepted.expenses.find(entry => entry.id === "business-finance:spare-parts:return-1")?.kind,"مصروف");
  assert.equal(accepted.balances[0],1050);

  assert.throws(() => saveBusiness(accepted,"parts-return-over","spare-parts","module-09",{
    id:"return-2",returnNo:"RET-2",originalInvoice:"SP-100",itemCode:"FILTER-1",
    quantity:3,reason:"زيادة",date:"2026-12-14",status:"قيد المراجعة"
  }),/كمية المرتجعات تتجاوز/);
  assert.throws(() => deleteBusiness(accepted,"parts-delete-sale","spare-parts","module-07","sale-1"),/مرتبطة بمرتجع/);

  const deletedReturn = deleteBusiness(accepted,"parts-delete-return","spare-parts","module-09","return-1");
  assert.equal(deletedReturn.businessSystems["spare-parts"]["module-05"][0].quantity,16);
  assert.equal(deletedReturn.expenses.some(entry => entry.id === "business-finance:spare-parts:return-1"),false);
  assert.equal(deletedReturn.balances[0],1100);
});

test("computer and spare-parts trade records increase stock for purchases and decrease it for sales", () => {
  for (const setup of [
    {system:"computer-shop",module:"module-06",stock:"module-05",code:"PC-SSD"},
    {system:"spare-parts",module:"module-07",stock:"module-05",code:"AUTO-FILTER"}
  ]) {
    const initial = createDefaultSnapshot();
    initial.balances[0] = 1000;
    initial.systemSettings.preferences = {
      ...initial.systemSettings.preferences,
      businessSystems: {
        [setup.system]: {
          [setup.stock]: [{id:"stock-row",itemCode:setup.code,code:setup.code,name:"صنف",quantity:10}]
        }
      }
    };
    const purchased = saveBusiness(initial,setup.system+"-purchase",setup.system,setup.module,{
      id:"trade-purchase",transactionType:"شراء",invoiceNo:"PUR-1",supplier:"مورد",itemCode:setup.code,quantity:5,unitPrice:20,paid:100
    });
    assert.equal(purchased.businessSystems[setup.system][setup.stock][0].quantity,15);
    assert.equal(purchased.expenses.find(entry=>entry.id==="business-finance:"+setup.system+":trade-purchase")?.kind,"مصروف");

    const purchaseDeleted = deleteBusiness(purchased,setup.system+"-purchase-delete",setup.system,setup.module,"trade-purchase");
    assert.equal(purchaseDeleted.businessSystems[setup.system][setup.stock][0].quantity,10);
    assert.equal(purchaseDeleted.balances[0],1000);

    const sold = saveBusiness(purchaseDeleted,setup.system+"-sale",setup.system,setup.module,{
      id:"trade-sale",transactionType:"بيع",invoiceNo:"SALE-1",customer:"عميل",itemCode:setup.code,quantity:3,unitPrice:50,paid:120
    });
    assert.equal(sold.businessSystems[setup.system][setup.stock][0].quantity,7);
    assert.equal(sold.expenses.find(entry=>entry.id==="business-finance:"+setup.system+":trade-sale")?.kind,"إيراد");
    const saleDeleted = deleteBusiness(sold,setup.system+"-sale-delete",setup.system,setup.module,"trade-sale");
    assert.equal(saleDeleted.businessSystems[setup.system][setup.stock][0].quantity,10);
    assert.equal(saleDeleted.balances[0],1000);
  }
});

test("specialized forms expose transaction types and controlled pharmacy return decisions", () => {
  const source = read("../components/business-systems-screen.tsx");
  assert.match(source,/f\("transactionType","نوع الحركة","select",\["بيع","شراء"\]\)/);
  assert.match(source,/initial\.status = "قيد المراجعة"/);
  assert.match(source,/f\("originalInvoice","فاتورة البيع الأصلية"\)/);
});


test("real-estate commissions, maintenance, expenses and documents link to valid properties and contracts", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 10000;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "real-estate": {
        "module-02": [{ id:"property-1",propertyCode:"P-1",name:"عقار النخيل",type:"سكني",address:"طنطا",owner:"مالك العقار",area:120,status:"متاح" }],
        "module-03": [{ id:"broker-1",name:"وسيط العقار",role:"وسيط" }],
        "module-04": [{ id:"contract-1",contractNo:"RE-1",property:"عقار النخيل",customer:"عميل العقار",contractType:"إيجار",startDate:"2026-12-01",endDate:"2027-11-30",amount:120000 }],
        "module-06": [],
        "module-07": [],
        "module-08": [],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state,"real-commission","real-estate","module-06",{
    id:"commission-1",broker:"وسيط العقار",property:"عقار النخيل",dealNo:"RE-1",rate:5,amount:6000,status:"مدفوعة"
  });
  assert.equal(state.expenses.some(entry=>entry.id==="business-finance:real-estate:commission-1" && entry.kind==="مصروف" && entry.amount===6000),true);

  state = saveBusiness(state,"real-maintenance","real-estate","module-07",{
    id:"maintenance-1",property:"عقار النخيل",unit:"A-1",requestDate:"2026-12-14",description:"إصلاح تسريب",cost:1500,paid:500,status:"مكتمل"
  });
  assert.equal(state.expenses.some(entry=>entry.id==="business-finance:real-estate:maintenance-1" && entry.amount===500),true);

  state = saveBusiness(state,"real-expense","real-estate","module-08",{
    id:"property-expense-1",date:"2026-12-14",type:"مصروف",property:"عقار النخيل",description:"صيانة دورية",amount:300
  });
  assert.equal(state.expenses.some(entry=>entry.id==="business-finance:real-estate:property-expense-1" && entry.kind==="مصروف"),true);

  state = saveBusiness(state,"real-document","real-estate","module-09",{
    id:"document-1",documentNo:"DOC-1",property:"عقار النخيل",documentType:"عقد ملكية",issueDate:"2026-12-01",expiryDate:"2027-12-01"
  });
  assert.equal(state.businessSystems["real-estate"]["module-09"].length,1);

  assert.throws(()=>saveBusiness(state,"real-bad-commission","real-estate","module-06",{
    id:"commission-2",broker:"وسيط غير مسجل",property:"عقار النخيل",dealNo:"RE-1",rate:5,amount:6000,status:"مدفوعة"
  }),/الوسيط غير مسجل/);
  assert.throws(()=>saveBusiness(state,"real-bad-maintenance","real-estate","module-07",{
    id:"maintenance-2",property:"عقار غير موجود",unit:"A-2",requestDate:"2026-12-14",description:"إصلاح",cost:500,paid:0,status:"جديد"
  }),/العقار المحدد غير مسجل/);
});

test("gym subscriptions, real-estate contracts and installments, law fees, and clinic invoices enforce their relationships", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      gym: {
        "module-02": [{ id: "member-1", memberNo: "M-1", name: "عضو" }],
        "module-03": [{ id: "plan-1", name: "شهري" }],
        "module-04": []
      },
      "real-estate": {
        "module-02": [{ id: "property-1", propertyCode: "P-1", name: "عقار النخيل" }],
        "module-03": [{ id: "person-1", customer: "عميل العقار", owner: "مالك العقار" }],
        "module-04": [],
        "module-05": []
      },
      "law-office": {
        "module-02": [{ id: "client-1", name: "الموكل الأول" }],
        "module-03": [{ id: "case-1", caseNo: "C-1", client: "الموكل الأول" }],
        "module-09": []
      },
      clinic: {
        "module-02": [{ id: "patient-1", name: "مريض العيادة" }],
        "module-08": []
      }
    }
  };

  state = saveBusiness(state, "gym-subscription", "gym", "module-04", {
    id: "sub-1", memberNo: "M-1", plan: "شهري", startDate: "2026-12-01", endDate: "2026-12-31", amount: 500, status: "نشط"
  });
  assert.equal(state.businessSystems.gym["module-04"][0].status, "نشط");
  assert.throws(() => saveBusiness(state, "gym-sub-overlap", "gym", "module-04", {
    id: "sub-2", memberNo: "M-1", plan: "شهري", startDate: "2026-12-15", endDate: "2027-01-14", amount: 500, status: "نشط"
  }), /اشتراك نشط متداخل/);

  state = saveBusiness(state, "property-contract", "real-estate", "module-04", {
    id: "contract-1", contractNo: "RE-1", property: "عقار النخيل", customer: "عميل العقار", contractType: "إيجار",
    startDate: "2026-12-01", endDate: "2027-11-30", amount: 120000
  });
  state = saveBusiness(state, "property-installment", "real-estate", "module-05", {
    id: "installment-1", contractNo: "RE-1", customer: "عميل العقار", dueDate: "2027-01-01", amount: 10000, paid: 2500
  });
  assert.equal(state.businessSystems["real-estate"]["module-05"][0].status, "مدفوع جزئيًا");
  assert.equal(state.expenses.some(entry => entry.id === "business-finance:real-estate:installment-1" && entry.amount === 2500), true);
  assert.throws(() => saveBusiness(state, "installment-wrong-contract", "real-estate", "module-05", {
    id: "installment-2", contractNo: "UNKNOWN", customer: "عميل العقار", dueDate: "2027-02-01", amount: 10000, paid: 0
  }), /رقم العقد غير موجود/);

  state = saveBusiness(state, "law-fee", "law-office", "module-09", {
    id: "fee-1", caseNo: "C-1", client: "الموكل الأول", date: "2026-12-14", type: "أتعاب", amount: 4000, paid: 1000
  });
  assert.equal(state.expenses.some(entry => entry.id === "business-finance:law-office:fee-1" && entry.amount === 1000), true);
  assert.throws(() => saveBusiness(state, "law-fee-forged", "law-office", "module-09", {
    id: "fee-2", caseNo: "C-1", client: "موكل مزور", date: "2026-12-14", type: "أتعاب", amount: 4000, paid: 1000
  }), /لا يطابق الموكل/);

  state = saveBusiness(state, "clinic-invoice", "clinic", "module-08", {
    id: "clinic-invoice-1", invoiceNo: "CL-1", patient: "مريض العيادة", date: "2026-12-14", total: 700, paid: 500
  });
  assert.equal(state.expenses.some(entry => entry.id === "business-finance:clinic:clinic-invoice-1" && entry.amount === 500), true);
  assert.throws(() => saveBusiness(state, "clinic-invoice-forged", "clinic", "module-08", {
    id: "clinic-invoice-2", invoiceNo: "CL-2", patient: "مريض غير موجود", date: "2026-12-14", total: 700, paid: 500
  }), /المريض غير مسجل/);
});

test("clinic consultations, prescriptions, tests and insurance policies require valid patient and doctor links", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      clinic: {
        "module-02": [{ id:"patient-1", name:"مريض مسجل" }],
        "module-03": [{ id:"doctor-1", name:"د. سارة", status:"نشط" }],
        "module-05": [],
        "module-06": [],
        "module-07": [],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state,"clinic-consult","clinic","module-05",{
    id:"consult-1",patient:"مريض مسجل",doctor:"د. سارة",date:"2026-12-14",diagnosis:"تشخيص",treatment:"خطة علاج"
  });
  state = saveBusiness(state,"clinic-prescription","clinic","module-06",{
    id:"prescription-1",patient:"مريض مسجل",doctor:"د. سارة",date:"2026-12-14",medicine:"دواء",dose:"قرص",duration:"5 أيام"
  });
  state = saveBusiness(state,"clinic-test","clinic","module-07",{
    id:"test-1",patient:"مريض مسجل",testName:"تحليل",requestedAt:"2026-12-14",status:"مطلوب"
  });
  state = saveBusiness(state,"clinic-policy","clinic","module-09",{
    id:"policy-1",insurer:"شركة التأمين",policyNo:"POL-1",patient:"مريض مسجل",coverage:80,expiry:"2027-12-31"
  });
  const clinic = state.businessSystems.clinic;
  assert.equal(clinic["module-05"].length,1);
  assert.equal(clinic["module-06"].length,1);
  assert.equal(clinic["module-07"][0].status,"مطلوب");
  assert.equal(clinic["module-09"][0].status,"سارية");

  assert.throws(()=>saveBusiness(state,"clinic-consult-wrong-patient","clinic","module-05",{
    id:"consult-2",patient:"مريض غير مسجل",doctor:"د. سارة",date:"2026-12-14",diagnosis:"تشخيص",treatment:"علاج"
  }),/المريض غير مسجل/);
  assert.throws(()=>saveBusiness(state,"clinic-prescription-wrong-doctor","clinic","module-06",{
    id:"prescription-2",patient:"مريض مسجل",doctor:"د. غير موجود",date:"2026-12-14",medicine:"دواء",dose:"قرص",duration:"5 أيام"
  }),/الطبيب غير مسجل/);
  assert.throws(()=>saveBusiness(state,"clinic-insurance-invalid-rate","clinic","module-09",{
    id:"policy-2",insurer:"شركة",policyNo:"POL-2",patient:"مريض مسجل",coverage:140,expiry:"2027-12-31"
  }),/نسبة التغطية/);
});

test("flight booking requests, confirmed bookings, tickets, collection and refunds remain linked and balanced", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 1000;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "flight-booking": {
        "module-02": [{id:"passenger-1",passengerNo:"P-1",name:"مسافر",passportNo:"A12345"}],
        "module-03": [],
        "module-04": [],
        "module-05": [],
        "module-06": [],
        "module-07": [],
        "module-08": [{id:"airline-1",name:"شركة الطيران",code:"AIR-1"}],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state,"flight-request","flight-booking","module-03",{
    id:"request-1",requestNo:"REQ-1",passenger:"مسافر",origin:"القاهرة",destination:"جدة",
    travelDate:"2026-12-20",returnDate:"2026-12-25",budget:8000,status:"عرض سعر"
  });
  state = saveBusiness(state,"flight-booking","flight-booking","module-04",{
    id:"booking-1",bookingNo:"BK-1",requestNo:"REQ-1",passenger:"مسافر",pnr:"PNR-100",
    airline:"شركة الطيران",route:"القاهرة - جدة",departure:"2026-12-20",status:"مؤكد"
  });
  state = saveBusiness(state,"flight-ticket","flight-booking","module-05",{
    id:"ticket-1",ticketNo:"TKT-1",bookingNo:"BK-1",passenger:"مسافر",issueDate:"2026-12-14",amount:500,currency:"SAR",status:"صادرة"
  });
  state = saveBusiness(state,"flight-collection","flight-booking","module-07",{
    id:"payment-1",bookingNo:"BK-1",date:"2026-12-14",type:"تحصيل",amount:500,method:"نقدي"
  });
  assert.equal(state.expenses.find(entry=>entry.id==="business-finance:flight-booking:payment-1")?.amount,500);
  state = saveBusiness(state,"flight-commission","flight-booking","module-07",{
    id:"commission-1",bookingNo:"BK-1",date:"2026-12-14",type:"عمولة",amount:100,method:"تحويل"
  });
  assert.equal(state.balances[1],100);
  assert.throws(()=>saveBusiness(state,"flight-overcommission","flight-booking","module-07",{
    id:"commission-2",bookingNo:"BK-1",date:"2026-12-14",type:"عمولة",amount:401,method:"تحويل"
  }),/إجمالي عمولات الحجز/);
  assert.throws(()=>saveBusiness(state,"flight-overcollection","flight-booking","module-07",{
    id:"payment-2",bookingNo:"BK-1",date:"2026-12-14",type:"تحصيل",amount:1,method:"نقدي"
  }),/التحصيل لا يجوز/);
  assert.throws(()=>saveBusiness(state,"flight-overrefund","flight-booking","module-07",{
    id:"refund-1",bookingNo:"BK-1",date:"2026-12-14",type:"استرداد",amount:501,method:"نقدي"
  }),/قيمة الاسترداد/);
  state = saveBusiness(state,"flight-refund","flight-booking","module-07",{
    id:"refund-2",bookingNo:"BK-1",date:"2026-12-14",type:"استرداد",amount:200,method:"نقدي"
  });
  assert.equal(state.expenses.find(entry=>entry.id==="business-finance:flight-booking:refund-2")?.kind,"مصروف");
  assert.equal(state.balances[0],1300);

  const savedTicket = state.businessSystems["flight-booking"]["module-05"][0];
  const savedBooking = state.businessSystems["flight-booking"]["module-04"][0];
  assert.throws(()=>saveBusiness(state,"flight-ticket-lower-than-collected","flight-booking","module-05",{
    ...savedTicket,amount:250
  }),/لا يمكن تخفيض قيمة التذاكر/);
  assert.throws(()=>saveBusiness(state,"flight-ticket-cancel-before-refund","flight-booking","module-05",{
    ...savedTicket,status:"ملغاة"
  }),/لا يمكن تخفيض قيمة التذاكر/);
  assert.throws(()=>saveBusiness(state,"flight-booking-cancel-before-refund","flight-booking","module-04",{
    ...savedBooking,status:"ملغي"
  }),/لا يمكن إلغاء الحجز قبل/);

  state = saveBusiness(state,"flight-refund-final","flight-booking","module-07",{
    id:"refund-3",bookingNo:"BK-1",date:"2026-12-14",type:"استرداد",amount:300,method:"نقدي"
  });
  assert.equal(state.balances[0],1000);
  state = saveBusiness(state,"flight-ticket-refunded","flight-booking","module-05",{
    ...savedTicket,status:"مستردة"
  });
  assert.throws(()=>saveBusiness(state,"flight-collect-after-refund","flight-booking","module-07",{
    id:"payment-after-refund",bookingNo:"BK-1",date:"2026-12-14",type:"تحصيل",amount:1,method:"نقدي"
  }),/قبل تأكيد الحجز وإصدار التذكرة/);
  state = saveBusiness(state,"flight-booking-cancelled","flight-booking","module-04",{
    ...savedBooking,status:"ملغي"
  });
  assert.equal(state.businessSystems["flight-booking"]["module-04"][0].status,"ملغي");
  assert.throws(()=>saveBusiness(state,"flight-booking-reopen","flight-booking","module-04",{
    ...savedBooking,status:"مؤكد"
  }),/لا يمكن.*إعادة فتح حجز ملغي/);
  assert.throws(()=>saveBusiness(state,"flight-request-relink","flight-booking","module-03",{
    ...state.businessSystems["flight-booking"]["module-03"][0],requestNo:"REQ-CHANGED"
  }),/لا يمكن تغيير رقم الطلب/);
  assert.throws(()=>saveBusiness(state,"flight-ticket-unconfirmed","flight-booking","module-05",{
    id:"ticket-2",ticketNo:"TKT-2",bookingNo:"UNKNOWN",passenger:"مسافر",issueDate:"2026-12-14",amount:100,currency:"SAR",status:"صادرة"
  }),/حجز مؤكد/);
  assert.throws(()=>saveBusiness(state,"flight-ticket-relink","flight-booking","module-05",{
    ...savedTicket,bookingNo:"BK-OTHER"
  }),/لا يمكن نقل التذكرة/);
  assert.throws(()=>deleteBusiness(state,"delete-paid-ticket","flight-booking","module-05","ticket-1"),/لا يمكن حذف تذكرة مرتبطة بحركة مالية/);
  assert.throws(()=>deleteBusiness(state,"delete-booking","flight-booking","module-04","booking-1"),/لا يمكن حذف حجز مرتبط/);
  assert.throws(()=>deleteBusiness(state,"delete-request","flight-booking","module-03","request-1"),/لا يمكن حذف طلب سفر تم إنشاء حجز/);
  assert.throws(()=>deleteBusiness(state,"delete-airline","flight-booking","module-08","airline-1"),/لا يمكن حذف شركة طيران مرتبطة/);
});

test("salon queue entries link to bookings and monthly commissions use completed appointment sales", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      salon: {
        "module-02": [{id:"client-1",name:"عميل الصالون"},{id:"client-2",name:"عميل آخر"}],
        "module-03": [],
        "module-04": [{id:"employee-1",name:"حلاق 1",status:"نشط",commissionRate:10}],
        "module-05": [{id:"service-1",name:"قص شعر",duration:45,price:100}],
        "module-06": [],
        "module-07": [],
        "module-08": [],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state,"salon-booking","salon","module-03",{
    id:"booking-1",bookingNo:"B-100",client:"عميل الصالون",service:"قص شعر",employee:"حلاق 1",
    date:"2026-12-14",time:"10:00",status:"مؤكد"
  });
  state = saveBusiness(state,"salon-queue","salon","module-06",{
    id:"queue-1",ticketNo:"Q-100",bookingNo:"B-100",client:"عميل الصالون",service:"قص شعر",joinedAt:"10:05",status:"منتظر"
  });
  assert.equal(state.businessSystems.salon["module-06"][0].bookingNo,"B-100");
  assert.throws(()=>saveBusiness(state,"salon-queue-forged","salon","module-06",{
    id:"queue-2",ticketNo:"Q-101",bookingNo:"B-100",client:"عميل آخر",service:"قص شعر",joinedAt:"10:06",status:"منتظر"
  }),/لا يطابق الحجز/);

  state = saveBusiness(state,"salon-complete","salon","module-03",{
    ...state.businessSystems.salon["module-03"][0],status:"تم"
  });
  state = saveBusiness(state,"salon-commission","salon","module-07",{
    id:"commission-1",employee:"حلاق 1",period:"2026-12",sales:99999,rate:99,commission:99999
  });
  const commission = state.businessSystems.salon["module-07"][0];
  assert.equal(commission.sales,100);
  assert.equal(commission.rate,10);
  assert.equal(commission.commission,10);
  assert.throws(()=>saveBusiness(state,"salon-commission-duplicate","salon","module-07",{
    id:"commission-2",employee:"حلاق 1",period:"2026-12",sales:0,rate:0,commission:0
  }),/تم احتساب عمولة/);
});

test("driving-school attendance, exams and paid fees use the correct modules and registered trainees", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 500;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "driving-school": {
        "module-02": [{ id:"trainee-1",name:"متدرب",nationalId:"123",status:"قيد التدريب" }],
        "module-03": [{ id:"instructor-1",name:"مدرب",status:"متاح" }],
        "module-04": [{ id:"vehicle-1",vehicle:"سيارة",plateNo:"س-1",status:"جاهزة" }],
        "module-05": [{ id:"schedule-1",trainee:"متدرب",instructor:"مدرب",vehicle:"سيارة",lessonNo:"L-1",lessonDate:"2026-12-20",startTime:"10:00",endTime:"12:00",hours:2 }],
        "module-06": [{ id:"curriculum-1",lessonNo:"L-1",title:"أساسيات القيادة",duration:120,content:"منهج" }],
        "module-07": [],
        "module-08": [],
        "module-09": []
      }
    }
  };

  state = saveBusiness(state,"driving-attendance","driving-school","module-07",{
    id:"attendance-1",trainee:"متدرب",instructor:"مدرب",lessonNo:"L-1",lessonDate:"2026-12-20",hours:2,attendance:"حضر"
  });
  assert.equal(state.businessSystems["driving-school"]["module-07"].length,1);
  assert.throws(()=>saveBusiness(state,"driving-attendance-duplicate","driving-school","module-07",{
    id:"attendance-2",trainee:"متدرب",instructor:"مدرب",lessonNo:"L-1",lessonDate:"2026-12-20",hours:1,attendance:"حضر"
  }),/تم تسجيل حضور/);
  assert.throws(()=>saveBusiness(state,"driving-attendance-unscheduled","driving-school","module-07",{
    id:"attendance-3",trainee:"متدرب",instructor:"مدرب",lessonNo:"L-2",lessonDate:"2026-12-20",hours:1,attendance:"حضر"
  }),/لا يوجد درس مجدول/);

  state = saveBusiness(state,"driving-theory","driving-school","module-08",{
    id:"exam-1",trainee:"متدرب",examDate:"2026-12-21",examType:"نظري",score:90,result:"ناجح"
  });
  state = saveBusiness(state,"driving-practical","driving-school","module-08",{
    id:"exam-2",trainee:"متدرب",examDate:"2026-12-22",examType:"عملي",score:95,result:"ناجح"
  });
  assert.equal(state.businessSystems["driving-school"]["module-08"].length,2);

  state = saveBusiness(state,"driving-fee","driving-school","module-09",{
    id:"fee-1",trainee:"متدرب",date:"2026-12-14",description:"رسوم تدريب",amount:100,paid:25,method:"نقدي"
  });
  assert.equal(state.expenses.find(entry=>entry.id==="business-finance:driving-school:fee-1")?.amount,25);
  assert.equal(state.expenses.find(entry=>entry.id==="business-finance:driving-school:fee-1")?.kind,"إيراد");
  assert.throws(()=>saveBusiness(state,"driving-fee-overpaid","driving-school","module-09",{
    id:"fee-2",trainee:"متدرب",date:"2026-12-14",description:"رسوم",amount:100,paid:120,method:"نقدي"
  }),/المبلغ المدفوع/);
});

test("law office cases, hearings, tasks and documents stay linked to clients, courts and team", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "law-office": {
        "module-02": [{ id:"client-1",name:"الموكل الأول" }],
        "module-03": [],
        "module-04": [{ id:"court-1",name:"محكمة طنطا",circuit:"الدائرة الأولى" }],
        "module-05": [],
        "module-06": [],
        "module-07": [{ id:"lawyer-1",name:"محامي المكتب" }],
        "module-08": [],
        "module-09": []
      }
    }
  };
  state = saveBusiness(state,"case-create","law-office","module-03",{
    id:"case-1",caseNo:"C-100",client:"الموكل الأول",caseType:"مدني",court:"محكمة طنطا",
    lawyer:"محامي المكتب",filingDate:"2026-12-14",status:"منظورة"
  });
  state = saveBusiness(state,"hearing-create","law-office","module-05",{
    id:"hearing-1",caseNo:"C-100",court:"محكمة طنطا",sessionDate:"2026-12-20",sessionTime:"10:00"
  });
  state = saveBusiness(state,"task-create","law-office","module-06",{
    id:"task-1",task:"إعداد مذكرة",caseNo:"C-100",assignedTo:"محامي المكتب",dueDate:"2026-12-18",priority:"عالية",status:"جديدة"
  });
  state = saveBusiness(state,"document-create","law-office","module-08",{
    id:"document-1",caseNo:"C-100",documentType:"مذكرة",documentNo:"DOC-100",date:"2026-12-14",description:"مذكرة دفاع"
  });
  const legal = state.businessSystems["law-office"];
  assert.equal(legal["module-03"].length,1);
  assert.equal(legal["module-05"].length,1);
  assert.equal(legal["module-06"].length,1);
  assert.equal(legal["module-08"].length,1);
  assert.throws(()=>saveBusiness(state,"bad-task","law-office","module-06",{
    id:"task-2",task:"مهمة",caseNo:"UNKNOWN",assignedTo:"محامي المكتب",dueDate:"2026-12-18",priority:"عالية",status:"جديدة"
  }),/رقم القضية غير مسجل/);
  assert.throws(()=>saveBusiness(state,"bad-document","law-office","module-08",{
    id:"document-2",caseNo:"UNKNOWN",documentType:"مذكرة",documentNo:"DOC-101",date:"2026-12-14",description:"مستند"
  }),/رقم القضية غير مسجل/);
});

test("specialized appointment and attendance conflicts are rejected by the data layer", () => {
  const cases = [
    {system:"clinic",module:"module-04",seed:{
      "module-02":[{id:"p1",name:"مريض 1"},{id:"p2",name:"مريض 2"}],
      "module-03":[{id:"d1",name:"د. أحمد",status:"نشط"}]
    },first:{patient:"مريض 1",doctor:"د. أحمد",date:"2026-12-20",time:"10:00"},second:{patient:"مريض 2",doctor:"د. أحمد",date:"2026-12-20",time:"10:00"}},
    {system:"gym",module:"module-05",seed:{
      "module-02":[{id:"m1",memberNo:"M-1",name:"عضو"}],
      "module-04":[{id:"sub1",memberNo:"M-1",startDate:"2026-01-01",endDate:"2027-01-01",status:"نشط"}]
    },first:{memberNo:"M-1",date:"2026-12-20"},second:{memberNo:"M-1",date:"2026-12-20"}},
    {system:"salon",module:"module-03",seed:{
      "module-02":[{id:"c1",name:"عميل 1"},{id:"c2",name:"عميل 2"}],
      "module-04":[{id:"e1",name:"حلاق 1",status:"نشط",commissionRate:10}],
      "module-05":[{id:"s1",name:"قص شعر",duration:60,price:100}]
    },first:{bookingNo:"B-1",client:"عميل 1",service:"قص شعر",employee:"حلاق 1",date:"2026-12-20",time:"10:00"},second:{bookingNo:"B-2",client:"عميل 2",service:"قص شعر",employee:"حلاق 1",date:"2026-12-20",time:"10:30"}},
    {system:"driving-school",module:"module-05",seed:{
      "module-02":[{id:"t1",name:"متدرب 1"},{id:"t2",name:"متدرب 2"}],
      "module-03":[{id:"i1",name:"مدرب 1",status:"متاح"}],
      "module-04":[{id:"v1",vehicle:"سيارة 1",plateNo:"س 1",status:"جاهزة"}],
      "module-06":[{id:"curriculum-1",lessonNo:"L-1",title:"تدريب",duration:60,content:"منهج"}]
    },first:{trainee:"متدرب 1",instructor:"مدرب 1",vehicle:"سيارة 1",lessonNo:"L-1",lessonDate:"2026-12-20",startTime:"10:00",endTime:"11:00",hours:1},second:{trainee:"متدرب 2",instructor:"مدرب 1",vehicle:"سيارة 1",lessonNo:"L-1",lessonDate:"2026-12-20",startTime:"10:30",endTime:"11:30",hours:1}},
    {system:"law-office",module:"module-05",seed:{
      "module-03":[{id:"case1",caseNo:"C-1",court:"محكمة طنطا"}],
      "module-04":[{id:"court1",name:"محكمة طنطا",circuit:"الدائرة الأولى"}]
    },first:{caseNo:"C-1",court:"محكمة طنطا",sessionDate:"2026-12-20",sessionTime:"10:00"},second:{caseNo:"C-1",court:"محكمة طنطا",sessionDate:"2026-12-20",sessionTime:"10:00"}}
  ];
  for (const entry of cases) {
    let state = createDefaultSnapshot();
    state.systemSettings.preferences = {...state.systemSettings.preferences,businessSystems:{[entry.system]:{...(entry.seed || {}),[entry.module]:[]}}};
    state = saveBusiness(state,entry.system+"-first",entry.system,entry.module,{id:"first",...entry.first});
    assert.throws(() => saveBusiness(state,entry.system+"-second",entry.system,entry.module,{id:"second",...entry.second}),/نفس الوقت|نفس الموعد|هذا الموعد محجوز|تم تسجيل حضور|متداخل/);
  }
});

test("specialized data layer rejects expired pharmacy batches and duplicate restaurant master records", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {...state.systemSettings.preferences,businessSystems:{
    pharmacy:{"module-04":[]},
    restaurant:{
      "module-02":[{id:"table-1",tableNo:"1",area:"الصالة",seats:4,status:"متاحة"}],
      "module-03":[{id:"menu-1",itemCode:"MEAL-1",name:"وجبة",unitPrice:10,available:"نعم"}],
      "module-08":[{id:"ingredient-1",itemCode:"RICE-1",name:"أرز",quantity:5}]
    }
  }};
  assert.throws(() => saveBusiness(state,"expired-batch","pharmacy","module-04",{
    id:"batch-expired",code:"DRUG-1",name:"دواء",batchNo:"B-1",quantity:10,expiry:"2020-01-01"
  }),/تاريخ صلاحية التشغيلة غير صحيح أو منتهي/);
  assert.throws(() => saveBusiness(state,"invalid-date-batch","pharmacy","module-04",{
    id:"batch-invalid-date",code:"DRUG-1",name:"دواء",batchNo:"B-2",quantity:10,expiry:"2026-02-30"
  }),/تاريخ صلاحية التشغيلة غير صحيح/);
  assert.throws(() => saveBusiness(state,"duplicate-table","restaurant","module-02",{
    id:"table-2",tableNo:"1",area:"الصالة",seats:2,status:"متاحة"
  }),/رقم الطاولة مسجل/);
  assert.throws(() => saveBusiness(state,"duplicate-menu","restaurant","module-03",{
    id:"menu-2",itemCode:"MEAL-1",name:"وجبة ثانية",unitPrice:12,available:"نعم"
  }),/كود الصنف مسجل/);
  assert.throws(() => saveBusiness(state,"duplicate-ingredient","restaurant","module-08",{
    id:"ingredient-2",itemCode:"RICE-1",name:"أرز آخر",quantity:5
  }),/كود الخامة\/الصنف موجود/);
});


test("branch-scoped specialized records do not post to the shared treasury", () => {
  const initial = createDefaultSnapshot();
  initial.balances[0] = 100;
  initial.systemSettings.preferences = {
    ...initial.systemSettings.preferences,
    businessSystems: { clinic: { "module-02": [{ id:"patient-1", name:"مريض" }] } }
  };
  const operation = {
    id:"clinic-branch-invoice",type:"business.record.save",baseVersion:initial.version,
    createdAt:"2026-12-14T10:00:00.000Z",
    payload:{systemKey:"clinic",moduleKey:"module-08",skipFinanceSync:true,record:{
      id:"clinic-invoice-1",branchId:"branch-main",invoiceNo:"CL-1",patient:"مريض",date:"2026-12-14",total:100,paid:50
    }}
  };
  const saved = applyShopOperation(initial,operation);
  assert.equal(saved.balances[0],100);
  assert.equal(saved.expenses.some(entry=>entry.id==="business-finance:clinic:clinic-invoice-1"),false);
  assert.equal(saved.businessSystems.clinic["module-08"][0].paid,50);
});


test("CSV import and export are reachable from one administration page and use the real saved data", () => {
  const menu = read("../app/page.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  const screen = read("../components/data-import-screen.tsx");
  assert.match(menu,/استيراد وتصدير البيانات/);
  assert.match(workspace,/import DataImportScreen from "@\/components\/data-import-screen"/);
  assert.match(workspace,/page === "استيراد وتصدير البيانات"\) return <DataImportScreen snapshot=\{snapshot\} onCommit=\{onCommit\}/);
  assert.match(screen,/const exportRows = kind === "items"/);
  assert.match(screen,/snapshot\.parties\.filter\(party => !party\.off && party\.c === \(kind === "customers" \? 1 : 0\)\)/);
  assert.match(screen,/const exportData = \(\) =>/);
  assert.match(screen,/getItemStock\(item, branchId\)/);
});


test("pharmacy purchases create expiry batches and sales consume the earliest valid batch only", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 1000;
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      pharmacy: {
        "module-02":[{id:"drug-1",code:"DRUG-1",name:"دواء اختبار"}],
        "module-03":[],
        "module-04":[{id:"expired-batch",code:"DRUG-1",itemCode:"DRUG-1",name:"دواء اختبار",batchNo:"OLD",quantity:100,expiry:"2020-01-01",sellingPrice:9}],
        "module-06":[],
        "module-07":[]
      }
    }
  };
  state = saveBusiness(state,"pharmacy-purchase","pharmacy","module-06",{
    id:"purchase-1",invoiceNo:"P-100",supplier:"مورد",date:"2026-12-14",itemCode:"DRUG-1",
    batchNo:"NEW",expiry:"2027-12-31",quantity:10,unitCost:5,sellingPrice:8,total:50,paid:50
  });
  let pharmacy = state.businessSystems.pharmacy;
  assert.equal(pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,10);
  assert.equal(state.balances[0],950);

  state = saveBusiness(state,"pharmacy-sale","pharmacy","module-03",{
    id:"sale-1",invoiceNo:"S-100",itemCode:"DRUG-1",quantity:3,unitPrice:999,discount:0,date:"2026-12-14",customer:"عميل",paymentMethod:"نقدي"
  });
  pharmacy = state.businessSystems.pharmacy;
  const sale = pharmacy["module-03"].find(row=>row.id==="sale-1");
  assert.equal(sale.batchNo,"NEW");
  assert.equal(sale.unitPrice,8);
  assert.equal(sale.total,24);
  assert.equal(sale.paid,24);
  assert.equal(pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,7);
  assert.equal(pharmacy["module-04"].find(row=>row.batchNo==="OLD").quantity,100);
  assert.equal(state.balances[0],974);

  assert.throws(() => saveBusiness(state,"pharmacy-sale-expired","pharmacy","module-03",{
    id:"sale-expired",invoiceNo:"S-101",itemCode:"DRUG-1",batchNo:"OLD",quantity:1,date:"2026-12-14",discount:0
  }),/لا توجد تشغيلة صالحة/);

  let pending = saveBusiness(state,"pharmacy-return-pending","pharmacy","module-07",{
    id:"return-1",returnNo:"RET-1",originalInvoice:"S-100",itemCode:"DRUG-1",quantity:1,reason:"عيب",status:"قيد المراجعة"
  });
  pharmacy = pending.businessSystems.pharmacy;
  assert.equal(pharmacy["module-07"][0].batchNo,"NEW");
  assert.equal(pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,7);
  pending = saveBusiness(pending,"pharmacy-return-accept","pharmacy","module-07",{
    ...pharmacy["module-07"][0],status:"مقبول"
  });
  pharmacy = pending.businessSystems.pharmacy;
  assert.equal(pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,8);
  const deletedReturn = deleteBusiness(pending,"pharmacy-return-delete","pharmacy","module-07","return-1");
  assert.equal(deletedReturn.businessSystems.pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,7);
  const deletedSale = deleteBusiness(deletedReturn,"pharmacy-sale-delete","pharmacy","module-03","sale-1");
  assert.equal(deletedSale.businessSystems.pharmacy["module-04"].find(row=>row.batchNo==="NEW").quantity,10);
});


test("business management is a selectable domain inside the specialized-systems navigation", () => {
  const app = read("../app/page.tsx");
  const catalog = read("../lib/platform-catalog.ts");

  assert.match(catalog, /key: "business-management", name: "إدارة الأعمال", target: "إدارة العملاء والصفقات"/);
  assert.doesNotMatch(catalog, /"إدارة الأعمال": \[/);
  assert.match(catalog, /"الأنظمة المتخصصة": \[[^\]]*"إدارة العملاء والصفقات"/s);
  assert.doesNotMatch(app, /"إدارة الأعمال": \[/);
  assert.match(app, /group !== "الأنظمة المتخصصة" \|\| domainPageIds\.has\(page\.id\)/);
  assert.doesNotMatch(app, /showBusinessManagementNavigation|businessManagementPages/);
  assert.match(app, /"الموارد البشرية": HRMS_NAVIGATION_PAGES/);
  assert.doesNotMatch(app, /"الموارد البشرية": \["نظام إدارة الموارد البشرية \(HRMS\)"\]/);
  assert.match(app, /domainPageIds\.has\("page:" \+ system\.targetPage\)/);
  assert.match(app, /setActivePage\("الرئيسية"\)/);
});

test("invoice cancellation uses an in-app reason dialog and errors are broadcast above dialogs", () => {
  const invoice = read("../components/invoice-management-screen.tsx");
  const workspace = read("../components/erp-workspace.tsx");

  assert.match(invoice, /const openCancelInvoice/);
  assert.match(invoice, /const confirmCancelInvoice/);
  assert.match(invoice, /setCancelDocId/);
  assert.match(invoice, /new CustomEvent\("ree:feedback"/);
  assert.match(invoice, /＋ إضافة منتج/);
  assert.doesNotMatch(invoice, /window\.prompt\("اكتب سبب إلغاء الفاتورة"\)/);
  assert.doesNotMatch(invoice, /window\.confirm\("سيتم عكس المخزون/);
  assert.match(workspace, /createPortal/);
  assert.match(workspace, /zIndex: 20000/);
});


test("login, browser refresh and domain changes return to the dashboard", () => {
  const app = read("../app/page.tsx");
  assert.match(app, /const getDomainLandingPage =/);
  assert.match(app, /const startupCatalog = savedCatalog\?\.value \? normalisePlatformCatalog\(savedCatalog\.value\) : DEFAULT_PLATFORM_CATALOG/);
  assert.match(app, /setAuth\(restoredSession\);\s*\/\/ Always return to the dashboard after a browser refresh\.\s*setActivePage\("الرئيسية"\);/);
  assert.doesNotMatch(app, /if \(landing\) setActivePage\("الرئيسية"\)/);
  assert.match(app, /setShowDomainChooser\(false\);\s*setActivePage\("الرئيسية"\)/);
});

test("messages from specialized, management, approvals and settings screens reach the global overlay", () => {
  for (const path of [
    "../components/business-systems-screen.tsx",
    "../components/management-workspaces-screen.tsx",
    "../components/approvals-screen.tsx",
    "../components/system-settings-screen.tsx"
  ]) {
    const source = read(path);
    assert.match(source, /new CustomEvent\(["']ree:feedback["']/);
  }
});


test("the shared administration dashboard includes discount controls, scoped offers and the matching shipping workflow", () => {
  const workspace = read("../components/business-systems-screen.tsx");
  const commerce = read("../components/clothing-commerce-screen.tsx");
  assert.match(workspace, /saveCashierDiscountLimit/);
  assert.match(workspace, /cashierDiscountLimitPercent/);
  assert.match(workspace, /CommerceOperationsScreen key=\{selected\.key \+ ":" \+ effectiveAdminCommerceTab\}/);
  assert.match(workspace, /shippingManagementKeys\.has\(selected\.key\)/);
  assert.match(commerce, /domainPromotions/);
  assert.match(commerce, /sourceSystemKey/);
});

test("POS invoice history and customer debt collection are filtered to the active business domain", () => {
  const workspace = read("../components/erp-workspace.tsx");
  assert.match(workspace, /matchesPosInvoiceDomain/);
  assert.match(workspace, /customerReceiptInvoices = snapshot\.docs\.filter\(\(doc\) => doc\.name === "المبيعات" && matchesPosInvoiceDomain\(doc\.sourceSystem\)/);
  assert.match(workspace, /sourceSystem: doc\.sourceSystem \|\| undefined/);
});


test("POS tools are selected from the active built-in or custom business domain", () => {
  const workspace = read("../components/erp-workspace.tsx");
  const commerce = read("../components/clothing-commerce-screen.tsx");
  assert.match(workspace, /getBusinessDomainSourceKey\(snapshot\.businessDomainKey, snapshot\.businessDomainName\)/);
  assert.match(workspace, /supportsShippingOrders/);
  assert.match(workspace, /tab === "returns"/);
  assert.match(workspace, /tab === "offers"/);
  assert.match(workspace, /sourceSystem: businessDomainKey \|\| undefined/);
  assert.match(commerce, /getBusinessDomainSourceKey\(snapshot\.businessDomainKey, snapshot\.businessDomainName\)/);
});

test("custom domain source keys are used by the specialized administration face", () => {
  const workspace = read("../components/business-systems-screen.tsx");
  assert.match(workspace, /getBusinessDomainSourceKey\(snapshot\.businessDomainKey \|\| selected\?\.key, snapshot\.businessDomainName\)/);
  assert.match(workspace, /sourceSystem: activityScopeKey/);
});


test("booking page is a dedicated workflow, not an invoice screen renamed", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /إضافة حجز جديد/);
  assert.match(screen, /تسجيل موعد مستقل وربطه بالعميل والخدمة ومقدم الخدمة/);
  assert.match(screen, /جدول المواعيد اليومي/);
  assert.match(screen, /جدول المواعيد الأسبوعي/);
  assert.match(screen, /إعدادات الحجز/);
  assert.match(screen, /الموارد ومقدمو الخدمة/);
  assert.match(screen, /الخدمات والأسعار/);
  assert.match(screen, /إلغاء الحجز/);
  assert.match(screen, /حجوزات الطلاب والحصص/);
  assert.match(screen, /حجوزات السفر/);
  assert.match(screen, /معاينات العملاء/);
  assert.match(screen, /إصدار فاتورة \(اختياري\)/);
});

test("shipping supplier navigation opens the courier directory rather than the purchasing supplier form", () => {
  const workspace = read("../components/erp-workspace.tsx");
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(workspace, /page === "الموردون" && snapshot\.businessDomainKey === "shipping"[^\n]*page="المناديب"/);
  assert.match(screen, /shippingNavigationModules[^;]*"المناديب": "module-08"/);
  assert.match(screen, /shippingSystemAliases[^;]*"المناديب": "shipping"/);
});

test("shipping records validate courier directory, preserve zone prices and enforce retry and status history", () => {
  let state = createDefaultSnapshot();
  state.businessSystems = { shipping: { "module-02": [], "module-06": [], "module-07": [], "module-08": [], "module-10": [] } };
  state = saveBusiness(state, "shipping-merchant", "shipping", "module-06", {
    id: "merchant-1", merchantCode: "M-1", name: "تاجر تجريبي", phone: "01000000000", portalUsername: "merchant1",
    settlementCycle: "أسبوعي", status: "نشط"
  });
  state = saveBusiness(state, "shipping-region", "shipping", "module-07", {
    id: "region-1", regionCode: "R-1", name: "مدينة نصر", governorate: "القاهرة", city: "القاهرة",
    shippingFee: 20, baseWeight: 1, extraWeightFee: 5, returnFee: 10, status: "نشطة"
  });
  state = saveBusiness(state, "shipping-courier", "shipping", "module-08", {
    id: "courier-1", courierCode: "C-1", name: "مندوب أحمد", phone: "01100000000", portalUsername: "courier1",
    commissionType: "مبلغ ثابت للشحنة", commissionRate: 5, status: "نشط"
  });
  state = saveBusiness(state, "shipping-special-rate", "shipping", "module-10", {
    id: "special-rate-1", merchant: "تاجر تجريبي", region: "مدينة نصر",
    shippingFee: 40, baseWeight: 1, extraWeightFee: 10, returnFee: 15, status: "نشطة"
  });
  const shipment = {
    id: "shipment-1", trackingNo: "TRK-1001", createdAt: "2026-12-14", merchant: "تاجر تجريبي",
    senderName: "الراسل", senderPhone: "01200000000", recipient: "المستلم", recipientPhone: "01011111111",
    recipientAddress: "شارع النصر، مدينة نصر", region: "مدينة نصر", contents: "ملابس", weight: 2.4,
    collectionAmount: 500, collectedAmount: 0, shippingFee: 0, returnFee: 0, courier: "مندوب أحمد",
    status: "جديدة", notes: ""
  };
  state = saveBusiness(state, "shipping-shipment", "shipping", "module-02", shipment);
  let saved = state.businessSystems.shipping["module-02"][0];
  assert.equal(saved.shippingFee, 60);
  assert.equal(saved.returnFee, 15);
  assert.equal(saved.statusHistory[0].to, "جديدة");
  assert.equal(saved.courierUsername, "courier1");
  assert.equal(saved.merchantUsername, "merchant1");

  assert.throws(
    () => saveBusiness(state, "shipping-skip", "shipping", "module-02", { ...saved, status: "مع المندوب" }),
    /انتقال حالة الشحنة غير مسموح/
  );

  state = saveBusiness(state, "shipping-warehouse", "shipping", "module-02", { ...saved, status: "في المخزن" });
  state = saveBusiness(state, "shipping-ready", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "جاهزة للتوزيع" });
  state = saveBusiness(state, "shipping-courier-out", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مع المندوب" });
  state = saveBusiness(state, "shipping-delay-1", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مؤجلة", delayReason: "المستلم غير متاح", nextAttemptDate: "2026-12-15" });
  saved = state.businessSystems.shipping["module-02"][0];
  assert.equal(saved.attempts, 1);
  assert.equal(saved.nextAttemptDate, "2026-12-15");
  assert.equal(saved.statusHistory.at(-1).reason, "المستلم غير متاح");
  assert.equal(state.businessSystems.shipping["module-04"].find(row => row.trackingNo === "TRK-1001").status, "مستلمة بالمخزن");

  for (let attempt = 2; attempt <= 3; attempt += 1) {
    state = saveBusiness(state, "shipping-retry-warehouse-" + attempt, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "في المخزن" });
    state = saveBusiness(state, "shipping-retry-ready-" + attempt, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "جاهزة للتوزيع" });
    state = saveBusiness(state, "shipping-retry-" + attempt, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مع المندوب" });
    state = saveBusiness(state, "shipping-delay-" + attempt, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مؤجلة", delayReason: "إعادة محاولة", nextAttemptDate: "2026-12-" + String(14 + attempt).padStart(2,"0") });
  }
  state = saveBusiness(state, "shipping-retry-4-warehouse", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "في المخزن" });
  state = saveBusiness(state, "shipping-retry-4-ready", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "جاهزة للتوزيع" });
  state = saveBusiness(state, "shipping-retry-4", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مع المندوب" });
  assert.throws(
    () => saveBusiness(state, "shipping-delay-4", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مؤجلة", delayReason: "محاولة إضافية", nextAttemptDate: "2026-12-20" }),
    /الحد الأقصى لمحاولات التوصيل/
  );
  state = saveBusiness(state, "shipping-return", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status: "مرتجع", returnReason: "رفض الاستلام" });
  let returnRecord = state.businessSystems.shipping["module-04"].find(row => row.trackingNo === "TRK-1001");
  assert.equal(returnRecord.status, "مرتجع قيد الفحص");
  assert.equal(returnRecord.returnReason, "رفض الاستلام");
  state = saveBusiness(state, "shipping-return-to-merchant", "shipping", "module-04", { ...returnRecord, status: "مرتجع للتاجر" });
  returnRecord = state.businessSystems.shipping["module-04"].find(row => row.trackingNo === "TRK-1001");
  state = saveBusiness(state, "shipping-return-complete", "shipping", "module-04", { ...returnRecord, status: "تمت الإعادة" });
  assert.equal(state.businessSystems.shipping["module-04"].find(row => row.trackingNo === "TRK-1001").status, "تمت الإعادة");

  const secondShipment = { ...shipment, id: "shipment-2", trackingNo: "TRK-1002", courier: "", status: "جديدة" };
  state = saveBusiness(state, "shipping-second", "shipping", "module-02", secondShipment);
  state = saveBusiness(state, "shipping-second-warehouse", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-2"), status: "في المخزن" });
  state = saveBusiness(state, "shipping-second-ready", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-2"), status: "جاهزة للتوزيع" });
  state = saveBusiness(state, "shipping-dispatch-draft", "shipping", "module-03", {
    id: "dispatch-1", region: "مدينة نصر", courier: "مندوب أحمد", trackingNo: "TRK-1002",
    shipmentCount: 1, assignedAt: "2026-12-14", deliverySheetNo: "D-1", status: "قيد التجهيز"
  });
  state = saveBusiness(state, "shipping-dispatch-assign", "shipping", "module-03", {
    ...state.businessSystems.shipping["module-03"].find(row => row.id === "dispatch-1"), status: "تم التوزيع"
  });
  const dispatched = state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-2");
  assert.equal(dispatched.status, "مع المندوب");
  assert.equal(dispatched.courier, "مندوب أحمد");
  assert.equal(dispatched.courierUsername, "courier1");

  const partialShipment = { ...shipment, id: "shipment-3", trackingNo: "TRK-1003", courier: "مندوب أحمد", status: "جديدة", collectionAmount: 500, collectedAmount: 200, deliveredItems: 2, remainingItems: 1, deliveryProof: "OTP-1003" };
  state = saveBusiness(state, "shipping-partial-create", "shipping", "module-02", partialShipment);
  for (const [id, status] of [["partial-warehouse","في المخزن"],["partial-ready","جاهزة للتوزيع"],["partial-courier","مع المندوب"]]) {
    state = saveBusiness(state, "shipping-" + id, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-3"), status });
  }
  state = saveBusiness(state, "shipping-partial-delivered", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-3"), status: "تسليم جزئي" });
  const partialReturn = state.businessSystems.shipping["module-04"].find(row => row.trackingNo === "TRK-1003");
  assert.equal(partialReturn.status, "مرتجع قيد الفحص");
  assert.equal(partialReturn.returnedQuantity, 1);
  assert.equal(partialReturn.returnReason, "باقي التسليم الجزئي يرجع للتاجر");
});

test("shipping settlements keep the courier deposit at full COD and calculate the merchant net separately", () => {
  let state = createDefaultSnapshot();
  state.businessSystems = { shipping: { "module-02": [], "module-06": [], "module-07": [], "module-08": [], "module-05": [] } };
  state = saveBusiness(state, "settlement-merchant", "shipping", "module-06", {
    id: "merchant-1", merchantCode: "M-1", name: "تاجر تجريبي", phone: "01000000000", settlementCycle: "أسبوعي", status: "نشط"
  });
  state = saveBusiness(state, "settlement-region", "shipping", "module-07", {
    id: "region-1", regionCode: "R-1", name: "مدينة نصر", governorate: "القاهرة", city: "القاهرة",
    shippingFee: 60, baseWeight: 1, extraWeightFee: 0, returnFee: 0, status: "نشطة"
  });
  state = saveBusiness(state, "settlement-courier", "shipping", "module-08", {
    id: "courier-1", courierCode: "C-1", name: "مندوب أحمد", phone: "01100000000",
    commissionType: "مبلغ ثابت للشحنة", commissionRate: 25, status: "نشط"
  });
  const base = {
    id: "shipment-1", trackingNo: "TRK-2001", createdAt: "2026-12-14", merchant: "تاجر تجريبي",
    senderName: "الراسل", senderPhone: "01200000000", recipient: "المستلم", recipientPhone: "01011111111",
    recipientAddress: "مدينة نصر", region: "مدينة نصر", contents: "طلب", weight: 1,
    collectionAmount: 500, collectedAmount: 500, shippingFee: 60, returnFee: 0, courier: "مندوب أحمد", deliveryProof: "OTP-2001", status: "جديدة"
  };
  assert.throws(() => saveBusiness(state, "settlement-invalid-initial", "shipping", "module-02", { ...base, status: "تم التسليم" }), /تبدأ بحالة/);
  state = saveBusiness(state, "settlement-shipment", "shipping", "module-02", base);
  for (const [id, status] of [["warehouse","في المخزن"],["ready","جاهزة للتوزيع"],["out","مع المندوب"],["delivered","تم التسليم"]]) {
    state = saveBusiness(state, "settlement-" + id, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"][0], status });
  }
  const returnedShipment = { ...base, id: "shipment-returned", trackingNo: "TRK-2002", collectionAmount: 0, collectedAmount: 0, returnFee: 10, status: "جديدة" };
  state = saveBusiness(state, "settlement-returned-create", "shipping", "module-02", returnedShipment);
  for (const [id, status] of [["return-warehouse","في المخزن"],["return-ready","جاهزة للتوزيع"],["return-out","مع المندوب"]]) {
    state = saveBusiness(state, "settlement-" + id, "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-returned"), status });
  }
  state = saveBusiness(state, "settlement-returned", "shipping", "module-02", { ...state.businessSystems.shipping["module-02"].find(row => row.id === "shipment-returned"), status: "مرتجع", returnReason: "رفض الاستلام" });
  state = saveBusiness(state, "settlement-courier-close", "shipping", "module-05", {
    id: "courier-close", settlementNo: "CS-1", kind: "تقفيل مندوب", courier: "مندوب أحمد",
    fromDate: "2026-12-14", toDate: "2026-12-14", deposited: 500, status: "مسودة"
  });
  const courierClose = state.businessSystems.shipping["module-05"].find(row => row.id === "courier-close");
  assert.equal(courierClose.collectionTotal, 500);
  assert.equal(courierClose.requiredDeposit, 500);
  assert.equal(courierClose.commission, 25);
  assert.equal(courierClose.shortage, 0);

  state = saveBusiness(state, "settlement-merchant-close", "shipping", "module-05", {
    id: "merchant-close", settlementNo: "MS-1", kind: "تسوية تاجر", merchant: "تاجر تجريبي",
    fromDate: "2026-12-14", toDate: "2026-12-14", status: "مسودة"
  });
  const merchantClose = state.businessSystems.shipping["module-05"].find(row => row.id === "merchant-close");
  assert.equal(merchantClose.collectionTotal, 500);
  assert.equal(merchantClose.shippingTotal, 120);
  assert.equal(merchantClose.returnFees, 10);
  assert.equal(merchantClose.netPayable, 370);
});

test("mobile phone spare-parts is a dedicated built-in activity on the shared Windows and web workspace", () => {
  const catalog = read("../lib/platform-catalog.ts");
  const guide = read("../components/business-systems-screen.tsx");
  assert.match(catalog, /key: "mobile-spare-parts", name: "قطع غيار موبايلات", target: "نظام إدارة قطع غيار الموبايلات"/);
  assert.match(catalog, /"نظام إدارة قطع غيار الموبايلات"/);
  assert.match(guide, /key: "mobile-spare-parts", name: "نظام إدارة قطع غيار الموبايلات"/);
  for (const field of ["partNo", "brand", "model", "compatibility", "color", "quality", "warranty"]) {
    assert.ok(guide.includes('key:"' + field + '"'), "missing mobile spare-parts field " + field);
  }
  assert.match(guide, /"mobile-spare-parts"/);
});
