export type BookingScheduleRecord = {
  id?: string;
  date?: string;
  time?: string;
  duration?: number | string;
  resource?: string;
  resourcePartyId?: string;
  service?: string;
  status?: string;
};
export type BookingScheduleDefinition = {
  id?: string;
  name?: string;
  kind?: string;
  resourceKind?: string;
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
  resource?: BookingScheduleDefinition;
  service: BookingScheduleDefinition;
  settings?: BookingScheduleSettings;
  bookings?: BookingScheduleRecord[];
  ignoreBookingId?: string;
};
export function normalizeBookingServiceName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
export function mergeBookingRecords<T extends { id?: unknown; bookingNo?: unknown }>(current: readonly T[], legacy: readonly T[]): T[] {
  const ids = new Set(current.map((row) => String(row.id || "")).filter(Boolean));
  const bookingNumbers = new Set(current.map((row) => String(row.bookingNo || "").trim()).filter(Boolean));
  return [
    ...current,
    ...legacy.filter((row) => {
      const id = String(row.id || "");
      const bookingNo = String(row.bookingNo || "").trim();
      if ((id && ids.has(id)) || (bookingNo && bookingNumbers.has(bookingNo))) return false;
      if (id) ids.add(id);
      if (bookingNo) bookingNumbers.add(bookingNo);
      return true;
    })
  ];
}
export function findBookingServiceByName<T extends { name?: unknown; status?: unknown }>(rows: readonly T[], name: unknown): T | undefined {
  const key = normalizeBookingServiceName(name);
  if (!key) return undefined;
  const matches = rows.filter((row) => normalizeBookingServiceName(row.name) === key);
  return matches.find((row) => isBookingServiceAvailable(row.status)) || matches[0];
}
export function isBookingServiceAvailable(status: unknown): boolean {
  const value = normalizeBookingServiceName(status || "متاحة");
  return !["موقوف", "موقوفة", "غير متاح", "غير متاحة", "غير نشط", "غير نشطة", "ملغي", "ملغى", "معطل", "معطلة"].includes(value);
}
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
  const raw = String(value || "").trim();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((part) => String(part).trim()).filter(Boolean);
  } catch {}
  return raw.split(/[،,\s\n]+/).map((part) => part.trim()).filter(Boolean);
}
export function findBookingSlotIssue(input: BookingSlotInput): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(new Date(input.date + "T12:00:00").getTime()) || formatDate(new Date(input.date + "T12:00:00")) !== input.date) return "تاريخ الحجز غير صحيح.";
  const start = minutes(input.time);
  if (start === null) return "أدخل وقتًا صحيحًا للحجز.";
  if (!Number.isFinite(input.duration) || input.duration <= 0) return "مدة الحجز يجب أن تكون أكبر من صفر.";
  if (input.resource && String(input.resource.status || "نشط") !== "نشط") return "مقدم الخدمة المحدد موقوف.";
  if (!isBookingServiceAvailable(input.service.status)) return "الخدمة موقوفة.";
  const end = start + input.duration;
  const businessStart = minutes(String(settingsWorkStart(input.settings) || "00:00"));
  const businessEnd = minutes(String(settingsWorkEnd(input.settings) || "23:59"));
  if (businessStart === null || businessEnd === null || start < businessStart || end > businessEnd) return "الموعد خارج ساعات عمل النشاط المحددة في الإعدادات.";
  if (input.resource && input.service.resourceKind && input.resource.kind && !["أي","أي مورد","الكل","عام"].includes(String(input.service.resourceKind)) && String(input.service.resourceKind) !== String(input.resource.kind)) return "نوع مقدم الخدمة المحدد لا يناسب الخدمة المختارة.";
  const resourceStart = input.resource ? minutes(String(input.resource.workStart || "00:00")) : businessStart;
  const resourceEnd = input.resource ? minutes(String(input.resource.workEnd || "23:59")) : businessEnd;
  if (resourceStart === null || resourceEnd === null || start < resourceStart || end > resourceEnd) return "الموعد خارج ساعات عمل مقدم الخدمة المحدد.";
  const settings = input.settings || {};
  if (list(settings.holidays).includes(input.date)) return "هذا التاريخ محدد كإجازة أو يوم مغلق في إعدادات الحجز.";
  const weekday = dayNames[new Date(input.date + "T12:00:00").getDay()];
  const configuredDays = list(input.resource?.workingDays || settings.workingDays);
  if (configuredDays.length && !configuredDays.includes(weekday) && !configuredDays.includes(String(new Date(input.date + "T12:00:00").getDay()))) return "مقدم الخدمة المحدد لا يعمل في هذا اليوم.";
  const breaks = String(input.resource?.breaks || "").split(/[،,\n]+/).map((part) => part.trim()).filter(Boolean);
  if (breaks.some((period) => {
    const [from, to] = period.split("-").map((part) => minutes(part.trim()));
    return from !== undefined && to !== undefined && from !== null && to !== null && start < to && end > from;
  })) return "الموعد يتعارض مع فترة راحة مقدم الخدمة المحدد.";
  const buffer = Math.max(0, Number(settings.slotBuffer || 0));
  const overlaps = (input.bookings || []).filter((booking) => {
    const sameTarget = input.resource
      ? booking.resourcePartyId
        ? booking.resourcePartyId === String(input.resource.id || "")
        : booking.resource === input.resource.name
      : booking.service === input.service.name;
    if (booking.id === input.ignoreBookingId || booking.date !== input.date || !sameTarget ||
      ["ملغي","لم يحضر","مرفوض"].includes(String(booking.status || ""))) return false;
    const otherStart = minutes(String(booking.time || ""));
    if (otherStart === null) return false;
    const otherEnd = otherStart + Math.max(1, Number(booking.duration || 30)) + buffer;
    return start < otherEnd && otherStart < end + buffer;
  });
  const serviceCapacity = Math.max(1, Number(input.service.capacity || 1));
  const resourceCapacity = input.resource ? Math.max(1, Number(input.resource.capacity || 1)) : serviceCapacity;
  if (overlaps.length >= Math.min(resourceCapacity, serviceCapacity)) return input.resource ? "السعة المتاحة لمقدم الخدمة ممتلئة في الفترة المحددة." : "السعة المتاحة للخدمة ممتلئة في الفترة المحددة.";
  return null;
}
function formatDate(date: Date): string {
  return String(date.getFullYear()).padStart(4,"0") + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
}
export function buildRecurringBookingDates(dateValue: string, pattern: string, countValue: number): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || Number.isNaN(new Date(dateValue + "T12:00:00").getTime()) || formatDate(new Date(dateValue + "T12:00:00")) !== dateValue) throw new Error("تاريخ بداية التكرار غير صحيح.");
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

