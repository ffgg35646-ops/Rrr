import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot, normaliseSnapshot } from "../lib/shop-data.ts";
import { isAppendOnlyOperation } from "../lib/sync-policy.ts";

const op = (id, type, payload) => ({ id, type, payload, createdAt: "2026-12-14T12:00:00.000Z" });
const makeNote = (id, ownerId, images = []) => ({
  id, ownerId, title: "ملاحظة " + id, content: "محتوى", fontFamily: "Arial",
  fontSize: 16, color: "#1f2937", backgroundColor: "#fffbea",
  images, createdAt: "2026-12-14T11:00:00.000Z", updatedAt: "2026-12-14T11:00:00.000Z"
});
const image = (id, base64Length = 400_000) => ({
  id, name: id + ".png", dataUrl: "data:image/png;base64," + "A".repeat(base64Length)
});

test("old snapshots migrate to an empty notes collection", () => {
  const snapshot = normaliseSnapshot({ version: 1 });
  assert.deepEqual(snapshot.notes, []);
});

test("notes are created and updated only by their owner", () => {
  let snapshot = createDefaultSnapshot();
  snapshot = applyShopOperation(snapshot, op("a1", "note.save", { note: makeNote("note-a", "alice") }));
  assert.equal(snapshot.notes.length, 1);
  assert.equal(snapshot.notes[0].ownerId, "alice");
  snapshot = applyShopOperation(snapshot, op("a2", "note.save", { note: { ...snapshot.notes[0], title: "تعديل صاحبة الملاحظة" } }));
  assert.equal(snapshot.notes[0].title, "تعديل صاحبة الملاحظة");
  assert.throws(() => applyShopOperation(snapshot, op("b1", "note.save", {
    note: { ...snapshot.notes[0], ownerId: "bob", title: "محاولة تعديل" }
  })), /ملاحظة تخص مستخدمًا آخر/);
  assert.throws(() => applyShopOperation(snapshot, op("b2", "note.delete", { noteId: "note-a", ownerId: "bob" })), /ملاحظة تخص مستخدمًا آخر/);
  assert.equal(snapshot.notes[0].title, "تعديل صاحبة الملاحظة");
  snapshot = applyShopOperation(snapshot, op("a3", "note.delete", { noteId: "note-a", ownerId: "alice" }));
  assert.equal(snapshot.notes.length, 0);
});

test("each user has an independent two-megabyte image budget", () => {
  let snapshot = createDefaultSnapshot();
  const aliceImages = Array.from({ length: 6 }, (_, i) => image("alice-" + i));
  const bobImages = Array.from({ length: 6 }, (_, i) => image("bob-" + i));
  snapshot = applyShopOperation(snapshot, op("alice-note", "note.save", { note: makeNote("alice-note", "alice", aliceImages) }));
  snapshot = applyShopOperation(snapshot, op("bob-note", "note.save", { note: makeNote("bob-note", "bob", bobImages) }));
  assert.equal(snapshot.notes.length, 2);
});

test("per-note image count, per-image size and per-user total image limits are enforced", () => {
  const snapshot = createDefaultSnapshot();
  assert.throws(() => applyShopOperation(snapshot, op("too-many", "note.save", {
    note: makeNote("too-many", "alice", Array.from({ length: 9 }, (_, i) => image("many-" + i, 100_000)))
  })), /8 صور/);
  assert.throws(() => applyShopOperation(snapshot, op("too-large", "note.save", {
    note: makeNote("too-large", "alice", [image("large", 600_000)])
  })), /400 كيلوبايت/);
  assert.throws(() => applyShopOperation(snapshot, op("too-much", "note.save", {
    note: makeNote("too-much", "alice", Array.from({ length: 7 }, (_, i) => image("total-" + i, 400_000)))
  })), /2 ميجابايت/);
});

test("new personal notes are append-only but updates and deletion stay conflict-checked", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.notes.push(makeNote("existing-note", "alice"));
  assert.equal(isAppendOnlyOperation(snapshot, op("new-note", "note.save", {
    note: makeNote("new-note", "alice")
  })), true);
  assert.equal(isAppendOnlyOperation(snapshot, op("update-note", "note.save", {
    note: makeNote("existing-note", "alice")
  })), false);
  assert.equal(isAppendOnlyOperation(snapshot, op("delete-note", "note.delete", {
    noteId: "existing-note", ownerId: "alice"
  })), false);
});

test("sync API stamps the logged-in owner and filters personal note snapshots and events", () => {
  const route = readFileSync(new URL("../app/api/sync/route.ts", import.meta.url), "utf8");
  const acl = readFileSync(new URL("../lib/access-control.ts", import.meta.url), "utf8");
  assert.match(route, /note:\s*\{\s*\.\.\.note,\s*ownerId\s*\}/);
  assert.match(route, /notes:\s*snapshot\.notes\.filter\(\(note\)\s*=>\s*note\.ownerId\.toLowerCase\(\)\s*===\s*ownerId\)/);
  assert.match(route, /isOwnPersonalNote/);
  assert.match(acl, /operation\.type === "note\.save" \|\| operation\.type === "note\.delete"/);
});
