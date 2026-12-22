import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const fixedDate = "2026-12-22T10:00:00.000Z";
function harness() {
  let snapshot = createDefaultSnapshot();
  let sequence = 0;
  return {
    get snapshot() { return snapshot; },
    save(moduleKey, record) {
      sequence += 1;
      snapshot = applyShopOperation(snapshot, {
        id: "commerce-test-" + sequence,
        type: "business.record.save",
        createdAt: fixedDate,
        payload: { systemKey: "commerce-operations", moduleKey, record: { id: record.id || "record-" + sequence, ...record } }
      });
      return snapshot;
    }
  };
}

test("delivery orders validate service area, courier and progress through allowed stages", () => {
  const h = harness();
  h.save("module-02", { id: "courier-1", name: "مندوب 1", code: "C-1", phone: "01000000000", commissionType: "نسبة من الطلب", commissionRate: 10, status: "نشط" });
  h.save("module-04", { id: "region-1", governorate: "الغربية", city: "طنطا", district: "وسط البلد", deliveryEnabled: "نعم", shippingEnabled: "لا", deliveryFee: 25, status: "نشطة" });
  h.save("module-05", {
    id: "order-1", orderNo: "D-1", customer: "عميل اختبار", phone: "01000000001", address: "وسط البلد",
    serviceType: "توصيل", source: "المحل", governorate: "الغربية", city: "طنطا", district: "وسط البلد",
    courier: "مندوب 1", date: "2026-12-22", status: "جديد", collected: 100, salesAmount: 100, costAmount: 60
  });
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-05"][0].deliveryFee, 25);
  for (const status of ["قيد التجهيز","تم التحضير","تمت المراجعة","خرج للتسليم","تم التسليم"]) {
    h.save("module-05", { ...h.snapshot.businessSystems["commerce-operations"]["module-05"][0], status });
  }
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-05"][0].status, "تم التسليم");
  assert.throws(() => h.save("module-05", {
    id: "bad-order", orderNo: "D-2", customer: "عميل", phone: "01000000002", address: "عنوان",
    serviceType: "توصيل", source: "المحل", governorate: "الغربية", city: "طنطا", district: "وسط البلد",
    courier: "مندوب غير مسجل", date: "2026-12-22", status: "جديد"
  }), /مندوب توصيل مسجل/);
});

test("courier settlement derives delivered counts, collections and commission from assigned orders", () => {
  const h = harness();
  h.save("module-02", { id: "courier-1", name: "مندوب 1", code: "C-1", phone: "01000000000", commissionType: "نسبة من الطلب", commissionRate: 10, status: "نشط" });
  h.save("module-05", { id: "order-1", orderNo: "D-1", customer: "عميل", phone: "01000000001", address: "عنوان", serviceType: "استلام من الفرع", source: "المحل", courier: "مندوب 1", date: "2026-12-22", status: "تم التسليم", collected: 100, salesAmount: 100 });
  h.save("module-05", { id: "order-2", orderNo: "D-2", customer: "عميل 2", phone: "01000000002", address: "عنوان", serviceType: "استلام من الفرع", source: "المحل", courier: "مندوب 1", date: "2026-12-22", status: "مرتجع", collected: 0 });
  h.save("module-06", { id: "settlement-1", settlementNo: "CS-1", courier: "مندوب 1", from: "2026-12-22", to: "2026-12-22", status: "مسودة" });
  const settlement = h.snapshot.businessSystems["commerce-operations"]["module-06"][0];
  assert.equal(settlement.ordersCount, 2);
  assert.equal(settlement.deliveredCount, 1);
  assert.equal(settlement.returnedCount, 1);
  assert.equal(settlement.cashCollected, 100);
  assert.equal(settlement.courierFees, 10);
});