export type BookingOccupancyResource = {
  name?: string;
  capacity?: number | string;
  workingDays?: string;
  workStart?: string;
  workEnd?: string;
  breaks?: string;
};
export type BookingOccupancyInput = {
  resources: BookingOccupancyResource[];
  bookings: BookingScheduleRecord[];
  settings?: BookingScheduleSettings;
  fromDate: string;
  toDate: string;
};
export type BookingOccupancyResult = {
  resourceName: string;
  bookingCount: number;
  bookedMinutes: number;
  availableMinutes: number;
  occupancyPercent: number;
};
export function calculateBookingOccupancy(input: BookingOccupancyInput): BookingOccupancyResult[] {
  const from = new Date(input.fromDate + "T12:00:00");
  const to = new Date(input.toDate + "T12:00:00");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || formatDate(from) !== input.fromDate || formatDate(to) !== input.toDate || from > to) return [];
  const dayNames = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  const holidays = list(input.settings?.holidays);
  return input.resources.map((resource) => {
    const start = minutes(String(resource.workStart || input.settings?.workStart || "00:00"));
    const end = minutes(String(resource.workEnd || input.settings?.workEnd || "23:59"));
    const breaks = String(resource.breaks || "").split(/[،,\n]+/).map((part) => part.trim()).filter(Boolean);
    const breakMinutes = breaks.reduce((sum, period) => {
      const [fromBreak, toBreak] = period.split("-").map((part) => minutes(part.trim()));
      return fromBreak !== undefined && toBreak !== undefined && fromBreak !== null && toBreak !== null
        ? sum + Math.max(0, Math.min(end ?? 0, toBreak) - Math.max(start ?? 0, fromBreak)) : sum;
    }, 0);
    const configuredDays = list(resource.workingDays || input.settings?.workingDays);
    let workingDays = 0;
    const cursor = new Date(from);
    let guard = 0;
    while (cursor <= to && guard < 3661) {
      const key = formatDate(cursor);
      if (!holidays.includes(key) && (!configuredDays.length || configuredDays.includes(dayNames[cursor.getDay()]) || configuredDays.includes(String(cursor.getDay())))) workingDays++;
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }
    const capacity = Math.max(1, Number(resource.capacity || 1));
    const availableMinutes = start !== null && end !== null && end > start
      ? Math.max(0, end - start - breakMinutes) * workingDays * capacity : 0;
    const matched = input.bookings.filter((booking) => {
      const bookingDate = String(booking.date || "");
      if (booking.resource !== resource.name || bookingDate < input.fromDate || bookingDate > input.toDate ||
          holidays.includes(bookingDate) || ["ملغي","لم يحضر","مرفوض"].includes(String(booking.status || ""))) return false;
      const parsedDate = new Date(bookingDate + "T12:00:00");
      if (Number.isNaN(parsedDate.getTime()) || formatDate(parsedDate) !== bookingDate) return false;
      return !configuredDays.length || configuredDays.includes(dayNames[parsedDate.getDay()]) || configuredDays.includes(String(parsedDate.getDay()));
    });
    const bookedMinutes = matched.reduce((sum, booking) => sum + Math.max(0, Number(booking.duration || 0)), 0);
    return {
      resourceName: String(resource.name || "—"), bookingCount: matched.length, bookedMinutes,
      availableMinutes, occupancyPercent: availableMinutes > 0 ? Math.round(bookedMinutes / availableMinutes * 1000) / 10 : 0
    };
  });
}
