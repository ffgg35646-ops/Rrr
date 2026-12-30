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
  assert.match(screen, /savedService \|\| \{ name: "", duration: Number\(form\.duration \|\| 30\)/);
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

test("all booking domains use their existing customer and supplier master accounts", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes("const isPartyDirectoryBooking = isBookingSystem;"));
  assert.ok(screen.includes("const clinicPatientParties = isBookingSystem"));
  assert.ok(screen.includes("party.c === 1 && !party.off && isPartyAvailableInBranch"));
  assert.ok(screen.includes("const clinicDoctorDirectoryRows: RecordRow[] = isBookingSystem"));
  assert.ok(screen.includes("party.c === 0 && isPartyAvailableInBranch"));
  assert.ok(screen.includes('isBookingSystem && ["module-06","module-08","module-09","module-11"].includes(activeModuleDef.key) && field.key === "customer"'));
  assert.ok(screen.includes('value={form.partyId || ""}'));
  assert.ok(screen.includes("clinicPatientParties.map((patient) =>"));
  assert.ok(screen.includes("اختر {bookingProfile.customerLabel} من العملاء"));
  assert.ok(screen.includes("const clinicPatient = usesClinicPatient ? snapshot.parties.find"));
  assert.ok(screen.includes("baseRecord.partyId = clinicPatient.id"));
  assert.ok(screen.includes("party.id === name || party.n === name"));
  assert.ok(screen.includes("const selectedParties = isBookingSystem"));
  assert.ok(screen.includes("const bookingInvoiceCustomer = snapshot.parties.find"));
  assert.ok(screen.includes("const persistedInvoiceCustomer = snapshot.parties.find((party) => party.id === partyId && party.c === 1 && !party.off)"));
  assert.ok(screen.includes("const partyId = bookingInvoiceCustomer?.id || await bookingParty"));
  assert.ok(screen.includes('field.key === "resource" ? <select value={form.resourcePartyId || ""}'));
  assert.ok(screen.includes("baseRecord.resourcePartyId = clinicDoctor.id"));
  assert.ok(screen.includes('party.id === String(form.resourcePartyId || "") || party.n === String(form.resource || "")'));
  assert.ok(screen.includes('label: `فتح سجل العملاء لإضافة ${bookingProfile.customerLabel}`'));
  assert.ok(screen.includes('label: `فتح سجل الموردين لإضافة ${bookingProfile.resourceLabel}`'));
});

test("booking invoice actions recover stale invoice links and support PDF, CSV, and printing", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes("const findBookingInvoice = (row: RecordRow)"));
  assert.ok(screen.includes("const directlyLinked = snapshot.docs.find"));
  assert.ok(screen.includes("doc.bookingId"));
  assert.ok(screen.includes("setBookingInvoicePreview({ row: linkedRow, invoice: saved.invoice })"));
  assert.ok(screen.includes("const downloadBookingInvoicePdf = async"));
  assert.ok(screen.includes("createInvoicePdf(element)"));
  assert.ok(screen.includes("const saveBookingInvoicePdf = async"));
  assert.ok(screen.includes("saveDocumentPdf({ purpose: \"a4\""));
  assert.ok(screen.includes("const exportBookingInvoiceCsv = ()"));
  assert.ok(screen.includes("const printBookingInvoice = async"));
  assert.ok(screen.includes("تصدير CSV"));
  assert.ok(screen.includes("تنزيل PDF"));
  assert.ok(screen.includes("حفظ PDF"));
  assert.ok(screen.includes("طباعة"));
  assert.ok(screen.includes("bookingInvoicePrice"));
  assert.ok(screen.includes("!relatedBookingInvoice"));
});

test("all booking domains share sales customers and can add a customer inline", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /const clinicPatientParties = isBookingSystem/);
  assert.match(screen, /const clinicPatientDirectoryRows: RecordRow\[\] = isBookingSystem/);
  assert.match(screen, /setBookingCustomerCreateOpen\(true\)/);
  assert.match(screen, /saveBookingNewCustomer/);
  assert.match(screen, /onCommit\("party\.save", \{ party:/);
  assert.match(screen, /حفظ العميل في قائمة العملاء المشتركة/);
  assert.match(screen, /isBookingSystem && \["module-06","module-08","module-09","module-11"\]/);
});

