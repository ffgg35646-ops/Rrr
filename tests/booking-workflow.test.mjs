import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildBookingCalendarWeek,
  buildRecurringBookingDates,
  calculateBookingOccupancy,
  findBookingSlotIssue,
  normalizeBookingServiceName,
  findBookingServiceByName,
  isBookingServiceAvailable,
  mergeBookingRecords
} from "../lib/booking-workflow.ts";

const resource = {
  id: "room-1", name: "قاعة 1", status: "نشط", capacity: 1,
  workStart: "09:00", workEnd: "17:00", workingDays: "الإثنين،الأربعاء،الخميس،الجمعة",
  breaks: "12:00-13:00"
};
const service = { id: "service-1", name: "جلسة", status: "متاحة", capacity: 1 };
const base = {
  date: "2026-12-28", time: "10:00", duration: 60, resource, service,
  settings: {}, bookings: []
};


test("booking service names match despite Arabic marks, invisible direction characters and spacing", () => {
  assert.equal(normalizeBookingServiceName(" حِصَّة  عَرَبِيّ "), "حصة عربي");
  assert.equal(normalizeBookingServiceName("\u200fحصة\u200f   عربي"), "حصة عربي");
  assert.equal(normalizeBookingServiceName("حصةـ عربي"), "حصة عربي");
});

test("booking service lookup resolves the saved service consistently across booking actions", () => {
  const service = { id: "arabic-lesson", name: "حصة عربي", price: 120, duration: 45, status: "متاحة" };
  const rows = [service];
  assert.equal(findBookingServiceByName(rows, " حِصَّة  عَرَبِيّ ")?.id, "arabic-lesson");
  assert.equal(findBookingServiceByName(rows, "\u200fحصة عربي\u200f")?.price, 120);
  assert.equal(findBookingServiceByName(rows, "خدمة أخرى"), undefined);
});

test("booking service availability accepts active labels and rejects explicitly disabled services", () => {
  for (const status of ["متاحة", "نشط", "نشطة", "متاح", "فعال", ""]) {
    assert.equal(isBookingServiceAvailable(status), true, status);
  }
  for (const status of ["موقوف", "موقوفة", "غير متاحة", "غير نشطة", "معطل"]) {
    assert.equal(isBookingServiceAvailable(status), false, status);
  }
});

test("booking service lookup prefers an available duplicate with the same name", () => {
  const rows = [
    { id: "inactive", name: "حصة عربي", status: "موقوف", price: 90 },
    { id: "active", name: "حصة عربي", status: "نشطة", price: 120 }
  ];
  assert.equal(findBookingServiceByName(rows, "حصة عربي")?.id, "active");
});

test("booking rows merge legacy records without duplicating IDs or booking numbers", () => {
  const current = [{ id: "new-1", bookingNo: "BK-100", date: "2026-12-29" }];
  const legacy = [
    { id: "new-1", bookingNo: "BK-100", date: "2026-12-29" },
    { id: "legacy-2", bookingNo: "BK-200", date: "2026-12-28" },
    { id: "legacy-3", bookingNo: "BK-100", date: "2026-12-27" },
    { id: "legacy-4", bookingNo: "BK-400", date: "2026-12-26" }
  ];
  assert.deepEqual(mergeBookingRecords(current, legacy).map((row) => row.id), ["new-1", "legacy-2", "legacy-4"]);
});

test("booking slot accepts an available time inside resource hours", () => {
  assert.equal(findBookingSlotIssue(base), null);
});

test("booking workday settings accept JSON arrays saved by the weekday picker", () => {
  const jsonDays = JSON.stringify(["الإثنين", "الأربعاء", "الخميس", "الجمعة"]);
  const jsonResource = { ...resource, workingDays: jsonDays };
  assert.equal(findBookingSlotIssue({ ...base, resource: jsonResource }), null);
  assert.match(findBookingSlotIssue({ ...base, resource: { ...jsonResource, workingDays: JSON.stringify(["الثلاثاء"]) } }) || "", /لا يعمل/);
  assert.equal(findBookingSlotIssue({ ...base, resource: { ...resource, workingDays: "1,3,4,5" } }), null);
});

