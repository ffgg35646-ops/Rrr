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
  if (systemKey === "restaurant" && moduleKey === "module-06") {
    if (status === "انتظار") addStatus(["بدء التحضير", "قيد التحضير"]);
    else if (status === "قيد التحضير") addStatus(["الطلب جاهز", "جاهز"]);
    else if (status === "جاهز") addStatus(["تم التسليم", "تم التسليم"]);
  }
  return actions;
}
