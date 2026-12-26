import test from "node:test";
import assert from "node:assert/strict";
import { getSpecializedWorkflowActions } from "../lib/business-workflow-actions.ts";

const row = (values = {}) => ({ id: "record-1", ...values });
const patches = (actions) => actions.map((action) => action.patch);

test("specialized returns expose one-way accept and reject decisions only while pending", () => {
  for (const [system, module] of [
    ["pharmacy", "module-07"],
    ["computer-shop", "module-11"],
    ["spare-parts", "module-09"]
  ]) {
    const actions = getSpecializedWorkflowActions(system, module, row({ status: "قيد المراجعة" }));
    assert.deepEqual(patches(actions), [{ status: "مقبول" }, { status: "مرفوض" }]);
    assert.deepEqual(getSpecializedWorkflowActions(system, module, row({ status: "مقبول" })), []);
    assert.deepEqual(getSpecializedWorkflowActions(system, module, row({ status: "مرفوض" })), []);
  }
});

test("clinic appointments expose only valid next steps and stop at terminal states", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("clinic", "module-04", row({ status: "جديد" }))),
    [{ status: "مؤكد" }, { status: "ملغي" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("clinic", "module-04", row({ status: "مؤكد" }))),
    [{ status: "حضر" }, { status: "لم يحضر" }, { status: "ملغي" }]
  );
  assert.deepEqual(getSpecializedWorkflowActions("clinic", "module-04", row({ status: "حضر" })), []);
});

test("gym subscription reactivation is not offered after the subscription end date", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("gym", "module-04", row({ status: "مجمد", endDate: "2026-12-31" }), "2026-12-14")),
    [{ status: "نشط" }]
  );
  assert.deepEqual(
    getSpecializedWorkflowActions("gym", "module-04", row({ status: "مجمد", endDate: "2026-12-13" }), "2026-12-14"),
    []
  );
});

test("collection actions request only the remaining amount and reconcile invoice status", () => {
  const installment = getSpecializedWorkflowActions("real-estate", "module-05", row({ amount: 1000, paid: 350 }));
  assert.equal(installment.length, 1);
  assert.deepEqual(installment[0].patch, { paid: 1000 });
  assert.match(installment[0].label, /تحصيل المتبقي/);
  assert.equal(Number(installment[0].patch.paid) - 350, 650);
  const clinicInvoice = getSpecializedWorkflowActions("clinic", "module-08", row({ total: 500, paid: 200 }));
  assert.deepEqual(clinicInvoice[0].patch, { paid: 500, status: "مدفوعة" });
  assert.deepEqual(getSpecializedWorkflowActions("law-office", "module-09", row({ amount: 200, paid: 200 })), []);
});

test("restaurant orders follow preparation and delivery sequence without skipping steps", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("restaurant", "module-04", row({ status: "جديد" }))),
    [{ status: "قيد التجهيز" }, { status: "ملغي" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("restaurant", "module-05", row({ status: "قيد التجهيز" }))),
    [{ status: "خرج للتوصيل" }, { status: "ملغي" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("restaurant", "module-06", row({ status: "قيد التحضير" }))),
    [{ status: "جاهز" }]
  );
});

test("flight booking tickets can be cancelled through action, while paid ticket refund remains a separate financial step", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("flight-booking", "module-05", row({ status: "صادرة" }))),
    [{ status: "ملغاة" }]
  );
  assert.deepEqual(getSpecializedWorkflowActions("flight-booking", "module-05", row({ status: "ملغاة" })), []);
});
test("computer repair actions expose the sequential received, inspection, repair and handover states", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("computer-shop", "module-08", row({ status: "مستلم" }))),
    [{ status: "قيد الفحص" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("computer-shop", "module-08", row({ status: "قيد الفحص" }))),
    [{ status: "قيد الإصلاح" }, { status: "جاهز" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("computer-shop", "module-08", row({ status: "قيد الإصلاح" }))),
    [{ status: "جاهز" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("computer-shop", "module-08", row({ status: "جاهز" }))),
    [{ status: "تم التسليم" }]
  );
  assert.deepEqual(getSpecializedWorkflowActions("computer-shop", "module-08", row({ status: "تم التسليم" })), []);
});

import { getSpecializedWorkflowNextStep } from "../lib/business-workflow-actions.ts";

test("next-step actions prefill the next screen from the source business record", () => {
  const clinic = getSpecializedWorkflowNextStep("clinic", "module-04", row({
    patient: "محمود", doctor: "د. أحمد", date: "2026-12-16", branchId: "branch-main", status: "حضر"
  }));
  assert.deepEqual(clinic, {
    moduleKey: "module-05",
    label: "إنشاء سجل الكشف",
    values: { patient: "محمود", doctor: "د. أحمد", date: "2026-12-16", branchId: "branch-main" }
  });
  const flight = getSpecializedWorkflowNextStep("flight-booking", "module-04", row({ bookingNo: "BK-100", passenger: "محمد", status: "مؤكد" }));
  assert.deepEqual(flight.values, { bookingNo: "BK-100", passenger: "محمد" });
  assert.equal(getSpecializedWorkflowNextStep("unknown", "module-01", row()), null);
});