test("booking slot rejects malformed dates, times and non-positive durations", () => {
  assert.match(findBookingSlotIssue({ ...base, date: "28-12-2026" }) || "", /تاريخ/);
  assert.match(findBookingSlotIssue({ ...base, date: "2026-02-31" }) || "", /تاريخ/);
  assert.match(findBookingSlotIssue({ ...base, time: "25:70" }) || "", /وقت/);
  assert.match(findBookingSlotIssue({ ...base, duration: 0 }) || "", /مدة/);
});

test("booking slot rejects resource breaks and non-working days but ignores removed holiday settings", () => {
  assert.match(findBookingSlotIssue({ ...base, time: "12:15" }) || "", /راحة/);
  assert.equal(findBookingSlotIssue({ ...base, settings: { holidays: "2026-12-28" } }), null);
  assert.match(findBookingSlotIssue({ ...base, date: "2026-12-29" }) || "", /لا يعمل/);
});

test("booking slot prevents overlapping appointments but allows adjacent appointments", () => {
  const existing = [{ id: "old", date: base.date, time: "10:30", duration: 30, resource: resource.name, status: "مؤكد" }];
  assert.match(findBookingSlotIssue({ ...base, bookings: existing }) || "", /السعة/);
  assert.equal(findBookingSlotIssue({ ...base, time: "11:00", bookings: existing }), null);
});

test("booking slot honors resource and service concurrent capacity and ignores cancelled records", () => {
  const existing = [{ id: "old", date: base.date, time: "10:00", duration: 60, resource: resource.name, status: "ملغي" }];
  assert.equal(findBookingSlotIssue({ ...base, bookings: existing }), null);
  assert.equal(findBookingSlotIssue({ ...base, resource: { ...resource, capacity: 2 }, service: { ...service, capacity: 2 }, bookings: [
    { id: "one", date: base.date, time: "10:00", duration: 60, resource: resource.name, status: "مؤكد" }
  ] }), null);
});

test("booking slot separates providers by linked supplier account even when names match", () => {
  const linkedDoctor = { ...resource, id: "supplier-1", name: "د. أحمد" };
  const anotherDoctor = [{ id: "old", date: base.date, time: "10:00", duration: 60, resource: "د. أحمد", resourcePartyId: "supplier-2", status: "مؤكد" }];
  assert.equal(findBookingSlotIssue({ ...base, resource: linkedDoctor, bookings: anotherDoctor }), null);
  const sameDoctor = [{ ...anotherDoctor[0], resourcePartyId: "supplier-1" }];
  assert.match(findBookingSlotIssue({ ...base, resource: linkedDoctor, bookings: sameDoctor }) || "", /السعة/);
});

test("booking slot ignores the removed global buffer setting", () => {
  const existing = [{ id: "old", date: base.date, time: "09:00", duration: 60, resource: resource.name, status: "مؤكد" }];
  assert.equal(findBookingSlotIssue({ ...base, time: "10:05", settings: { slotBuffer: 10 }, bookings: existing }), null);
});


test("booking slot can be created without assigning a provider and still respects service capacity", () => {
  assert.equal(findBookingSlotIssue({ ...base, resource: undefined, bookings: [] }), null);
  const existing = [{ id: "old", date: base.date, time: "10:00", duration: 60, service: service.name, resource: "", status: "مؤكد" }];
  assert.match(findBookingSlotIssue({ ...base, resource: undefined, bookings: existing }) || "", /السعة المتاحة للخدمة/);
});

test("weekly and monthly recurrence generate stable calendar dates", () => {
  assert.deepEqual(buildRecurringBookingDates("2026-12-28", "أسبوعي", 3), ["2026-12-28","2027-01-04","2027-01-11"]);
  assert.deepEqual(buildRecurringBookingDates("2027-01-31", "شهري", 3), ["2027-01-31","2027-02-28","2027-03-31"]);
  assert.deepEqual(buildBookingCalendarWeek("2026-12-30"), ["2026-12-27","2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02"]);
});

