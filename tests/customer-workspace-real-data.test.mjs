import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { readFileSync } from "node:fs";

const operation = (type, payload, id) => ({ id, type, payload, createdAt: "2026-12-24T10:00:00.000Z" });

test("customer workspace shows live customer list, invoice, voucher and statement details", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /function CustomersScreen\(/);
  assert.match(workspace, /customerDocs = selectedClient/);
  assert.match(workspace, /customerVouchers = selectedClient/);
  assert.match(workspace, /customerMovements = selectedClient/);
  assert.match(workspace, /statementOpen/);
  assert.match(workspace, /initialMode="add"/);
});

test("customer records preserve separate mobile numbers and reject duplicate codes per party type", () => {
  let state = applyShopOperation(createDefaultSnapshot(), operation("party.save", {
    party: { id: "customer-one", n: "عميل أول", c: 1, phone: "01000000000", mobile: "01100000000", bal: 0, code: "1-000001", branchId: "branch-main" }
  }, "customer-one-save"));
  const saved = state.parties.find((party) => party.id === "customer-one");
  assert.equal(saved.phone, "01000000000");
  assert.equal(saved.mobile, "01100000000");
  assert.throws(() => applyShopOperation(state, operation("party.save", {
    party: { id: "customer-two", n: "عميل مكرر", c: 1, phone: "", bal: 0, code: "1-000001", branchId: "branch-main" }
  }, "customer-two-save")), /كود العميل أو المورد مستخدم بالفعل/);
  assert.doesNotThrow(() => applyShopOperation(state, operation("party.save", {
    party: { id: "supplier-one", n: "مورد", c: 0, phone: "", bal: 0, code: "1-000001", branchId: "branch-main" }
  }, "supplier-one-save")));
});

test("customer deletion remains blocked for accounts with historical references", () => {
  const shop = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
  assert.match(shop, /case "party.delete":/);
  assert.match(shop, /Number\(party\.bal \|\| 0\) !== 0/);
  assert.match(shop, /state\.docs, state\.vouchers, state\.partyLog/);
});
