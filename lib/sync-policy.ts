import type { ShopOperation, ShopSnapshot } from "./shop-data";

type DataRecord = Record<string, unknown>;

export type SyncSessionIdentity = {
  token?: string;
  deviceToken?: string;
  localUser?: boolean;
  remoteStaff?: boolean;
  user: { id: string };
};

/**
 * Local Windows staff must sync with their own server-issued staff token.
 * Only the locally provisioned device administrator may use the paired
 * device token, which represents the organization owner.
 */
export function syncBearerForSession(session: SyncSessionIdentity): string {
  if (session.localUser) {
    if (session.remoteStaff) return String(session.token || "");
    return session.user.id === "local-admin" ? String(session.deviceToken || "") : "";
  }
  return String(session.token || session.deviceToken || "");
}

function asRecord(value: unknown): DataRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as DataRecord : {};
}

function rowsAt(value: unknown): DataRecord[] {
  return Array.isArray(value) ? value as DataRecord[] : [];
}

const appendOnlyTypes = new Set([
  "sale",
  "purchase",
  "expense",
  "invoice.create",
  "voucher.create",
  "transfer.create",
  "expense.create",
  "account.adjust",
  "money.transfer",
  "check.create",
  "bank.match"
]);

/**
 * True only when replaying this operation against a newer snapshot is safe.
 * Updates/deletes and absolute stock counts must use optimistic conflict checks.
 */
export function isAppendOnlyOperation(snapshot: ShopSnapshot, operation: ShopOperation): boolean {
  const payload = asRecord(operation.payload);

  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    const systems = asRecord(snapshot.systemSettings?.preferences?.businessSystems);
    const system = asRecord(systems[String(payload.systemKey || "")]);
    const rows = rowsAt(system[String(payload.moduleKey || "")]);
    const recordId = operation.type === "business.record.save"
      ? String(asRecord(payload.record).id || "")
      : String(payload.recordId || "");
    return !recordId || !rows.some((row) => String(row.id || "") === recordId);
  }

  if (operation.type === "hrms.save") {
    const kind = String(payload.kind || "");
    const recordId = String(asRecord(payload.record).id || "");
    const rows = rowsAt(snapshot.hrms?.[kind as keyof ShopSnapshot["hrms"]]);
    return Boolean(recordId) && !rows.some((row) => String(row.id || "") === recordId);
  }

  if (operation.type === "hrms.status") return false;
  if (operation.type === "hrms.loan.repayment") return true;

  if (operation.type === "note.save") {
    const notes = rowsAt(snapshot.notes);
    const noteId = String(asRecord(payload.note).id || "");
    return Boolean(noteId) && !notes.some((note) => String(note.id || "") === noteId);
  }

  if (operation.type === "note.delete") {
    const notes = rowsAt(snapshot.notes);
    return !notes.some((note) => String(note.id || "") === String(payload.noteId || ""));
  }

  if (operation.type === "stock.adjust") {
    // Waste is a validated decrement; opening/set operations replace a balance.
    return payload.mode === "waste";
  }

  return appendOnlyTypes.has(operation.type);
}