test("booking slot respects business-wide hours and service resource requirements", () => {
  assert.match(findBookingSlotIssue({ ...base, time: "08:30", settings: { workStart: "09:00", workEnd: "16:00" } }) || "", /ساعات عمل النشاط/);
  assert.match(findBookingSlotIssue({ ...base, resource: { ...resource, kind: "طبيب" }, service: { ...service, resourceKind: "قاعة" } }) || "", /نوع مقدم الخدمة/);
});

test("resource occupancy excludes non-working days and cancelled bookings without legacy holidays", () => {
  const result = calculateBookingOccupancy({
    resources: [{ name: "قاعة 1", capacity: 2, workStart: "09:00", workEnd: "17:00", workingDays: "الإثنين", breaks: "12:00-13:00" }],
    bookings: [
      { id: "one", date: "2026-12-28", time: "10:00", duration: 60, resource: "قاعة 1", status: "مؤكد" },
      { id: "cancelled", date: "2026-12-28", time: "11:00", duration: 60, resource: "قاعة 1", status: "ملغي" },
      { id: "holiday", date: "2026-12-29", time: "10:00", duration: 60, resource: "قاعة 1", status: "مؤكد" }
    ],
    settings: {}, fromDate: "2026-12-28", toDate: "2026-12-29"
  });
  assert.equal(result[0].bookingCount, 1);
  assert.equal(result[0].bookedMinutes, 60);
  assert.equal(result[0].availableMinutes, 840);
  assert.equal(result[0].occupancyPercent, 7.1);
});


test("domain-specific booking page labels resolve to the dedicated booking workspace", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /"حجوزات المرضى":\s*"custom-bookings"/);
  assert.match(screen, /"حجوزات الطلاب":\s*"custom-bookings"/);
  assert.match(screen, /"حجوزات الملاعب":\s*"playgrounds"/);
  assert.match(screen, /"معاينات العملاء":\s*"custom-bookings"/);
  assert.match(screen, /systems\.find\(\(system\) => system\.key === \(shippingSystemAliases\[page\] \|\| bookingSystemAliases\[page\] \|\| \(shippingNavigationModules\[page\] \?/);
});


test("booking sidebar entries open dedicated pages instead of one crowded tab strip", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes('"الحجوزات": "module-01"'));
  assert.ok(screen.includes('"مواعيد الحجوزات": "module-06"'));
  assert.ok(screen.includes('"عملاء الحجوزات": "module-03"'));
  assert.ok(screen.includes('"مقدمو الخدمة": "module-04"'));
  assert.ok(screen.includes('"خدمات الحجوزات": "module-05"'));
  assert.ok(screen.includes('"باقات الحجوزات": "module-07"'));
  assert.ok(screen.includes('"اشتراكات الحجوزات": "module-11"'));
  assert.ok(screen.includes('"مدفوعات الحجوزات": "module-08"'));
  assert.equal(screen.includes('"إلغاء واسترداد الحجوزات": "module-09"'), false);
  assert.equal(app.includes('"إلغاء واسترداد الحجوزات"'), false);
  assert.ok(screen.includes('moduleKey: "module-09", record:'));
  assert.ok(screen.includes('onClick={() => void cancelBooking(row)}'));
  assert.ok(screen.includes('"تقارير الحجوزات": "module-10"'));
  assert.ok(screen.includes('"إعدادات الحجز": "module-02"'));
  assert.ok(screen.includes('setActiveModule(selectedSystemKey ? (bookingNavigationModules[page] || shippingNavigationModules[page] || "module-01") : "")'));
  assert.ok(screen.includes('{!isBookingSystem && <section className="erp-panel"><h2>أقسام النظام</h2>'));
  assert.ok(screen.includes('{isBookingSystem && activeModuleDef?.key === "module-01" && <section className="erp-panel">'));
  assert.ok(screen.includes('<button type="button" className="erp-action primary" onClick={() => {'));
  assert.equal(screen.includes('onNavigate("عملاء الحجوزات")'), false);
  assert.equal(screen.includes('onNavigate("مقدمو الخدمة")'), false);
  assert.equal(screen.includes('onNavigate("خدمات الحجوزات")'), false);

  assert.ok(app.includes('"الحجوزات": ["الحجوزات", "مواعيد الحجوزات"'));
  assert.ok(screen.includes('{isBookingSystem && bookingNavigationModules[page] && activeModuleDef ? bookingModuleLabel(activeModuleDef.key, activeModuleDef.label) : bookingPageTitle}'));
  assert.ok(screen.includes('<h2>{isBookingSystem ? bookingModuleLabel(activeModuleDef.key, activeModuleDef.label) : activeModuleDef.label}</h2>'));
  assert.ok(app.includes('if (BOOKING_NAVIGATION_PAGES.has(page) && typeof explicitUserPage === "boolean") return explicitUserPage;'));
  assert.ok(app.includes('"عملاء الحجوزات":"عملاء الحجوزات"'));
  assert.ok(app.includes('"مقدمو الخدمة":"موارد الحجوزات"'));
  assert.ok(app.includes('"خدمات الحجوزات":"خدمات الحجوزات"'));
  assert.ok(app.includes('"إعدادات الحجز":"إعدادات الحجوزات"'));
  assert.ok(workspace.includes('"اشتراكات الحجوزات"'));
});

