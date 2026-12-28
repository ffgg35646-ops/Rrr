import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot, normaliseSnapshot } from "../lib/shop-data.ts";
const op = (id, type, payload) => ({ id, type, payload, createdAt: "2026-12-27T00:00:00.000Z" });

test("legacy snapshots initialize an empty phone directory", () => {
  assert.deepEqual(normaliseSnapshot({ version: 1 }).contacts, []);
});

test("a contact is saved under its own user's private directory", () => {
  let snapshot = createDefaultSnapshot();
  snapshot = applyShopOperation(snapshot, op("alice-save", "contact.save", {
    ownerId: "alice",
    contact: { id: "alice-contact", name: "أحمد", phone: "01001112223" }
  }));
  snapshot = applyShopOperation(snapshot, op("bob-save", "contact.save", {
    ownerId: "bob",
    contact: { id: "bob-contact", name: "أحمد", phone: "01001112223" }
  }));
  assert.equal(snapshot.contacts.length, 2);
  assert.deepEqual(snapshot.contacts.map((contact) => contact.ownerId).sort(), ["alice", "bob"]);
  assert.throws(() => applyShopOperation(snapshot, op("bob-edit", "contact.save", {
    ownerId: "bob", contact: { id: "alice-contact", name: "تعديل", phone: "01000000000" }
  })), /تخص مستخدمًا آخر/);
});
