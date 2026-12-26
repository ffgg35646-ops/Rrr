export type WorkflowAction = { label: string; patch: Record<string, unknown>; success: string };
export function getSpecializedWorkflowActions(
  systemKey: string,
  moduleKey: string,
  row: Record<string, unknown>,
  todayDate = new Date().toLocaleDateString("en-CA")
): WorkflowAction[] {
  const status = String(row.status || "");
  const transition = (label: string, next: string, success: string): WorkflowAction => ({
    label, patch: { status: next }, success
  });
  const actions: WorkflowAction[] = [];
  const addStatus = (...values: Array<[string, string]>) => {
    values.forEach(([label, next]) => actions.push(transition(label, next, "تم تحديث الحالة إلى: " + next)));
  };

  if (["pharmacy:module-07", "computer-shop:module-11", "spare-parts:module-09"].includes(systemKey + ":" + moduleKey) && status === "قيد المراجعة") {
    addStatus(["قبول المرتجع", "مقبول"], ["رفض المرتجع", "مرفوض"]);
  }
  if (systemKey === "clinic" && moduleKey === "module-04") {
    if (status === "جديد") addStatus(["تأكيد الموعد", "مؤكد"], ["إلغاء الموعد", "ملغي"]);
    else if (status === "مؤكد") addStatus(["تسجيل حضور المريض", "حضر"], ["تسجيل عدم الحضور", "لم يحضر"], ["إلغاء الموعد", "ملغي"]);
  }
  if (systemKey === "clinic" && moduleKey === "module-07") {
    if (status === "مطلوب") addStatus(["بدء التحليل", "قيد التنفيذ"]);
    else if (status === "قيد التنفيذ") addStatus(["النتيجة جاهزة", "جاهز"]);
    else if (status === "جاهز") addStatus(["تسليم النتيجة", "تم التسليم"]);
  }
  if (systemKey === "gym" && moduleKey === "module-04") {
    if (status === "نشط") addStatus(["تجميد الاشتراك", "مجمد"], ["إنهاء الاشتراك", "منتهي"]);
    else if (status === "مجمد" && String(row.endDate || "") >= todayDate) addStatus(["إعادة تنشيط الاشتراك", "نشط"]);
  }
  if (systemKey === "real-estate" && moduleKey === "module-05") {
    const amount = Number(row.amount || 0), paid = Number(row.paid || 0);
    if (amount > paid && amount > 0) actions.push({
      label: "تحصيل المتبقي (" + (amount - paid).toLocaleString("ar-EG") + " ج.م)",
      patch: { paid: amount },
      success: "تم تحصيل كامل المتبقي من القسط."
    });
  }
  if (systemKey === "real-estate" && moduleKey === "module-06" && status === "مستحقة") {
    addStatus(["تسجيل دفع العمولة", "مدفوعة"]);
  }
  if (systemKey === "real-estate" && moduleKey === "module-07") {
    if (status === "جديد") addStatus(["بدء الصيانة", "قيد التنفيذ"]);
    else if (status === "قيد التنفيذ") addStatus(["إنهاء الصيانة", "مكتمل"]);
  }
  if (systemKey === "law-office" && moduleKey === "module-09") {
    const amount = Number(row.amount || 0), paid = Number(row.paid || 0);
    if (amount > paid && amount > 0) actions.push({
      label: "تحصيل المتبقي (" + (amount - paid).toLocaleString("ar-EG") + " ج.م)",
      patch: { paid: amount },
      success: "تم تحصيل كامل المتبقي من أتعاب القضية."
    });
  }
  if (systemKey === "clinic" && moduleKey === "module-08") {
    const total = Number(row.total || 0), paid = Number(row.paid || 0);
    if (total > paid && total > 0) actions.push({
      label: "تحصيل المتبقي (" + (total - paid).toLocaleString("ar-EG") + " ج.م)",
      patch: { paid: total, status: "مدفوعة" },
      success: "تم تحصيل باقي فاتورة العيادة."
    });
  }
  if (systemKey === "driving-school" && moduleKey === "module-09") {
    const amount = Number(row.amount || 0), paid = Number(row.paid || 0);
    if (amount > paid && amount > 0) actions.push({
      label: "تحصيل المتبقي (" + (amount - paid).toLocaleString("ar-EG") + " ج.م)",
      patch: { paid: amount },
      success: "تم تحصيل باقي رسوم التدريب."
    });
  }
  if (systemKey === "salon" && moduleKey === "module-03") {
    if (status === "محجوز") addStatus(["تأكيد الحجز", "مؤكد"], ["إلغاء الحجز", "ملغي"]);
    else if (status === "مؤكد") addStatus(["تأكيد إتمام الخدمة", "تم"], ["تسجيل عدم الحضور", "لم يحضر"], ["إلغاء الحجز", "ملغي"]);
  }
  if (systemKey === "salon" && moduleKey === "module-06") {
    if (status === "منتظر") addStatus(["بدء خدمة العميل", "جاري"], ["إلغاء الدور", "ملغي"]);
    else if (status === "جاري") addStatus(["إنهاء الدور", "انتهى"]);
  }
  if (systemKey === "flight-booking" && moduleKey === "module-03") {
    if (status === "طلب جديد") addStatus(["إرسال عرض سعر", "عرض سعر"], ["رفض الطلب", "مرفوض"]);
    else if (status === "عرض سعر") addStatus(["تأكيد طلب السفر", "مؤكد"], ["رفض الطلب", "مرفوض"]);
  }
  if (systemKey === "flight-booking" && moduleKey === "module-04" && status === "طلب") {
    addStatus(["تأكيد الحجز", "مؤكد"], ["إلغاء الحجز", "ملغي"]);
  }
  if (systemKey === "flight-booking" && moduleKey === "module-05" && status === "صادرة") {
    addStatus(["إلغاء التذكرة", "ملغاة"]);
  }
  if (systemKey === "computer-shop" && moduleKey === "module-08") {
    if (status === "مستلم") addStatus(["بدء الفحص", "قيد الفحص"]);
    else if (status === "قيد الفحص") addStatus(["بدء الإصلاح", "قيد الإصلاح"], ["تجهيز الجهاز", "جاهز"]);
    else if (status === "قيد الإصلاح") addStatus(["الجهاز جاهز", "جاهز"]);
    else if (status === "جاهز") addStatus(["تسليم الجهاز", "تم التسليم"]);
  }
  if (systemKey === "restaurant" && moduleKey === "module-04") {
    if (status === "جديد") addStatus(["إرسال للمطبخ", "قيد التجهيز"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "قيد التجهيز") addStatus(["الطلب جاهز", "جاهز"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "جاهز") addStatus(["تسليم الطلب", "تم التسليم"]);
  }
  if (systemKey === "restaurant" && moduleKey === "module-05") {
    if (status === "جديد") addStatus(["تأكيد طلب التوصيل", "تم التأكيد"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "تم التأكيد") addStatus(["بدء التجهيز", "قيد التجهيز"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "قيد التجهيز") addStatus(["خروج للتوصيل", "خرج للتوصيل"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "خرج للتوصيل") addStatus(["تأكيد التسليم", "تم التسليم"]);
  }
  if (systemKey === "shipping" && moduleKey === "module-11") {
    const status = String(row.status || "جديدة");
    if (status === "جديدة") addStatus(["بدء متابعة الشكوى", "قيد المتابعة"]);
    else if (status === "قيد المتابعة") addStatus(["تسجيل الحل", "تم الحل"]);
    else if (status === "تم الحل") addStatus(["إغلاق الشكوى", "مغلقة"]);
    return actions;
  }
  if (systemKey === "shipping" && moduleKey === "module-02") {
    if (status === "جديدة") addStatus(["استلام الشحنة بالمخزن", "في المخزن"], ["إلغاء الشحنة", "ملغاة"]);
    else if (status === "في المخزن") addStatus(["إدراج الشحنة للتوزيع", "جاهزة للتوزيع"]);
    else if (status === "جاهزة للتوزيع") addStatus(["تسليم للمندوب", "مع المندوب"]);
    else if (status === "مع المندوب") addStatus(["تأكيد التسليم", "تم التسليم"], ["تسجيل تسليم جزئي", "تسليم جزئي"], ["تأجيل التسليم", "مؤجلة"], ["تسجيل المرتجع", "مرتجع"]);
    else if (status === "مؤجلة") addStatus(["إعادة استلام الشحنة بالمخزن", "في المخزن"], ["تسجيل المرتجع", "مرتجع"]);
  }
  if (systemKey === "shipping" && moduleKey === "module-04") {
    if (status === "مرتجع قيد الفحص") addStatus(["اعتماد إعادة الشحنة للتاجر", "مرتجع للتاجر"], ["إعادة الشحنة للمخزن", "مستلمة بالمخزن"]);
    else if (status === "مرتجع للتاجر") addStatus(["تأكيد إعادة الشحنة", "تمت الإعادة"]);
  }
  if (systemKey === "shipping" && moduleKey === "module-05") {
    if (status === "مسودة") addStatus(["إرسال التسوية للمراجعة", "بانتظار الاعتماد"]);
    else if (status === "بانتظار الاعتماد") addStatus(["اعتماد التسوية", "معتمدة"]);
    else if (status === "معتمدة" && String(row.kind || "") === "تقفيل مندوب") addStatus(["تأكيد توريد المندوب", "تم التوريد"]);
    else if (status === "معتمدة" && String(row.kind || "") === "تسوية تاجر") addStatus(["تأكيد صرف مستحق التاجر", "تم الصرف"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-05") {
    if (status === "جديد") addStatus(["اعتماد الطلب وبدء التجهيز", "قيد التجهيز"], ["إلغاء الطلب", "ملغي"]);
    else if (status === "قيد التجهيز") addStatus(["تأكيد اكتمال التحضير", "تم التحضير"]);
    else if (status === "تم التحضير") addStatus(["اعتماد المراجعة", "تمت المراجعة"]);
    else if (status === "تمت المراجعة") addStatus(["تسليم للمندوب/شركة الشحن", "خرج للتسليم"]);
    else if (status === "خرج للتسليم") addStatus(["تأكيد التسليم", "تم التسليم"], ["تسجيل تعذر التسليم", "تعذر التسليم"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-06" && status === "مسودة") {
    addStatus(["إرسال للمراجعة", "مراجعة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-06" && status === "مراجعة") {
    addStatus(["اعتماد التسوية", "معتمدة"]);
  } else if (systemKey === "commerce-operations" && moduleKey === "module-06" && status === "معتمدة") {
    addStatus(["تأكيد صرف مستحق المندوب", "مدفوعة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-07" && status === "مسودة") {
    addStatus(["إرسال للمراجعة", "مراجعة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-07" && status === "مراجعة") {
    addStatus(["اعتماد التسوية", "معتمدة"]);
  } else if (systemKey === "commerce-operations" && moduleKey === "module-07" && status === "معتمدة") {
    addStatus(["تأكيد سداد شركة الشحن", "مدفوعة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-10" && status === "مستحقة") {
    addStatus(["اعتماد العمولة", "معتمدة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-10" && status === "معتمدة") {
    addStatus(["تسجيل صرف العمولة", "مدفوعة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-16") {
    if (status === "جديدة") addStatus(["بدء متابعة الشكوى", "قيد المتابعة"]);
    else if (status === "قيد المتابعة") addStatus(["انتظار رد العميل", "بانتظار العميل"], ["تأكيد حل الشكوى", "تم الحل"]);
    else if (status === "بانتظار العميل") addStatus(["تأكيد إغلاق الشكوى", "مغلقة"]);
  }
  if (systemKey === "commerce-operations" && moduleKey === "module-17" && status === "مطلوبة") {
    addStatus(["تسجيل إتمام المتابعة", "تمت"], ["تعذر الوصول للعميل", "لم يتم الرد"]);
  }
  if (systemKey === "restaurant" && moduleKey === "module-06") {
    if (status === "انتظار") addStatus(["بدء التحضير", "قيد التحضير"]);
    else if (status === "قيد التحضير") addStatus(["الطلب جاهز", "جاهز"]);
    else if (status === "جاهز") addStatus(["تم التسليم", "تم التسليم"]);
  }
  return actions;
}

export type WorkflowNextStep = { moduleKey: string; label: string; values: Record<string, string> };

/** Prepare the next screen from the selected source record; the user reviews and saves it. */
export function getSpecializedWorkflowNextStep(systemKey: string, moduleKey: string, row: Record<string, unknown>): WorkflowNextStep | null {
  const steps: Record<string, { moduleKey: string; label: string; fields: Array<[string, string]> }> = {
    "clinic:module-04": { moduleKey: "module-05", label: "إنشاء سجل الكشف", fields: [["patient","patient"],["doctor","doctor"],["date","date"]] },
    "clinic:module-05": { moduleKey: "module-06", label: "إنشاء الروشتة الطبية", fields: [["patient","patient"],["doctor","doctor"]] },
    "clinic:module-06": { moduleKey: "module-07", label: "طلب تحليل أو أشعة", fields: [["patient","patient"]] },
    "pharmacy:module-02": { moduleKey: "module-04", label: "تسجيل تشغيلة ومخزون", fields: [["code","code"],["name","name"]] },
    "pharmacy:module-03": { moduleKey: "module-07", label: "إنشاء مرتجع مرتبط بفاتورة البيع", fields: [["invoiceNo","originalInvoice"],["itemCode","itemCode"]] },
    "pharmacy:module-06": { moduleKey: "module-04", label: "تحديث التشغيلة بعد الشراء", fields: [["itemCode","code"],["batchNo","batchNo"],["quantity","quantity"],["expiry","expiry"]] },
    "pharmacy:module-04": { moduleKey: "module-03", label: "إنشاء فاتورة بيع", fields: [["code","itemCode"],["batchNo","batchNo"],["name","itemName"]] },
    "gym:module-02": { moduleKey: "module-04", label: "إنشاء اشتراك للعضو", fields: [["memberNo","memberNo"]] },
    "gym:module-04": { moduleKey: "module-05", label: "تسجيل حضور العضو", fields: [["memberNo","memberNo"]] },
    "gym:module-05": { moduleKey: "module-08", label: "تسجيل قياسات العضو", fields: [["memberNo","memberNo"]] },
    "real-estate:module-02": { moduleKey: "module-04", label: "إنشاء عقد للعقار", fields: [["name","property"],["owner","customer"]] },
    "real-estate:module-04": { moduleKey: "module-05", label: "إنشاء قسط للعقد", fields: [["contractNo","contractNo"],["customer","customer"]] },
    "law-office:module-02": { moduleKey: "module-03", label: "فتح قضية للموكل", fields: [["name","client"]] },
    "law-office:module-03": { moduleKey: "module-05", label: "تحديد جلسة للقضية", fields: [["caseNo","caseNo"],["court","court"]] },
    "law-office:module-05": { moduleKey: "module-06", label: "إنشاء مهمة متابعة للقضية", fields: [["caseNo","caseNo"]] },
    "salon:module-03": { moduleKey: "module-06", label: "إضافة العميل إلى الطابور", fields: [["bookingNo","bookingNo"],["client","client"],["service","service"]] },
    "flight-booking:module-03": { moduleKey: "module-04", label: "إنشاء حجز من طلب السفر", fields: [["requestNo","requestNo"],["passenger","passenger"]] },
    "flight-booking:module-04": { moduleKey: "module-05", label: "إصدار تذكرة للحجز", fields: [["bookingNo","bookingNo"],["passenger","passenger"]] },
    "flight-booking:module-05": { moduleKey: "module-07", label: "تسجيل تحصيل أو استرداد", fields: [["bookingNo","bookingNo"]] },
    "driving-school:module-02": { moduleKey: "module-05", label: "جدولة درس للمتدرب", fields: [["name","trainee"]] },
    "driving-school:module-05": { moduleKey: "module-07", label: "تسجيل حضور الدرس", fields: [["trainee","trainee"],["lessonNo","lessonNo"],["lessonDate","lessonDate"],["instructor","instructor"]] },
    "driving-school:module-07": { moduleKey: "module-08", label: "تسجيل اختبار للمتدرب", fields: [["trainee","trainee"]] },
    "computer-shop:module-04": { moduleKey: "module-08", label: "فتح طلب صيانة للجهاز", fields: [["serial","serial"],["itemCode","device"]] },
    "computer-shop:module-05": { moduleKey: "module-06", label: "إنشاء حركة بيع أو شراء", fields: [["itemCode","itemCode"],["itemName","itemName"]] },
    "computer-shop:module-06": { moduleKey: "module-11", label: "إنشاء مرتجع مرتبط بالفاتورة", fields: [["invoiceNo","originalInvoice"],["itemCode","itemCode"],["unitPrice","unitPrice"]] },
    "computer-shop:module-08": { moduleKey: "module-07", label: "فتح سجل الضمان للجهاز", fields: [["serial","serial"],["customer","customer"]] },
    "spare-parts:module-02": { moduleKey: "module-07", label: "إنشاء حركة بيع أو شراء", fields: [["code","itemCode"]] },
    "spare-parts:module-07": { moduleKey: "module-09", label: "إنشاء مرتجع مرتبط بالفاتورة", fields: [["invoiceNo","originalInvoice"],["itemCode","itemCode"]] },
    "restaurant:module-03": { moduleKey: "module-04", label: "إنشاء طلب من قائمة الطعام", fields: [["itemCode","itemCode"],["name","itemName"],["unitPrice","unitPrice"]] }
  };
  const sourceStatus = String(row.status || "");
  if (systemKey === "clinic" && moduleKey === "module-04" && sourceStatus !== "حضر") return null;
  if (systemKey === "gym" && moduleKey === "module-04" && sourceStatus !== "نشط") return null;
  if (systemKey === "salon" && moduleKey === "module-03" && ["ملغي","لم يحضر","تم"].includes(sourceStatus)) return null;
  if (systemKey === "flight-booking" && moduleKey === "module-04" && sourceStatus !== "مؤكد") return null;
  if (systemKey === "driving-school" && moduleKey === "module-07" && String(row.attendance || "") !== "حضر") return null;
  if (systemKey === "computer-shop" && moduleKey === "module-06" && String(row.transactionType || "") !== "بيع") return null;
  if (systemKey === "spare-parts" && moduleKey === "module-07" && String(row.transactionType || "") !== "بيع") return null;
  if (systemKey === "restaurant" && moduleKey === "module-03" && String(row.available || "نعم") === "لا") return null;
  const step = steps[systemKey + ':' + moduleKey];
  if (!step) return null;
  const values: Record<string, string> = {};
  for (const [source, target] of step.fields) {
    const value = row[source];
    if (value !== undefined && value !== null && String(value).trim()) values[target] = String(value);
  }
  if (row.branchId) values.branchId = String(row.branchId);
  if (systemKey === "computer-shop" && moduleKey === "module-05") values.transactionType = "بيع";
  if (systemKey === "spare-parts" && moduleKey === "module-02") values.transactionType = "بيع";
  return { moduleKey: step.moduleKey, label: step.label, values };
}
