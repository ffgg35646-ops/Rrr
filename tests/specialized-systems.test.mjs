import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("cashier and clothing remain available as specialized-system entries", () => {
  const app = read("../app/page.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  const guide = read("../components/business-systems-screen.tsx");
  assert.match(app, /"نظام الكاشير"/);
  assert.match(app, /"نظام إدارة الملابس"/);
  assert.match(guide, /name: "نظام الكاشير"/);
  assert.match(guide, /name: "نظام إدارة الملابس"/);
  assert.match(workspace, /page === "نظام الكاشير".*Stable\.PosScreen/s);
  assert.match(workspace, /page === "نظام إدارة الملابس".*ClothingCommerceScreen/s);
});

test("restaurant appears in the specialized menu and has operational modules", () => {
  const app = read("../app/page.tsx");
  const guide = read("../components/business-systems-screen.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  assert.match(app, /"نظام إدارة المطاعم"/);
  assert.match(guide, /key: "restaurant", name: "نظام إدارة المطاعم"/);
  assert.match(guide, /restaurant: \[/);
  assert.match(workspace, /"نظام إدارة المطاعم"/);
});

test("restaurant orders deduct ingredient stock and deleting the order restores it", () => {
  const initial = createDefaultSnapshot();
  initial.systemSettings.preferences = {
    ...initial.systemSettings.preferences,
    businessSystems: {
      restaurant: {
        "module-08": [
          { id: "ingredient-rice", itemCode: "RICE-01", name: "أرز", quantity: 12, cost: 20 }
        ]
      }
    }
  };
  const order = {
    id: "op-restaurant-order",
    type: "business.record.save",
    baseVersion: initial.version,
    createdAt: "2026-12-14T10:00:00.000Z",
    payload: {
      systemKey: "restaurant",
      moduleKey: "module-04",
      record: {
        id: "restaurant-order-1", orderNo: "R-1001",
        itemCode: "RICE-01", itemName: "وجبة أرز",
        quantity: 3, unitPrice: 90, discount: 0, total: 270, paid: 0,
        date: "2026-12-14"
      }
    }
  };
  const sold = applyShopOperation(initial, order);
  assert.equal(sold.systemSettings.preferences.businessSystems.restaurant["module-08"][0].quantity, 9);

  const restored = applyShopOperation(sold, {
    id: "op-restaurant-delete",
    type: "business.record.delete",
    baseVersion: sold.version,
    createdAt: "2026-12-14T10:05:00.000Z",
    payload: { systemKey: "restaurant", moduleKey: "module-04", recordId: "restaurant-order-1" }
  });
  assert.equal(restored.systemSettings.preferences.businessSystems.restaurant["module-08"][0].quantity, 12);
});

test("restaurant purchases add ingredient stock", () => {
  const initial = createDefaultSnapshot();
  initial.systemSettings.preferences = {
    ...initial.systemSettings.preferences,
    businessSystems: {
      restaurant: {
        "module-08": [
          { id: "ingredient-rice", itemCode: "RICE-01", name: "أرز", quantity: 12, cost: 20 }
        ]
      }
    }
  };
  const purchased = applyShopOperation(initial, {
    id: "op-restaurant-purchase",
    type: "business.record.save",
    baseVersion: initial.version,
    createdAt: "2026-12-14T11:00:00.000Z",
    payload: {
      systemKey: "restaurant",
      moduleKey: "module-07",
      record: {
        id: "restaurant-purchase-1", invoiceNo: "P-1001",
        itemCode: "RICE-01", itemName: "أرز", quantity: 5,
        unitCost: 20, total: 100, paid: 0, date: "2026-12-14"
      }
    }
  });
  assert.equal(purchased.systemSettings.preferences.businessSystems.restaurant["module-08"][0].quantity, 17);
});

test("every configured navigation item has a real page route or supported dynamic route", () => {
  const app = read("../app/page.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  const menu = app.match(/const MENU: Record<string, string\[\]> = \{([\s\S]*?)\n\};/);
  assert.ok(menu, "main navigation MENU must be defined");
  const menuItems = [...menu[1].matchAll(/"[^"]+": \[([^\]]*)\]/g)].flatMap(group => [...group[1].matchAll(/"([^"]+)"/g)].map(match => match[1]));
  const explicitRoutes = new Set([...workspace.matchAll(/page === "([^"]+)"/g)].map(match => match[1]));
  const dynamicList = workspace.match(/const BUSINESS_SYSTEM_PAGES = \[([^\]]+)\]/);
  const dynamicList = workspace.match(/const BUSINESS_SYSTEM_PAGES = \\[([^\\]]+)\\]/);
  assert.ok(dynamicList, "specialized system route list must be defined");
  const specializedRoutes = new Set([...dynamicList[1].matchAll(/"([^"]+)"/g)].map(match => match[1]));
  const externalRoutes = new Set(["مركز المزامنة"]);
  const missing = menuItems.filter(item => !explicitRoutes.has(item) && !specializedRoutes.has(item) && !externalRoutes.has(item));
  assert.deepEqual(missing, [], "every visible menu item must resolve to a page component");
});