test("affiliate settlement derives sales, cost, gross profit and percentage commission", () => {
  const h = harness();
  h.save("module-08", { id: "marketer-1", name: "مسوق 1", code: "M-1", commissionType: "نسبة من هامش الربح", commissionRate: 20, status: "نشط" });
  h.save("module-05", { id: "order-1", orderNo: "D-1", customer: "عميل", phone: "01000000001", address: "عنوان", serviceType: "استلام من الفرع", source: "مسوق", marketer: "مسوق 1", date: "2026-12-22", status: "تم التسليم", salesAmount: 200, costAmount: 100 });
  h.save("module-10", { id: "commission-1", settlementNo: "MS-1", marketer: "مسوق 1", from: "2026-12-22", to: "2026-12-22", status: "مستحقة" });
  const settlement = h.snapshot.businessSystems["commerce-operations"]["module-10"][0];
  assert.equal(settlement.sales, 200);
  assert.equal(settlement.cost, 100);
  assert.equal(settlement.grossProfit, 100);
  assert.equal(settlement.commission, 20);
});

test("loyalty balance prevents redemption beyond earned points", () => {
  const h = harness();
  h.save("module-11", { id: "loyalty-1", customer: "عميل 1", date: "2026-12-22", earned: 10, redeemed: 2 });
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-11"][0].balance, 8);
  assert.throws(() => h.save("module-11", { id: "loyalty-2", customer: "عميل 1", date: "2026-12-22", earned: 0, redeemed: 9 }), /رصيد نقاط الولاء غير كافٍ/);
});

test("stock count variance, purchase cost totals and exchange difference are calculated", () => {
  const h = harness();
  h.save("module-19", { id: "count-1", countNo: "ST-1", warehouse: "المخزن", itemCode: "P-1", bookQty: 12, actualQty: 9, date: "2026-12-22" });
  h.save("module-20", { id: "cost-1", purchaseInvoiceNo: "P-INV-1", date: "2026-12-22", freight: 100, customs: 20, packaging: 10, other: 5, allocationMethod: "حسب قيمة الصنف" });
  h.save("module-23", { id: "exchange-1", returnNo: "EX-1", invoiceNo: "S-1", customer: "عميل", oldItems: "A", newItems: "B", oldValue: 150, newValue: 175 });
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-19"][0].variance, -3);
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-20"][0].totalCost, 135);
  assert.equal(h.snapshot.businessSystems["commerce-operations"]["module-23"][0].difference, 25);
});


test("sales invoice attribution feeds affiliate profit-based commission settlement", () => {
  let snapshot = createDefaultSnapshot();
  snapshot.items = [{
    id: "item-1", code: "P-1", n: "منتج اختبار", bar: "", cat: "عام", unit: "قطعة",
    cost: 60, price: 100, min: 0, stock: { "branch-main": 10 }, kind: "stock"
  }];
  snapshot.businessSystems = {
    "commerce-operations": {
      "module-08": [{
        id: "marketer-1", name: "مسوق الفاتورة", code: "M-INV",
        commissionType: "نسبة من هامش الربح", commissionRate: 20, status: "نشط"
      }]
    }
  };
  snapshot = applyShopOperation(snapshot, {
    id: "invoice-op-1",
    type: "invoice.create",
    createdAt: "2026-12-22T10:00:00.000Z",
    payload: {
      invoice: {
        id: "invoice-1", code: "S-INV-1", name: "المبيعات",
        partyId: "party-cash", branchId: "branch-main",
        cart: [{ itemId: "item-1", q: 2, p: 100, cost: 60 }],
        disc: 0, total: 200, refId: null, sellerId: null,
        marketerId: "marketer-1", pay: -1, paidAmount: 0,
        date: "2026-12-22", hour: 10, createdAt: "2026-12-22T10:00:00.000Z"
      }
    }
  });
  assert.equal(snapshot.docs[0].marketerId, "marketer-1");
  assert.equal(snapshot.docs[0].marketerName, "مسوق الفاتورة");
  snapshot = applyShopOperation(snapshot, {
    id: "affiliate-settlement-op",
    type: "business.record.save",
    createdAt: "2026-12-22T10:05:00.000Z",
    payload: {
      systemKey: "commerce-operations",
      moduleKey: "module-10",
      record: {
        id: "affiliate-settlement-1", settlementNo: "MS-INV-1",
        marketer: "مسوق الفاتورة", from: "2026-12-22", to: "2026-12-22", status: "مستحقة"
      }
    }
  });
  const settlement = snapshot.businessSystems["commerce-operations"]["module-10"][0];
  assert.equal(settlement.sales, 200);
  assert.equal(settlement.cost, 120);
  assert.equal(settlement.grossProfit, 80);
  assert.equal(settlement.commission, 16);
});
