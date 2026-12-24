export type BookingScheduleRecord = {
  id?: string;
  date?: string;
  time?: string;
  duration?: number | string;
  resource?: string;
  status?: string;
};
export type BookingScheduleDefinition = {
  id?: string;
  name?: string;
  status?: string;
  capacity?: number | string;
  workingDays?: string;
  workStart?: string;
  workEnd?: string;
  breaks?: string;
};
export type BookingScheduleSettings = {
  workStart?: string;
  workEnd?: string;
  holidays?: string;
  workingDays?: string;
  slotBuffer?: number | string;
};
export type BookingSlotInput = {
  date: string;
  time: string;
  duration: number;
  resource: BookingScheduleDefinition;
  service: BookingScheduleDefinition;
  settings?: BookingScheduleSettings;
  bookings?: BookingScheduleRecord[];
  ignoreBookingId?: string;
};
const dayNames = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
function minutes(value: string): number | null {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
}
function settingsWorkStart(settings?: BookingScheduleSettings): string { return String(settings?.workStart || "00:00"); }
function settingsWorkEnd(settings?: BookingScheduleSettings): string { return String(settings?.workEnd || "23:59"); }
function list(value: unknown): string[] {
  return String(value || "").split(/[،,\s\n]+/).map((part) => part.trim()).filter(Boolean);
}
export function findBookingSlotIssue(input: BookingSlotInput): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(new Date(input.date + "T12:00:00").getTime())) return "تاريخ الحجز غير صحيح.";
  const start = minutes(input.time);
  if (start === null) return "أدخل وقتًا صحيحًا للحجز.";
  if (!Number.isFinite(input.duration) || input.duration <= 0) return "مدة الحجز يجب أن تكون أكبر من صفر.";
  if (String(input.resource.status || "نشط") !== "نشط") return "المورد/مقدم الخدمة موقوف.";
  if (String(input.service.status || "متاحة") !== "متاحة") return "الخدمة موقوفة.";
  const end = start + input.duration;
  const businessStart = minutes(String(settingsWorkStart(input.settings) || "00:00"));
  const businessEnd = minutes(String(settingsWorkEnd(input.settings) || "23:59"));
  if (businessStart === null || businessEnd === null || start < businessStart || end > businessEnd) return "الموعد خارج ساعات عمل النشاط المحددة في الإعدادات.";
  if (input.service.resourceKind && input.resource.kind && String(input.service.resourceKind) !== String(input.resource.kind)) return "نوع المورد المحدد لا يناسب الخدمة المختارة.";
  const resourceStart = minutes(String(input.resource.workStart || "00:00"));
  const resourceEnd = minutes(String(input.resource.workEnd || "23:59"));
  if (resourceStart === null || resourceEnd === null || start < resourceStart || end > resourceEnd) return "الموعد خارج ساعات عمل المورد/مقدم الخدمة.";
  const settings = input.settings || {};
  if (list(settings.holidays).includes(input.date)) return "هذا التاريخ محدد كإجازة أو يوم مغلق في إعدادات الحجز.";
  const weekday = dayNames[new Date(input.date + "T12:00:00").getDay()];
  const configuredDays = list(input.resource.workingDays || settings.workingDays);
  if (configuredDays.length && !configuredDays.includes(weekday) && !configuredDays.includes(String(new Date(input.date + "T12:00:00").getDay()))) return "المورد/مقدم الخدمة لا يعمل في هذا اليوم.";
  const breaks = String(input.resource.breaks || "").split(/[،,\n]+/).map((part) => part.trim()).filter(Boolean);
  if (breaks.some((period) => {
    const [from, to] = period.split("-").map((part) => minutes(part.trim()));
    return from !== undefined && to !== undefined && from !== null && to !== null && start < to && end > from;
  })) return "الموعد يتعارض مع فترة راحة المورد/مقدم الخدمة.";
  const buffer = Math.max(0, Number(settings.slotBuffer || 0));
  const overlaps = (input.bookings || []).filter((booking) => {
    if (booking.id === input.ignoreBookingId || booking.date !== input.date || booking.resource !== input.resource.name ||
      ["ملغي","لم يحضر","مرفوض"].includes(String(booking.status || ""))) return false;
    const otherStart = minutes(String(booking.time || ""));
    if (otherStart === null) return false;
    const otherEnd = otherStart + Math.max(1, Number(booking.duration || 30)) + buffer;
    return start < otherEnd && otherStart < end + buffer;
  });
  const resourceCapacity = Math.max(1, Number(input.resource.capacity || 1));
  const serviceCapacity = Math.max(1, Number(input.service.capacity || resourceCapacity));
  if (overlaps.length >= Math.min(resourceCapacity, serviceCapacity)) return "السعة المتاحة لهذا المورد ممتلئة في الفترة المحددة.";
  return null;
}
function formatDate(date: Date): string {
  return String(date.getFullYear()).padStart(4,"0") + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
}
export function buildRecurringBookingDates(dateValue: string, pattern: string, countValue: number): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || Number.isNaN(new Date(dateValue + "T12:00:00").getTime())) throw new Error("تاريخ بداية التكرار غير صحيح.");
  const count = Math.max(1, Math.min(52, Math.trunc(Number(countValue) || 1)));
  const occurrences = pattern === "مرة واحدة" ? 1 : count;
  return Array.from({length:occurrences}, (_,index) => {
    const date = new Date(dateValue + "T12:00:00");
    if (pattern === "أسبوعي") date.setDate(date.getDate() + index * 7);
    else if (pattern === "شهري") {
      const day = date.getDate();
      date.setDate(1);
      date.setMonth(date.getMonth() + index);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
    }
    return formatDate(date);
  });
}
export function buildBookingCalendarWeek(dateValue: string): string[] {
  const date = new Date(dateValue + "T12:00:00");
  if (Number.isNaN(date.getTime())) return [];
  date.setDate(date.getDate() - date.getDay());
  return Array.from({length:7},(_,index) => {
    const day = new Date(date);
    day.setDate(date.getDate()+index);
    return formatDate(day);
  });
}