test("new supplier records inherit the partner list of their assigned branch while edits preserve an explicit choice", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.ok(workspace.includes('const supplierRecordBranchId = editingSupplier?.branchId || selectedBranchId || activeBranches[0]?.id || "";'));
  assert.ok(workspace.includes('const supplierRecordBranch = snapshot.branches.find((branch) => branch.id === supplierRecordBranchId);'));
  assert.ok(workspace.includes("const supplierPartnerList = editingSupplier"));
  assert.ok(workspace.includes("? draft.partnerList"));
  assert.ok(workspace.includes('draft.partnerList || supplierRecordBranch?.partnerList || snapshot.systemSettings.partnerLists?.[0] || ""'));
  assert.ok(workspace.includes("branchId: supplierRecordBranchId, code: draft.code.trim(), partnerList: supplierPartnerList"));
});

test("booking provider dropdown includes saved supplier accounts and permits no provider", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes("bookingSupplierParties = isBookingSystem"));
  assert.ok(screen.includes("snapshot.parties.filter((party) => party.c === 0 && !party.off && isPartyAvailableInBranch"));
  assert.ok(screen.includes("[...moduleOptions, ...bookingSupplierParties.map"));
  assert.ok(screen.includes("const findBookingResource = (resourceName: unknown"));
  assert.ok(screen.includes("const supplierParty = snapshot.parties.find"));
  assert.ok(screen.includes('if (String(form.resource || "").trim() && !resource)'));
  assert.ok(screen.includes("const recurringResource = findBookingResource(values.resourcePartyId || values.resource"));
  assert.ok(screen.includes('activeModuleDef.key === "module-10" && field.key === "resource"'));
  assert.ok(screen.includes('setMessage(`أدخل اسم ${bookingSettings.resourceLabel}.`)'));
  assert.ok(app.includes('pageTarget === "الموردون"'));
});

test("booking service is optional while provider remains an optional predefined choice", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /optionalBookingServiceChoice = isBookingSystem && activeModuleDef\.key === "module-06" && field\.key === "service"/);
  assert.match(screen, /resourceLabel: "الطبيب"/);
  assert.match(screen, /resourceLabel: "الشيف"/);
  assert.match(screen, /resourceLabel: "المورد"/);
  assert.match(screen, /savedService \|\| \{ name: "", duration: Number\(form\.duration \|\| 30\)/);
  assert.match(screen, /options\.length \|\| optionalBookingServiceChoice \|\| predefinedResourceChoice/);
  assert.match(screen, /field\.key === "service" && field\.options \? <select value=\{form\.service \|\| ""\}/);
  assert.match(screen, /بدون تحديد خدمة \(اختياري\)/);
  assert.match(screen, /predefinedResourceChoice = isBookingSystem && activeModuleDef\.key === "module-06" && field\.key === "resource"/);
});