test("booking invoices persist a valid customer master record before issuing sales invoices", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /if \(existing\) \{\s*await onCommit\("party\.save", \{ party: \{ \.\.\.existing, c: 1 \} \}\);/);
  assert.match(screen, /const persistedInvoiceCustomer = snapshot\.parties\.find/);
  assert.match(screen, /if \(persistedInvoiceCustomer\) await onCommit\("party\.save"/);
  assert.match(screen, /await onCommit\("invoice\.create", \{ invoice, autoCode: true \}\)/);
});

test("package sales remain actionable for legacy available status values and select shared customers", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /isPackageManagementModule && <button[\s\S]*?onClick=\{\(\) => openBookingPackageSale\(row\)\}/);
  assert.match(screen, /disabled=\{busy \|\| !isPackageAvailable\(row\)\}/);
  assert.match(screen, /packageChooserOpen && <ErpModal title="اختيار باقة للبيع"/);
  assert.ok(screen.includes("+ إضافة خانة اختيار"));
  assert.match(screen, /bookingPackageCustomerParties = clinicPatientParties/);
  assert.equal(screen.includes('title="إضافة عميل جديد" onClick={() => { setBookingCustomerCreateTarget("subscription")'), false);
  assert.match(screen, /const branchId = selectedBookingBranchId \|\| String\(snapshot\.branches/);
});

test("booking and package invoices preserve discounts and add-on items as normal sales lines", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /const discount = Math\.max\(0, Number\(row\.discount \|\| 0\)\)/);
  assert.match(screen, /disc: discount, invoiceDiscountAmount: discount, total: invoiceTotal/);
  assert.match(screen, /createSubscriptionInvoice = async \(row: RecordRow, manageBusy = true, extraLines:/);
  assert.match(screen, /issueBookingInvoice\(row, true, extraLines\)/);
  assert.match(screen, /await createSubscriptionInvoice\(subscription, false, bookingExtraLines\)/);
  assert.match(screen, /إضافات على فاتورة الباقة/);
  assert.match(screen, /الإجمالي بعد الخصم والإضافات/);
});

test("booking providers and purchasing suppliers use the same supplier master", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(screen, /const clinicDoctorDirectoryRows: RecordRow\[\] = isBookingSystem/);
  assert.match(screen, /snapshot\.parties\.filter\(\(party\) => party\.c === 0/);
  assert.match(screen, /isBookingSystem && activeModuleDef\.key === "module-04"/);
  assert.match(screen, /baseRecord\.resourcePartyId = supplierId/);
  assert.match(screen, /party: \{[\s\S]*?c: 0,[\s\S]*?branchId/);
  assert.match(screen, /String\(item\.resourcePartyId \|\| item\.partyId \|\| ""\)/);
});



test("teacher students use one amount field for their editable current balance", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('const bookingCustomerDirectoryModule = isBookingSystem && activeModuleDef?.key === "module-03";'));
  assert.ok(screen.includes("const teacherStudentModule = bookingCustomerDirectoryModule && isTeacherBookingDomain;"));
  assert.ok(screen.includes('f("amount", "المبلغ", "number")'));
  assert.equal(screen.includes('f("balance", "الرصيد", "number")'), false);
  assert.ok(screen.includes('if (isBookingSystem && isTeacherBookingDomain && activeModuleDef?.key === "module-03") initial.amount = "0";'));
  assert.ok(screen.includes("if (isTeacherBookingDomain) {"));
  assert.ok(screen.includes('values.amount = String(studentParty?.bal || 0)'));
});

test("teacher package sale adds selectors for existing shared customer accounts", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes("const bookingPackageCustomerParties = clinicPatientParties;"));
  assert.ok(screen.includes("+ إضافة خانة اختيار"));
  assert.ok(screen.includes("bookingPackageCustomerParties.filter"));
  assert.ok(screen.includes("const selectedParties = isBookingSystem"));
  assert.ok(screen.includes("selectedCustomerIds.map((customerId) => bookingPackageCustomerParties.find"));
  assert.ok(screen.includes("customers.map((party) => ({ partyId: party.id, customer: party.n"));
});

