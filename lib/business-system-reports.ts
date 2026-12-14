export type BusinessReportModule = { key: string; label: string };
export type BusinessReportRecord = Record<string, unknown> & { id?: string };
export type BusinessReportEntry = {
  id: string;
  moduleKey: string;
  moduleLabel: string;
  label: string;
  date: string;
  status: string;
  amount: number;
  record: BusinessReportRecord;
};
export type BusinessReportSection = {
  key: string;
  label: string;
  count: number;
  total: number;
  entries: BusinessReportEntry[];
};
export type BusinessReportResult = {
  sections: BusinessReportSection[];
  entries: BusinessReportEntry[];
  count: number;
  total: number;
};

const DATE_KEYS = [
  "date", "createdAt", "updatedAt", "requestedAt", "bookingDate", "visitDate",
  "issueDate", "lessonDate", "examDate", "completionDate", "issuedAt",
  "contractDate", "travelDate", "departure", "startDate", "nextSession",
  "sessionDate", "requestDate", "dueDate", "registrationDate"
];
const AMOUNT_KEYS = ["total", "net", "amount", "paidAmount", "paid", "fee", "commission", "budget", "price", "value"];
const LABEL_KEYS = ["name", "title", "code", "invoiceNo", "patient", "customer", "trainee", "memberNo", "caseNo", "bookingNo", "certificateNo", "itemName"];

const toDateKey = (value: unknown): string => {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  const source = String(value || "").trim();
  if (!source) return "";
  const exact = source.match(/^(\d{4}-\d{2}-\d{2})/);
  if (exact) return exact[1];
  const parsed = new Date(source);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : "";
};
const reportDate = (row: BusinessReportRecord) => {
  for (const key of DATE_KEYS) {
    const date = toDateKey(row[key]);
    if (date) return date;
  }
  return "";
};
const reportAmount = (row: BusinessReportRecord) => {
  for (const key of AMOUNT_KEYS) {
    const value = row[key];
    if (value !== undefined && value !== null && value !== "") {
      const amount = Number(value);
      return Number.isFinite(amount) ? amount : 0;
    }
  }
  return 0;
};
const reportLabel = (row: BusinessReportRecord) => {
  for (const key of LABEL_KEYS) {
    const value = String(row[key] || "").trim();
    if (value) return value;
  }
  return String(row.id || "سجل");
};

export function buildBusinessSystemReport(
  data: Record<string, BusinessReportRecord[]> | undefined,
  modules: BusinessReportModule[],
  from = "",
  to = "",
  onlyModule = "all"
): BusinessReportResult {
  const source = data || {};
  const sections = modules
    .filter((module) => module.key !== "module-01" && !/تقارير|التقارير/.test(module.label) && (onlyModule === "all" || onlyModule === module.key))
    .map((module) => {
      const records = Array.isArray(source[module.key]) ? source[module.key] : [];
      const entries: BusinessReportEntry[] = records.flatMap((record, index) => {
        const date = reportDate(record);
        if ((from || to) && !date) return [];
        if (from && date < from) return [];
        if (to && date > to) return [];
        return [{
          id: String(record.id || module.key + "-" + index),
          moduleKey: module.key,
          moduleLabel: module.label,
          label: reportLabel(record),
          date,
          status: String(record.status || record.result || record.stage || "—"),
          amount: reportAmount(record),
          record
        }];
      });
      return {
        key: module.key,
        label: module.label,
        count: entries.length,
        total: entries.reduce((sum, entry) => sum + entry.amount, 0),
        entries
      };
    });
  const entries = sections.flatMap((section) => section.entries)
    .sort((a, b) => b.date.localeCompare(a.date) || a.moduleLabel.localeCompare(b.moduleLabel, "ar"));
  return {
    sections,
    entries,
    count: entries.length,
    total: entries.reduce((sum, entry) => sum + entry.amount, 0)
  };
}