test("next-step actions also connect stock batches, returns and service workflows", () => {
  const pharmacyReturn = getSpecializedWorkflowNextStep("pharmacy", "module-03", row({ invoiceNo: "PH-20", itemCode: "MED-1" }));
  assert.deepEqual(pharmacyReturn.values, { originalInvoice: "PH-20", itemCode: "MED-1" });
  const service = getSpecializedWorkflowNextStep("computer-shop", "module-04", row({ serial: "SN-1", itemCode: "PC-1" }));
  assert.deepEqual(service.values, { serial: "SN-1", device: "PC-1" });
  const task = getSpecializedWorkflowNextStep("law-office", "module-05", row({ caseNo: "CASE-9" }));
  assert.deepEqual(task.values, { caseNo: "CASE-9" });
});

test("next-step actions are hidden until the source workflow reaches a valid state", () => {
  assert.equal(getSpecializedWorkflowNextStep("clinic", "module-04", row({ status: "ملغي" })), null);
  assert.equal(getSpecializedWorkflowNextStep("clinic", "module-04", row({ status: "حضر" })).moduleKey, "module-05");
  assert.equal(getSpecializedWorkflowNextStep("flight-booking", "module-04", row({ status: "طلب" })), null);
  assert.equal(getSpecializedWorkflowNextStep("flight-booking", "module-04", row({ status: "مؤكد" })).moduleKey, "module-05");
  assert.equal(getSpecializedWorkflowNextStep("driving-school", "module-07", row({ attendance: "غاب" })), null);
});


test("commerce delivery orders follow approval, preparation, review and delivery stages", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("commerce-operations", "module-05", row({ status: "جديد" }))),
    [{ status: "قيد التجهيز" }, { status: "ملغي" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("commerce-operations", "module-05", row({ status: "تم التحضير" }))),
    [{ status: "تمت المراجعة" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("commerce-operations", "module-05", row({ status: "خرج للتسليم" }))),
    [{ status: "تم التسليم" }, { status: "تعذر التسليم" }]
  );
});

test("courier and shipping settlements require review and approval before payment status", () => {
  for (const workflowModule of ["module-06", "module-07"]) {
    assert.deepEqual(
      patches(getSpecializedWorkflowActions("commerce-operations", workflowModule, row({ status: "مسودة" }))),
      [{ status: "مراجعة" }]
    );
    assert.deepEqual(
      patches(getSpecializedWorkflowActions("commerce-operations", workflowModule, row({ status: "مراجعة" }))),
      [{ status: "معتمدة" }]
    );
    assert.deepEqual(
      patches(getSpecializedWorkflowActions("commerce-operations", workflowModule, row({ status: "معتمدة" }))),
      [{ status: "مدفوعة" }]
    );
  }
});

test("affiliate commissions require approval before paid status", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("commerce-operations", "module-10", row({ status: "مستحقة" }))),
    [{ status: "معتمدة" }]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("commerce-operations", "module-10", row({ status: "معتمدة" }))),
    [{ status: "مدفوعة" }]
  );
});

test("shipping shipments follow warehouse, courier, delivery and return transitions", () => {
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"جديدة"}))),[{status:"في المخزن"},{status:"ملغاة"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"في المخزن"}))),[{status:"جاهزة للتوزيع"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"جاهزة للتوزيع"}))),[{status:"مع المندوب"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"مع المندوب"}))),[{status:"تم التسليم"},{status:"تسليم جزئي"},{status:"مؤجلة"},{status:"مرتجع"}]);
  assert.deepEqual(getSpecializedWorkflowActions("shipping","module-02",row({status:"تم التسليم"})),[]);
});

test("shipping courier and merchant settlements require approval before cash posting", () => {
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-05",row({kind:"تقفيل مندوب",status:"مسودة"}))),[{status:"بانتظار الاعتماد"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-05",row({kind:"تقفيل مندوب",status:"بانتظار الاعتماد"}))),[{status:"معتمدة"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-05",row({kind:"تقفيل مندوب",status:"معتمدة"}))),[{status:"تم التوريد"}]);
  assert.deepEqual(patches(getSpecializedWorkflowActions("shipping","module-05",row({kind:"تسوية تاجر",status:"معتمدة"}))),[{status:"تم الصرف"}]);
});
test("shipping retries and partial delivery expose only valid next actions", () => {
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"تسليم جزئي"}))),
    [{status:"تم التسليم"},{status:"مؤجلة"},{status:"مرتجع"}]
  );
  assert.deepEqual(
    patches(getSpecializedWorkflowActions("shipping","module-02",row({status:"مؤجلة",attempts:2}))),
    [{status:"مع المندوب"},{status:"مرتجع"}]
  );
  assert.deepEqual(getSpecializedWorkflowActions("shipping","module-02",row({status:"مرتجع"})),[]);
});