test("teacher class actions open the service editor instead of a booking form", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('"المواد والحصص": "module-05"'));
  assert.equal(screen.includes('"إضافة حصة": "module-05"'), false);
  assert.equal(screen.includes('"إضافة حصص": "module-05"'), false);
  assert.equal(screen.includes('"جدول الحصص": "module-06"'), false);
  assert.equal(screen.includes('setActiveModule("module-05")'), false);
  assert.equal(screen.includes('}>إضافة حصة</button>'), false);
  assert.ok(screen.includes('isTeacherBookingDomain && activeModuleDef.key === "module-05" ? "إضافة مادة / حصة"'));
  assert.ok(screen.includes('isTeacherBookingDomain ? "إضافة حصة للطالب" : "إضافة حجز جديد"'));
  assert.ok(screen.includes('"إضافة مادة / حصة"'));
  assert.ok(screen.includes('"اسم المادة / الحصة"'));
  const workspace = read("../components/erp-workspace.tsx");
  assert.ok(workspace.includes('"المواد والحصص", "باقات الحجوزات"'));
  assert.equal(workspace.includes("جدول الحصص"), false);
  assert.equal(workspace.includes("إضافة حصص"), false);
});

test("teacher student page aliases open the student directory, not the booking dashboard", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('"حجوزات الطلاب": "module-03"'));
  assert.ok(screen.includes('"طلاب الحجوزات": "module-03"'));
  const workspace = read("../components/erp-workspace.tsx");
  assert.ok(workspace.includes('"حجوزات الطلاب", "طلاب الحجوزات"'));
});


test("teacher student form uses only the amount field for the current balance", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('f("amount", "المبلغ", "number")'));
  assert.ok(screen.includes('initial.amount = "0"'));
  assert.ok(screen.includes("bal: amount,"));
  assert.equal(screen.includes('f("balance", "الرصيد", "number")'), false);
});

test("teacher package subscriptions start on save without a selected date and show a subscriber register", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('if (!startDate) return "مسودة";'));
  assert.ok(screen.includes('if (expiryDate && expiryDate < today()) return "منتهي";'));
  assert.ok(screen.includes('if (startDate > today()) return "قائمة انتظار";'));
  assert.ok(screen.includes('status: getSubscriptionStatus(effectiveStartDate, endDate || "")'));
  assert.ok(screen.includes('<h3>سجل المشتركين</h3>'));
  assert.ok(screen.includes('{isPackageManagementModule && <section className="erp-panel">'));
  assert.equal(screen.includes('isPackageManagementModule && isTeacherBookingDomain && <section'), false);
  assert.equal(screen.includes('f("subscriptionId","اشتراك العميل")'), false);
});


test("subscription register is shared by all booking domains and uses generic customer labels", () => {
  const screen = read("../components/business-systems-screen.tsx");
  assert.ok(screen.includes('{isPackageManagementModule && <section className="erp-panel">'));
  assert.ok(screen.includes("<th>العميل</th><th>الباقة</th>"));
  assert.ok(screen.includes('status: getSubscriptionStatus(effectiveStartDate, endDate || "")'));
  assert.equal(screen.includes('f("subscriptionId","اشتراك العميل")'), false);
});


test("all booking domains use the teacher reference layout and hide duplicate booking pages", () => {
  const catalog = read("../lib/platform-catalog.ts");
  const app = read("../app/page.tsx");
  const screen = read("../components/business-systems-screen.tsx");
  assert.match(catalog, /if \(systemKey === "teachers"\) return \{ "page:الحجوزات": "حجوزات الحصص والطلاب" \}/);
  assert.match(app, /BOOKING_ENABLED_SYSTEM_KEYS\.some\(\(key\) => key === activeBusinessDomainKey\)/);
  assert.match(app, /hiddenDuplicateBookingPages = isBuiltInBookingDomain \? new Set\(\["مواعيد الحجوزات", "عملاء الحجوزات", "حجوزات الطلاب", "طلاب الحجوزات"\]\)/);
  assert.match(app, /isEmbeddedBookingPage = \(page: string\) => isBuiltInBookingDomain && \["اشتراكات الحجوزات", "مدفوعات الحجوزات"\]/);
  assert.match(screen, /isBookingSystem && page === "الحجوزات" \? "module-06"/);
  assert.match(screen, /isBookingSystem && page === "الحجوزات" && <section/);
  assert.match(screen, /\{bookingProfile\.title\} \(\{bookingRows\.length\}\)/);
  assert.match(screen, /\{bookingCustomerTabLabel\} \(\{clinicPatientDirectoryRows\.length\}\)/);
  assert.match(screen, /bookingCustomerDirectoryLabel: Record<string, string>/);
  assert.match(screen, /moduleFields\.playgrounds = moduleFields\["custom-bookings"\]\.map/);
  assert.match(screen, /"module-06": "حجوزات الحصص والطلاب"/);
  assert.match(screen, /"module-03": "الطلاب"/);
});
