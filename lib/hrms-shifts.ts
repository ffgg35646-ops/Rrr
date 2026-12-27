export const HRMS_WEEK_DAYS = ["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"] as const;

export const DEFAULT_HRMS_SHIFT_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"];

const DAY_ALIASES: Record<string, (typeof HRMS_WEEK_DAYS)[number]> = {
  "السبت": "السبت",
  "الاحد": "الأحد",
  "الاثنين": "الإثنين",
  "الاتنين": "الإثنين",
  "الثلاثاء": "الثلاثاء",
  "الاربعاء": "الأربعاء",
  "الخميس": "الخميس",
  "الجمعة": "الجمعة"
};

function dayKey(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي");
}

/** Accepts current arrays, legacy comma-separated strings, and form JSON values. */
export function normalizeHRMSShiftDays(value: unknown): string[] {
  let raw: unknown[] = [];
  if (Array.isArray(value)) {
    raw = value;
  } else if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(text);
        raw = Array.isArray(parsed) ? parsed : text.split(",");
      } catch {
        raw = text.split(",");
      }
    } else {
      raw = text.split(",");
    }
  }
  const selected = new Set<string>();
  for (const entry of raw) {
    const canonical = DAY_ALIASES[dayKey(entry)];
    if (canonical) selected.add(canonical);
  }
  return HRMS_WEEK_DAYS.filter(day => selected.has(day));
}

/** Counts scheduled calendar days for the selected weekday set in YYYY-MM. */
export function countHRMSShiftDaysInMonth(days: unknown, month: string): number {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return 0;
  const selected = new Set(normalizeHRMSShiftDays(days));
  if (!selected.size) return 0;

  const [year, monthNumber] = month.split("-").map(Number);
  const weekdayNames = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;
  const date = new Date(Date.UTC(year, monthNumber - 1, 1));
  let count = 0;
  while (date.getUTCMonth() === monthNumber - 1) {
    if (selected.has(weekdayNames[date.getUTCDay()])) count += 1;
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return count;
}

/** HRMS monthly estimate based on four standard working weeks. */
export function calculateHRMSShiftMonthlyDays(days: unknown): number {
  return normalizeHRMSShiftDays(days).length * 4;
}
