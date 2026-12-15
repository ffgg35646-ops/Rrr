import test from "node:test";
import assert from "node:assert/strict";
import {
  readSyncRequestBody,
  SyncRequestBodyTooLargeError,
  SYNC_REQUEST_WARNING_BYTES,
  SYNC_REQUEST_MAX_BYTES,
  jsonByteLength,
  bsonDocumentByteLength,
  shouldRejectSnapshotGrowth,
  SYNC_SNAPSHOT_TOO_LARGE_MESSAGE
} from "../lib/sync-request-body.ts";

test("sync body reader accepts valid UTF-8 JSON and reports its exact byte size", async () => {
  const payload = { note: "فاتورة عربية", ops: [{ id: "op-1" }] };
  const json = JSON.stringify(payload);
  const request = new Request("https://rrr.test/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: json
  });

  const result = await readSyncRequestBody(request);
  assert.deepEqual(result.body, payload);
  assert.equal(result.byteLength, new TextEncoder().encode(json).byteLength);
});

test("sync body warning threshold is 8 MiB and hard limit is 14 MiB", () => {
  assert.equal(SYNC_REQUEST_WARNING_BYTES, 8 * 1024 * 1024);
  assert.equal(SYNC_REQUEST_MAX_BYTES, 14 * 1024 * 1024);
});

test("sync body reader rejects an oversized declared content length before reading", async () => {
  const request = new Request("https://rrr.test/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(SYNC_REQUEST_MAX_BYTES) },
    body: "{}"
  });

  await assert.rejects(
    readSyncRequestBody(request),
    error => error instanceof SyncRequestBodyTooLargeError && error.limitBytes === SYNC_REQUEST_MAX_BYTES
  );
});

test("sync body reader enforces the limit against actual streamed bytes even when the header is smaller", async () => {
  const request = new Request("https://rrr.test/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "1" },
    body: JSON.stringify({ payload: "x".repeat(SYNC_REQUEST_MAX_BYTES) })
  });

  await assert.rejects(
    readSyncRequestBody(request),
    error => error instanceof SyncRequestBodyTooLargeError && error.actualBytes > SYNC_REQUEST_MAX_BYTES
  );
});

test("sync body reader rejects malformed JSON", async () => {
  const request = new Request("https://rrr.test/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{broken"
  });
  await assert.rejects(readSyncRequestBody(request), SyntaxError);
});

test("snapshot size is measured using MongoDB BSON encoding", () => {
  const value = { name: "فاتورة", description: "x".repeat(32) };
  assert.equal(jsonByteLength({ a: "b" }), 9);
  assert.equal(bsonDocumentByteLength({ a: "b" }), 14);
  assert.ok(bsonDocumentByteLength(value) > 0);
});

test("BSON snapshot size includes the full payload and reaches the 14 MiB cap", () => {
  const oversized = { attachment: "x".repeat(SYNC_REQUEST_MAX_BYTES + 1) };
  assert.ok(bsonDocumentByteLength(oversized) >= SYNC_REQUEST_MAX_BYTES);
});

test("an operation that grows a snapshot beyond 14 MiB is rejected", () => {
  const currentBytes = SYNC_REQUEST_MAX_BYTES - 1024;
  const nextBytes = SYNC_REQUEST_MAX_BYTES;
  assert.equal(shouldRejectSnapshotGrowth(currentBytes, nextBytes), true);
  assert.match(SYNC_SNAPSHOT_TOO_LARGE_MESSAGE, /14 ميجابايت/);
});

test("a snapshot already above 14 MiB can still be reduced by cleanup operations", () => {
  const currentBytes = SYNC_REQUEST_MAX_BYTES + 2 * 1024 * 1024;
  const reducedBytes = SYNC_REQUEST_MAX_BYTES + 1024;
  assert.equal(shouldRejectSnapshotGrowth(currentBytes, reducedBytes), false);
});

test("a snapshot reaching exactly 14 MiB is rejected when it grows", () => {
  assert.equal(shouldRejectSnapshotGrowth(SYNC_REQUEST_MAX_BYTES - 1, SYNC_REQUEST_MAX_BYTES), true);
});
