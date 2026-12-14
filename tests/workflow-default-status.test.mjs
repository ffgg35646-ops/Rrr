import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const save = (state, id, systemKey, moduleKey, record) => applyShopOperation(state, {
  id, type: "business.record.save", baseVersion: state.version,
  createdAt: "2026-12-14T10:00:00.000Z",
  payload: { systemKey, moduleKey, record: { branchId: "branch-main", ...record } }
});

test("clinic appointment saves its initial status and rejects reopening a completed visit", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences.businessSystems = {
    clinic: {
      "module-02": [{ id: "patient-1", patientNo: "P-1", name: "مريض" }],
      "module-03": [{ id: "doctor-1", name: "طبيب", status: "نشط" }]
    }
  };
  state = save(state, "clinic-appointment", "clinic", "module-04", {
    id: "appointment-1", patient: "مريض", doctor: "طبيب", date: "2026-12-20", time: "10:00"
  });
  let row = state.systemSettings.preferences.businessSystems.clinic["module-04"][0];
  assert.equal(row.status, "جديد");
  state = save(state, "clinic-confirm", "clinic", "module-04", { ...row, status: "مؤكد" });
  row = state.systemSettings.preferences.businessSystems.clinic["module-04"][0];
  state = save(state, "clinic-arrived", "clinic", "module-04", { ...row, status: "حضر" });
  row = state.systemSettings.preferences.businessSystems.clinic["module-04"][0];
  assert.equal(row.status, "حضر");
  assert.throws(() => save(state, "clinic-reopen", "clinic", "module-04", { ...row, status: "مؤكد" }), /إعادة فتح موعد/);
});

test("gym membership persists active state and cannot be reopened after cancellation", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences.businessSystems = {
    gym: {
      "module-02": [{ id: "member-1", memberNo: "G-1", name: "عضو" }],
      "module-03": [{ id: "plan-1", name: "شهري", durationDays: 30, price: 300 }]
    }
  };
  state = save(state, "gym-subscription", "gym", "module-04", {
    id: "subscription-1", memberNo: "G-1", plan: "شهري",
    startDate: "2026-12-01", endDate: "2026-12-31", amount: 300
  });
  let row = state.systemSettings.preferences.businessSystems.gym["module-04"][0];
  assert.equal(row.status, "نشط");
  state = save(state, "gym-freeze", "gym", "module-04", { ...row, status: "مجمد" });
  row = state.systemSettings.preferences.businessSystems.gym["module-04"][0];
  state = save(state, "gym-cancel", "gym", "module-04", { ...row, status: "ملغي" });
  row = state.systemSettings.preferences.businessSystems.gym["module-04"][0];
  assert.equal(row.status, "ملغي");
  assert.throws(() => save(state, "gym-reopen", "gym", "module-04", { ...row, status: "نشط" }), /إعادة فتح اشتراك/);
});

test("salon booking persists reserved state and cannot reopen after no-show", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences.businessSystems = {
    salon: {
      "module-02": [{ id: "client-1", name: "عميل" }],
      "module-04": [{ id: "employee-1", name: "حلاق", status: "نشط" }],
      "module-05": [{ id: "service-1", name: "قص شعر", duration: 30, price: 80 }]
    }
  };
  state = save(state, "salon-booking", "salon", "module-03", {
    id: "booking-1", bookingNo: "B-1", client: "عميل", service: "قص شعر",
    employee: "حلاق", date: "2026-12-20", time: "10:00"
  });
  let row = state.systemSettings.preferences.businessSystems.salon["module-03"][0];
  assert.equal(row.status, "محجوز");
  state = save(state, "salon-confirm", "salon", "module-03", { ...row, status: "مؤكد" });
  row = state.systemSettings.preferences.businessSystems.salon["module-03"][0];
  state = save(state, "salon-no-show", "salon", "module-03", { ...row, status: "لم يحضر" });
  row = state.systemSettings.preferences.businessSystems.salon["module-03"][0];
  assert.equal(row.status, "لم يحضر");
  assert.throws(() => save(state, "salon-reopen", "salon", "module-03", { ...row, status: "مؤكد" }), /إعادة فتح حجز صالون/);
});

test("flight travel request persists the new-request state", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences.businessSystems = {
    "flight-booking": {
      "module-02": [{ id: "passenger-1", name: "مسافر" }]
    }
  };
  state = save(state, "flight-request", "flight-booking", "module-03", {
    id: "request-1", requestNo: "REQ-1", passenger: "مسافر", origin: "القاهرة",
    destination: "جدة", travelDate: "2027-01-10", budget: 5000
  });
  assert.equal(state.systemSettings.preferences.businessSystems["flight-booking"]["module-03"][0].status, "طلب جديد");
});