test("every booking-enabled domain shares its own service master with booking selection and save", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  for (const domain of ["clinic", "teachers", "law-office", "flight-booking", "driving-school", "playgrounds", "gym", "salon", "real-estate", "restaurant", "cafe", "custom"]) {
    assert.ok(screen.includes(domain), `booking domain ${domain} must remain supported`);
  }
  assert.match(screen, /const bookingDomainDataKeys = \[\.\.\.new Set\(\[/);
  assert.match(screen, /bookingDomainDataKeys\.flatMap\(\(domainKey\) => allData\[domainKey\]\?\.\["module-05"\]/);
  assert.match(screen, /field\.key === "service" \? bookingServiceRows/);
  assert.match(screen, /const savedService = findBookingServiceByName\(bookingServiceRows, form\.service\)/);
  assert.match(screen, /const selectedService = findBookingServiceByName\(bookingServiceRowsForBranch\(values\.branchId \|\| selectedBookingBranchId\), values\.service\)/);
  assert.match(screen, /const savedRecurringService = findBookingServiceByName\(bookingServiceRows, values\.service\)/);
});

test("all booking domains use the same teaching booking workflow modules and defaults", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes('const coreWorkflowLinks = isBookingSystem ? ('));
  assert.ok(screen.includes(': isBookingSystem ? activeModuleDef?.key === "module-06" ? activeFields.filter'));
  assert.ok(screen.includes('const bookingReadOnlyModule = (isBookingSystem &&'));
  for (const moduleKey of ["module-03", "module-04", "module-05", "module-06", "module-11"]) {
    assert.ok(screen.includes('if (isBookingSystem && activeModuleDef?.key === "' + moduleKey + '")') ||
      screen.includes('if (isBookingSystem && isTeacherBookingDomain && activeModuleDef?.key === "' + moduleKey + '")'));
  }
  assert.equal(screen.includes('selected?.key === "custom-bookings" && activeModuleDef?.key === "module-06"'), false);
});

test("booking workday chips and occupancy report printing are shared by every booking domain", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /const isBookingSystem = selectedSystemKey === "custom-bookings" \|\| selectedSystemKey === "playgrounds"/);
  assert.match(screen, /isBookingSystem && field\.key === "workingDays"/);
  assert.match(screen, /booking-weekday-options/);
  assert.match(screen, /booking-report-print-area/);
  assert.match(screen, /booking-report-printing/);
});

test("booking settings keep only activity hours, working days and one free-text service policy", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  const settingsFields = screen.split("\n").find((line) => line.includes('f("businessType"'));
  assert.ok(settingsFields);
  for (const field of [
    'f("businessType","نوع النشاط"',
    'f("workStart","بداية العمل","time")',
    'f("workEnd","نهاية العمل","time")',
    'f("workingDays","أيام العمل")',
    'f("servicePolicy","سياسة الخدمة","textarea")'
  ]) assert.ok(settingsFields.includes(field), field);
  for (const removed of [
    "customerLabel", "serviceLabel", "holidays", "cancellationPolicy",
    "cancellationHours", "refundPercent", "noShowRefundPercent", "slotBuffer"
  ]) assert.equal(settingsFields.includes(removed), false, removed);
  assert.equal(screen.includes("bookingSettings.depositPercent"), false);
  assert.equal(screen.includes("bookingSettings.cancellationHours"), false);
  assert.equal(screen.includes("bookingSettings.refundPercent"), false);
  assert.equal(screen.includes("bookingSettings.noShowRefundPercent"), false);
  assert.match(screen, /f\("depositPercent","نسبة العربون","number"\)/);
});

test("booking cancellation and refund history remain active while the dedicated page is hidden", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const menu = app.match(/"الحجوزات": \[([^\]]+)\]/)?.[1] || "";
  assert.equal(menu.includes("إلغاء واسترداد الحجوزات"), false);
  assert.equal(app.includes('"إلغاء واسترداد الحجوزات": ["الحجوزات"]'), false);
  assert.equal(app.includes('"إلغاء واسترداد الحجوزات"'), false);
  assert.match(screen, /onClick=\{\(\) => void cancelBooking\(row\)\}/);
  assert.match(screen, /moduleKey: "module-09", record:/);
  assert.match(screen, /bookingRefundRecords = allData\[dataSystemKey\]\?\.\["module-09"\]/);
});


