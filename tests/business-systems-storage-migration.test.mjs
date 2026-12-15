import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot, normaliseSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-15T12:00:00.000Z";

test("legacy specialized records migrate from system preferences to the top-level snapshot field", () => {
  const defaults = createDefaultSnapshot();
  const legacyRows = {
    restaurant: {
      "module-02": [{ id: "table-legacy", branchId: "branch-main", tableNo: "1" }],
      "module-03": [{ id: "menu-legacy", name: "وجبة" }]
    }
  };
  const legacy = {
    ...defaults,
    systemSettings: {
      ...defaults.systemSettings,
      preferences: {
        ...defaults.systemSettings.preferences,
        cashierDiscountLimitPercent: 12,
        businessSystems: legacyRows
      }
    }
  };

  const migrated = normaliseSnapshot(legacy);
  assert.deepEqual(migrated.businessSystems, legacyRows);
  assert.equal(migrated.systemSettings.preferences?.cashierDiscountLimitPercent, 12);
  assert.equal(Object.prototype.hasOwnProperty.call(migrated.systemSettings.preferences || {}, "businessSystems"), false);

  const persisted = JSON.parse(JSON.stringify(migrated));
  assert.deepEqual(persisted.businessSystems, legacyRows);
  assert.equal(persisted.systemSettings.preferences.businessSystems, undefined);
});

test("new specialized saves update the top-level field without reintroducing settings nesting", () => {
  const defaults = createDefaultSnapshot();
  const initial = normaliseSnapshot({
    ...defaults,
    systemSettings: {
      ...defaults.systemSettings,
      preferences: {
        cashierDiscountLimitPercent: 10,
        businessSystems: { clinic: { "module-02": [{ id: "patient-1", branchId: "branch-main", name: "مريض" }] } }
      }
    }
  });
  const next = applyShopOperation(initial, {
    id: "save-specialized-record",
    type: "business.record.save",
    createdAt: at,
    payload: {
      systemKey: "clinic",
      moduleKey: "module-02",
      record: { id: "patient-2", branchId: "branch-main", name: "مريض جديد" }
    }
  });

  assert.deepEqual(next.businessSystems.clinic["module-02"].map((row) => row.id), ["patient-2", "patient-1"]);
  const persisted = JSON.parse(JSON.stringify(next));
  assert.equal(persisted.systemSettings.preferences.businessSystems, undefined);
  assert.deepEqual(persisted.businessSystems.clinic["module-02"].map((row) => row.id), ["patient-2", "patient-1"]);
});

test("top-level specialized modules win over stale legacy copies while missing modules migrate", () => {
  const defaults = createDefaultSnapshot();
  const topLevel = {
    restaurant: {
      "module-02": [{ id: "table-new", tableNo: "A1" }]
    }
  };
  const legacy = {
    restaurant: {
      "module-02": [{ id: "table-stale", tableNo: "OLD" }],
      "module-03": [{ id: "menu-legacy", name: "قائمة قديمة" }]
    }
  };
  const migrated = normaliseSnapshot({
    ...defaults,
    businessSystems: topLevel,
    systemSettings: {
      ...defaults.systemSettings,
      preferences: { businessSystems: legacy }
    }
  });
  assert.deepEqual(migrated.businessSystems.restaurant["module-02"], topLevel.restaurant["module-02"]);
  assert.deepEqual(migrated.businessSystems.restaurant["module-03"], legacy.restaurant["module-03"]);
});
