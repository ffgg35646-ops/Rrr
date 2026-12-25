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

test("booking screen gives every supported domain a shared guided entry point", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /\{isBookingSystem && <section className="erp-panel">/);
  assert.match(screen, /bookingProfile\.title/);
  assert.match(screen, /bookingProfile\.customerLabel/);
  assert.match(screen, /bookingProfile\.resourceLabel/);
  assert.match(screen, /bookingProfile\.serviceLabel/);
  assert.match(screen, /حجز جديد/);
  assert.match(screen, /جدول المواعيد/);
  assert.match(screen, /سجّل الموعد بربطه بـ\$\{bookingProfile\.customerLabel\}/);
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
  assert.ok(catalog.includes('key: "gym", name: "نظام إدارة الجيمات", target: "نظام إدارة الجيمات", pages: ["نظام إدارة الجيمات", "الحجوزات", ...common, "نقاط البيع"]'));
  assert.ok(catalog.includes('key: "salon", name: "نظام إدارة صالونات الحلاقة", target: "نظام إدارة صالونات الحلاقة", pages: ["نظام إدارة صالونات الحلاقة", "الحجوزات", ...common, "نقاط البيع"]'));
  assert.ok(catalog.includes('if (systemKey === "gym") return { "page:الحجوزات": "حجوزات الأعضاء" };'));
  assert.ok(catalog.includes('if (systemKey === "salon") return { "page:الحجوزات": "حجوزات العملاء" };'));
  assert.ok(screen.includes('"حجوزات الأعضاء": "custom-bookings"'));
  assert.ok(screen.includes('"حجوزات العملاء": "custom-bookings"'));
  assert.ok(screen.includes('gym: { title: "حجوزات الأعضاء والحصص"'));
  assert.ok(screen.includes('salon: { title: "حجوزات العملاء والخدمات"'));
  assert.ok(screen.includes('{isBookingSystem && <section className="erp-panel">'));
  assert.ok(screen.includes('حجز جديد'));
});
