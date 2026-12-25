import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("clinic navigation opens the dedicated patient-booking workflow", () => {
  const catalog = read("../lib/platform-catalog.ts");
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(catalog, /if \(systemKey === "clinic"\) return \{ "page:الحجوزات": "حجوزات المرضى" \}/);
  assert.match(screen, /"حجوزات المرضى": "custom-bookings"/);
  assert.match(screen, /clinic: \{ title: "حجوزات العيادة"[\s\S]*?customerLabel: "المريض"[\s\S]*?resourceLabel: "الطبيب"[\s\S]*?serviceLabel: "الكشف \/ الخدمة"/);
});

test("clinic booking screen guides the operator through patient, doctor, medical service, and appointment", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /isClinicBookingSystem = isBookingSystem && activeBookingDomain === "clinic"/);
  assert.match(screen, /حجز كشف لمريض/);
  assert.match(screen, /١\. إضافة مريض/);
  assert.match(screen, /٢\. إضافة طبيب/);
  assert.match(screen, /٣\. إضافة كشف \/ خدمة طبية/);
  assert.match(screen, /٤\. جدول مواعيد المرضى/);
  assert.match(screen, /حجز كشف جديد/);
  assert.match(screen, /سجّل موعد الكشف بربطه بالمريض والطبيب والخدمة الطبية/);
});

test("clinic booking uses saved patient, doctor, and medical-service records", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /"module-06": \{ customer:\["module-03","name"\], service:\["module-05","name"\], resource:\["module-04","name"\]/);
  assert.match(screen, /اختر خدمة وموردًا\/مقدم خدمة معرفين مسبقًا/);
  assert.match(screen, /findBookingSlotIssue\(/);
});

test("booking navigation is available and clearly labeled for gyms and salons", () => {
  const catalog = read("../lib/platform-catalog.ts");
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(catalog, /key: "gym"[\\s\\S]*?pages: \\[.*?"الحجوزات"/);
  assert.match(catalog, /key: "salon"[\\s\\S]*?pages: \\[.*?"الحجوزات"/);
  assert.match(catalog, /systemKey === "gym"\\) return \\{ "page:الحجوزات": "حجوزات الأعضاء" \\}/);
  assert.match(catalog, /systemKey === "salon"\\) return \\{ "page:الحجوزات": "حجوزات العملاء" \\}/);
  assert.match(screen, /"حجوزات الأعضاء": "custom-bookings"/);
  assert.match(screen, /"حجوزات العملاء": "custom-bookings"/);
  assert.match(screen, /gym: \\{ title: "حجوزات الأعضاء والحصص"/);
  assert.match(screen, /salon: \\{ title: "حجوزات العملاء والخدمات"/);
  assert.match(screen, /\\{isBookingSystem && <section className="erp-panel">/);
  assert.match(screen, /حجز جديد/);
});
