import type { ShopOperation, ShopSnapshot } from "./shop-data";

type DataRecord = Record<string, unknown>;

const MAX_SYNC_BATCH_BYTES = 3.5 * 1024 * 1024;
const MAX_SYNC_BATCH_OPERATIONS = 100;

/**
 * Web sessions are tenant-scoped and do not carry a per-browser installation ID.
 * Windows license sessions do carry one, so only those identities can be
 * compared with the client ID supplied by the Windows installation.
 */
export function isSyncDeviceIdentityMismatch(authenticatedDeviceId: string | undefined, clientDeviceId: string): boolean {
  return Boolean(authenticatedDeviceId && authenticatedDeviceId !== clientDeviceId);
}

function record(value: unknown): DataRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as DataRecord : {};
}

function rows(value: unknown): DataRecord[] {
  return Array.isArray(value) ? value as DataRecord[] : [];
}

/**
 * Split a pending queue into request bodies that fit the sync API's 100-operation
 * cap and stay below the request body limit. Never drops an operation.
 */
export function chunkSyncOperations(
  operations: ShopOperation[],
  deviceId: string,
  maxBytes = MAX_SYNC_BATCH_BYTES,
  maxOperations = MAX_SYNC_BATCH_OPERATIONS
): ShopOperation[][] {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) throw new Error("حجم دفعة المزامنة غير صحيح.");
  if (!Number.isInteger(maxOperations) || maxOperations < 1 || maxOperations > MAX_SYNC_BATCH_OPERATIONS) {
    throw new Error("عدد عمليات دفعة المزامنة غير صحيح.");
  }

  const batches: ShopOperation[][] = [];
  let batch: ShopOperation[] = [];
  const bytes = (items: ShopOperation[]) =>
    new TextEncoder().encode(JSON.stringify({ ops: items, deviceId })).byteLength;

  for (const operation of operations) {
    if (batch.length >= maxOperations) {
      batches.push(batch);
      batch = [];
    }

    const candidate = [...batch, operation];
    if (bytes(candidate) <= maxBytes) {
      batch = candidate;
      continue;
    }

    if (batch.length) {
      batches.push(batch);
      batch = [];
    }

    if (bytes([operation]) > maxBytes) {
      throw new Error("إحدى العمليات أكبر من حد المزامنة الآمن. قلّل حجم المرفقات أو الصور ثم أعد المحاولة.");
    }
    batch = [operation];
  }

  if (batch.length) batches.push(batch);
  return batches;
}

const appendOnlyTypes = new Set([
  "sale",
  "purchase",
  "expense",
  "invoice.create",
  "stock.manual.create",
  "voucher.create",
  "transfer.create",
  "expense.create",
  "account.adjust",
  "money.transfer",
  "check.create",
  "bank.match",
  "crm.activity.add",
  "project.task.comment",
  "approval.submit"
]);

/**
 * Replaying an append-only event against a newer snapshot is safe. Record
 * updates, decisions, status changes, imports and absolute stock counts are
 * deliberately conflict-checked instead.
 */
export function isAppendOnlyOperation(snapshot: ShopSnapshot, operation: ShopOperation): boolean {
  // A cancellation reverses shared balances and inventory; it must conflict-check
  // against newer device activity instead of being replayed as an additive event.
  if (operation.type === "invoice.cancel" || operation.type === "invoice.replace") return false;
  const payload = record(operation.payload);

  if (operation.type === "note.save") {
    const noteId = String(record(payload.note).id || "");
    return Boolean(noteId) && !snapshot.notes.some((note) => note.id === noteId);
  }

  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    const systems = record(snapshot.businessSystems);
    const system = record(systems[String(payload.systemKey || "")]);
    const moduleRows = rows(system[String(payload.moduleKey || "")]);
    const recordId = operation.type === "business.record.save"
      ? String(record(payload.record).id || "")
      : String(payload.recordId || "");
    if (!recordId) return false;
    return operation.type === "business.record.delete"
      ? !moduleRows.some(row => String(row.id || "") === recordId)
      : !moduleRows.some(row => String(row.id || "") === recordId);
  }

  if (operation.type === "hrms.save") {
    const kind = String(payload.kind || "");
    const recordId = String(record(payload.record).id || "");
    const hrmsRows = rows((snapshot.hrms as unknown as DataRecord)[kind]);
    return Boolean(recordId) && !hrmsRows.some(row => String(row.id || "") === recordId);
  }

  if (operation.type === "hrms.status") return false;
  if (operation.type === "stock.adjust") return payload.mode === "waste";

  return appendOnlyTypes.has(operation.type);
}
