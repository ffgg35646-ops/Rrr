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

test("booking summary gives every supported domain a dedicated guided entry point", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /\{isBookingSystem && activeModuleDef\?\.key === "module-01" && <section className="erp-panel">/);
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
  assert.match(screen, /if \(!service\) \{ setMessage\("اختر خدمة معرفة مسبقًا\."/);
  assert.match(screen, /findBookingSlotIssue\(/);
  assert.match(screen, /bookingSupplierParties = isBookingSystem/);
  assert.match(screen, /const findBookingResource = \(resourceName: unknown/);
  assert.match(screen, /String\(form\.resource \|\| ""\)\.trim\(\) && !resource/);
  assert.match(screen, /predefinedResourceChoice = isBookingSystem && activeModuleDef\.key === "module-06" && field\.key === "resource"/);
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
  assert.ok(screen.includes('{isBookingSystem && activeModuleDef?.key === "module-01" && <section className="erp-panel">'));
  assert.ok(screen.includes('حجز جديد'));
});

test("clinic bookings and subscriptions reuse existing sales customers and supplier doctors", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /const isClinicBooking = isBookingSystem && activeBookingDomain === "clinic"/);
  assert.match(screen, /clinicPatientParties = isClinicBooking[\\s\\S]*snapshot\\.parties\\.filter\\(\\(party\\) => party\\.c === 1 && !party\\.off/);
  assert.match(screen, /clinicDoctorDirectoryRows[\\s\\S]*snapshot\\.parties\\.filter\\(\\(party\\) => party\\.c === 0/);
  assert.match(screen, /isClinicBooking && \\[\\"module-06\\",\\"module-08\\",\\"module-09\\",\\"module-11\\"\\]\\.includes\\(activeModuleDef\\.key\\) && field\\.key === \\"customer\\"/);
  assert.match(screen, /value=\\{form\\.partyId \\|\\| \\"\\"\\}[\\s\\S]*clinicPatientParties\\.map\\(\\(patient\\) =>/);
  assert.match(screen, /اختر المريض من العملاء المسجلين/);
  assert.match(screen, /const clinicPatient = usesClinicPatient[\\s\\S]*party\\.id === String\\(form\\.partyId \\|\\| \\"\\"\\)/);
  assert.match(screen, /baseRecord\\.partyId = clinicPatient\\.id/);
  assert.match(screen, /if \\(isClinicBooking\\) \\{[\\s\\S]*party\\.c === 0 && party\\.n === name/);
  assert.match(screen, /clinicSubscriptionPatient\\?\\.id \\|\\| await bookingParty/);
  assert.match(screen, /const clinicInvoicePatient = isClinicBooking[\\s\\S]*party\\.c === 1 && !party\\.off/);
  assert.match(screen, /if \\(isClinicBooking && !clinicInvoicePatient\\) throw new Error\\(/);
  assert.match(screen, /const partyId = isClinicBooking \\? clinicInvoicePatient!\\.id : String\\(row\\.partyId/);
  assert.match(screen, /subscriptionPartyId/);
  assert.match(screen, /فتح سجل العملاء لإضافة المرضى/);
  assert.match(screen, /فتح سجل الموردين لإضافة الأطباء/);
  assert.match(screen, /field.key === "resource" \? <select value=\{form.resourcePartyId \|\| ""\}/);
  assert.match(screen, /baseRecord.resourcePartyId = clinicDoctor.id/);
  assert.match(screen, /party.id === String\(form.resourcePartyId \|\| ""\) \|\| party.n === String\(form.resource \|\| ""\)/);

});
