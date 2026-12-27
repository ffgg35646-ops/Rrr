import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { countHRMSShiftDaysInMonth, normalizeHRMSShiftDays } from "../lib/hrms-shifts.ts";

const op = (id, type, payload) => ({ id, type, payload, createdAt: "2026-12-26T12:00:00.000Z" });

test("weekday normalization keeps all seven days in Saturday-to-Friday order and supports legacy values", () => {
  assert.deepEqual(
    normalizeHRMSShiftDays(["الجمعة", "الاحد", "الاتنين", "السبت", "الأحد"]),
    ["السبت", "الأحد", "الإثنين", "الجمعة"]
  );
  assert.deepEqual(
    normalizeHRMSShiftDays("الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس"),
    ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"]
  );
  assert.deepEqual(normalizeHRMSShiftDays('["السبت","الجمعة"]'), ["السبت", "الجمعة"]);
});

test("monthly shift-day count uses actual weekdays in the selected calendar month", () => {
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد"], "2026-12"), 8);
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد", "الجمعة"], "2026-12"), 12);
  assert.equal(countHRMSShiftDaysInMonth(["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"], "2024-02"), 29);
  assert.equal(countHRMSShiftDaysInMonth(["السبت"], "invalid-month"), 0);
});

test("saving a shift canonicalizes selected weekdays and stores its weekly-day count", () => {
  const state = createDefaultSnapshot();
  const saved = applyShopOperation(state, op("shift-create", "hrms.save", {
    kind: "shifts",
    record: {
      id: "shift-morning",
      name: "الوردية الصباحية",
      start: "09:00",
      end: "17:00",
      graceMinutes: "10",
      days: ["الجمعة", "الاحد", "الاتنين"]
    }
  }));
  const shift = saved.hrms.shifts.find(row => row.id === "shift-morning");
  assert.deepEqual(shift.days, ["الأحد", "الإثنين", "الجمعة"]);
  assert.equal(shift.weeklyDaysCount, 3);
  assert.equal(shift.graceMinutes, 10);
  assert.equal(state.hrms.shifts.length, 0, "the source snapshot must remain unchanged");
});

test("saving a shift rejects an empty workweek and invalid work times", () => {
  const state = createDefaultSnapshot();
  assert.throws(() => applyShopOperation(state, op("shift-no-days", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-no-days", name: "وردية", start: "09:00", end: "17:00", days: [] }
  })), /حدد يوم عمل واحدًا على الأقل/);
  assert.throws(() => applyShopOperation(state, op("shift-invalid-time", "hrms.save", {
    kind: "shifts",
    record: { id: "shift-invalid-time", name: "وردية", start: "25:00", end: "17:00", days: ["السبت"] }
  })), /وقت بداية ونهاية صحيحين/);
});

test("HRMS shift page uses weekday checkboxes, employee shift selection, monthly count, and existing salary data", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /type==="weekdays"/);
  assert.match(screen, /type="checkbox"/);
  assert.match(screen, /type==="shift-select"/);
  assert.match(screen, /monthlyDaysCount/);
  assert.match(screen, /employeeMonthlySalary/);
  assert.match(screen, /إجمالي المرتبات/);
  assert.match(screen, /لا يتم إنشاء مرتب منفصل للوردية/);
});
