import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-14T10:00:00.000Z";
const save = (state, id, systemKey, moduleKey, record) => applyShopOperation(state, {
  id, type: "business.record.save", createdAt: at,
  payload: { systemKey, moduleKey, record: { branchId: "branch-main", ...record } }
});

test("computer serial registration must reference an inventory item and remain unique", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "computer-shop": {
        "module-05": [{ id: "stock-1", itemCode: "PC-1", name: "حاسب مكتبي", quantity: 3 }]
      }
    }
  };
  state = save(state, "serial-save", "computer-shop", "module-04", {
    id: "serial-1", serial: "SN-100", itemCode: "PC-1",
    purchaseDate: "2026-12-01", warrantyEnd: "2027-12-01"
  });
  assert.equal(state.systemSettings.preferences.businessSystems["computer-shop"]["module-04"][0].itemCode, "PC-1");
  assert.throws(() => save(state, "serial-unknown", "computer-shop", "module-04", {
    id: "serial-2", serial: "SN-200", itemCode: "UNKNOWN",
    purchaseDate: "2026-12-01", warrantyEnd: "2027-12-01"
  }), /صنف غير مسجل في مخزون/);
  assert.throws(() => save(state, "serial-duplicate", "computer-shop", "module-04", {
    id: "serial-3", serial: "SN-100", itemCode: "PC-1",
    purchaseDate: "2026-12-01", warrantyEnd: "2027-12-01"
  }), /الرقم التسلسلي مسجل بالفعل/);
});

test("computer warranties and repair orders require registered serials and a sequential repair lifecycle", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "computer-shop": {
        "module-04": [{ id: "serial-1", serial: "SN-100", itemCode: "PC-1", purchaseDate: "2026-12-01" }],
        "module-07": [],
        "module-08": []
      }
    }
  };
  state = save(state, "warranty-save", "computer-shop", "module-07", {
    id: "warranty-1", serial: "SN-100", customer: "عميل", warrantyStart: "2026-12-01",
    warrantyEnd: "2027-12-01", status: "ساري"
  });
  assert.equal(state.systemSettings.preferences.businessSystems["computer-shop"]["module-07"].length, 1);
  assert.throws(() => save(state, "warranty-invalid", "computer-shop", "module-07", {
    id: "warranty-2", serial: "SN-MISSING", customer: "عميل", warrantyStart: "2026-12-01",
    warrantyEnd: "2027-12-01", status: "ساري"
  }), /الرقم التسلسلي غير مسجل/);
  assert.throws(() => save(state, "warranty-dates", "computer-shop", "module-07", {
    id: "warranty-3", serial: "SN-100", customer: "عميل", warrantyStart: "2027-12-01",
    warrantyEnd: "2026-12-01", status: "ساري"
  }), /بداية الضمان ونهايته/);

  state = save(state, "repair-create", "computer-shop", "module-08", {
    id: "repair-1", requestNo: "REP-1", customer: "عميل", device: "حاسب مكتبي",
    serial: "SN-100", issue: "لا يعمل", receivedAt: "2026-12-14"
  });
  assert.equal(state.systemSettings.preferences.businessSystems["computer-shop"]["module-08"][0].status, "مستلم");
  assert.throws(() => save(state, "repair-skip", "computer-shop", "module-08", {
    ...state.systemSettings.preferences.businessSystems["computer-shop"]["module-08"][0],
    status: "جاهز"
  }), /انتقال حالة الصيانة غير مسموح/);

  for (const status of ["قيد الفحص", "قيد الإصلاح", "جاهز", "تم التسليم"]) {
    const current = state.systemSettings.preferences.businessSystems["computer-shop"]["module-08"][0];
    state = save(state, "repair-" + status, "computer-shop", "module-08", { ...current, status });
  }
  assert.equal(state.systemSettings.preferences.businessSystems["computer-shop"]["module-08"][0].status, "تم التسليم");
  assert.throws(() => save(state, "repair-reopen", "computer-shop", "module-08", {
    ...state.systemSettings.preferences.businessSystems["computer-shop"]["module-08"][0],
    status: "قيد الفحص"
  }), /انتقال حالة الصيانة غير مسموح/);
});

test("spare-part vehicle compatibility requires a registered part, make and model year range", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    businessSystems: {
      "spare-parts": {
        "module-02": [{ id: "part-1", code: "ALT-1", partNo: "ALT-1", name: "فلتر زيت" }],
        "module-03": [{ id: "vehicle-1", brand: "Toyota", model: "Corolla", yearFrom: 2017, yearTo: 2022 }],
        "module-04": []
      }
    }
  };
  state = save(state, "compatibility-save", "spare-parts", "module-04", {
    id: "compat-1", partNo: "ALT-1", vehicle: "Toyota", model: "Corolla", year: 2020,
    notes: "محرك 1.6"
  });
  assert.equal(state.systemSettings.preferences.businessSystems["spare-parts"]["module-04"][0].year, 2020);
  assert.throws(() => save(state, "compatibility-year", "spare-parts", "module-04", {
    id: "compat-2", partNo: "ALT-1", vehicle: "Toyota", model: "Corolla", year: 2014
  }), /خارج نطاق سنوات الموديل/);
  assert.throws(() => save(state, "compatibility-part", "spare-parts", "module-04", {
    id: "compat-3", partNo: "MISSING", vehicle: "Toyota", model: "Corolla", year: 2020
  }), /رقم القطعة غير مسجل/);
});