test("teacher subscriptions and payments are accessed from each student row", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(app.includes('const isEmbeddedTeacherBookingPage = (page: string) => activeBusinessDomainKey === "teachers"'));
  assert.ok(app.includes('!isEmbeddedTeacherBookingPage(page.targetPage)'));
  assert.ok(screen.includes('isTeacherBookingDomain && activeModuleDef.key === "module-03"'));
  assert.ok(screen.includes('<option value="subscriptions">اشتراكات الطالب</option>'));
  assert.ok(screen.includes('<option value="payments">مدفوعات</option>'));
  assert.ok(screen.includes('title={studentRecordDetail.section === "subscriptions" ? "اشتراكات الطالب" : "مدفوعات الطالب"}'));
  assert.ok(screen.includes('getStudentRelatedRecords("module-11")'));
  assert.ok(screen.includes('getStudentRelatedRecords("module-08")'));
  assert.ok(screen.includes('setStudentRecordDetail(null); openBookingPayment(subscription,"module-11")'));
  assert.ok(screen.includes('studentPartyId = String(student.partyId || student.id || "")'));
  assert.ok(screen.includes('replace(/\\D/g, "")'));
});


test("editing a teacher student loads and saves the linked customer's actual balance", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes('values.balance = String(studentParty?.bal || 0)'));
  assert.ok(screen.includes('bal: values.balance !== undefined && values.balance !== "" ? Number(values.balance) : Number(linkedParty?.bal || 0)'));
});

test("teacher student registration amount is saved and invoiced from the student form", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes('f("amount", "المبلغ المبدئي", "number")'));
  assert.ok(screen.includes('teacherStudentModule ? [f("amount", "المبلغ المبدئي", "number"), f("balance", "الرصيد", "number")] : []'));
  assert.ok(screen.includes("saveStudentRegistrationFee("));
  assert.ok(screen.includes('notes: "رسوم تسجيل الطالب · " + String(student.name || "")'));
  assert.ok(screen.includes('await onCommit("invoice.create", { invoice, autoCode: true })'));
  assert.ok(screen.includes('await onCommit("invoice.cancel", {'));
  assert.ok(screen.includes("studentFeeInvoiceId"));
  assert.ok(screen.includes("studentDetailFeeInvoice"));
  assert.ok(screen.includes('openBookingPayment(target,"student-fee")'));
  assert.ok(screen.includes('kind: moduleKey === "module-11" ? "اشتراك" : moduleKey === "student-fee" ? "رسوم تسجيل"'));
});

test("booking package sale supports multiple existing accounts across booking domains", () => {
  const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");
  assert.ok(screen.includes('const [subscriptionPartyIds, setSubscriptionPartyIds] = useState<string[]>([""])'));
  assert.ok(screen.includes("+ إضافة خانة اختيار"));
  assert.ok(screen.includes("const bookingPackageCustomerParties = clinicPatientParties;"));
  assert.ok(screen.includes("const selectedCustomerIds = subscriptionPartyIds.map"));
  assert.ok(screen.includes("selectedCustomerIds.map((customerId) => bookingPackageCustomerParties.find"));
  assert.ok(screen.includes("new Set(selectedCustomerIds).size !== selectedCustomerIds.length"));
  assert.ok(screen.includes("const targets = isBookingSystem"));
  assert.ok(screen.includes("customers.map((party) => ({ partyId: party.id, customer: party.n"));
  assert.ok(screen.includes("await createSubscriptionInvoice(subscription, false, bookingExtraLines)"));
  assert.ok(screen.includes('setSubscriptionPartyIds([""]); setSubscriptionSaleBatchId("")'));
  const packageModal = screen.split('{subscriptionPackageTarget && <ErpModal title="بيع باقة وتفعيل الاشتراك"')[1]?.split("{recordFormOpen &&")[0] || "";
  assert.ok(packageModal.includes("+ إضافة خانة اختيار"));
  assert.equal(packageModal.includes("إضافة عميل جديد"), false);
});
