import { BSON, type Document } from "mongodb";

export const SYNC_REQUEST_WARNING_BYTES = 8 * 1024 * 1024;
export const SYNC_REQUEST_MAX_BYTES = 14 * 1024 * 1024;

export class SyncRequestBodyTooLargeError extends Error {
  readonly actualBytes: number;
  readonly limitBytes: number;

  constructor(actualBytes: number, limitBytes = SYNC_REQUEST_MAX_BYTES) {
    super("حجم بيانات المزامنة أكبر من الحد المسموح.");
    this.name = "SyncRequestBodyTooLargeError";
    this.actualBytes = actualBytes;
    this.limitBytes = limitBytes;
  }
}

export async function readSyncRequestBody<T = unknown>(
  request: Request
): Promise<{ body: T; byteLength: number }> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^[0-9]+$/.test(declaredLength)) {
    const declaredBytes = Number(declaredLength);
    if (!Number.isSafeInteger(declaredBytes) || declaredBytes >= SYNC_REQUEST_MAX_BYTES) {
      throw new SyncRequestBodyTooLargeError(declaredBytes);
    }
  }

  if (!request.body) throw new SyntaxError("Missing JSON request body.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      byteLength += value.byteLength;
      if (byteLength >= SYNC_REQUEST_MAX_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // The request is already rejected; cancellation is best-effort.
        }
        throw new SyncRequestBodyTooLargeError(byteLength);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return { body: JSON.parse(json) as T, byteLength };
}

export function jsonByteLength(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof json !== "string") throw new TypeError("تعذر قياس حجم بيانات المزامنة.");
  return new TextEncoder().encode(json).byteLength;
}

export function bsonDocumentByteLength(value: Document): number {
  return BSON.calculateObjectSize(value);
}

export const SYNC_SNAPSHOT_TOO_LARGE_MESSAGE =
  "تم إيقاف العملية لأنها ستجعل حجم بيانات المحل 14 ميجابايت أو أكثر. صدّر نسخة احتياطية ونظّف المرفقات الكبيرة أو أرشف البيانات القديمة. ما زال مسموحًا بعمليات التنظيف التي تقلل الحجم.";

export function shouldRejectSnapshotGrowth(
  currentBytes: number,
  nextBytes: number,
  limitBytes = SYNC_REQUEST_MAX_BYTES
): boolean {
  return Number.isFinite(currentBytes) &&
    Number.isFinite(nextBytes) &&
    nextBytes >= limitBytes &&
    nextBytes >= currentBytes;
}
