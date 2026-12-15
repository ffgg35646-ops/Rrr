import test from "node:test";
import assert from "node:assert/strict";
import { normalisePlatformCatalog, pagesForDomain } from "../lib/platform-catalog.ts";

test("owner-managed custom domains expose only the pages assigned by the owner", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "custom-page:repairs", label: "طلبات الصيانة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:portal", label: "بوابة المورد", targetPage: "external:https://supplier.example.com", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:unsafe", label: "رابط غير آمن", targetPage: "external:javascript:alert(1)", group: "صفحات مخصصة", enabled: true }
    ],
    customDomains: [
      { id: "domain-repairs", name: "مركز الصيانة", enabled: true, pageIds: ["custom-page:repairs", "custom-page:portal", "custom-page:unsafe", "page:المبيعات"] }
    ]
  });

  const assigned = pagesForDomain(catalog, "custom", "  مركز الصيانة ");
  assert.deepEqual([...assigned].sort(), ["custom-page:portal", "custom-page:repairs", "page:المبيعات"].sort());
  assert.equal(catalog.pages.some(page => page.id === "custom-page:portal"), true);
  assert.equal(catalog.pages.some(page => page.id === "custom-page:unsafe"), false);
});

test("custom-domain matching ignores letter case and surrounding whitespace", () => {
  const catalog = normalisePlatformCatalog({
    pages: [{ id: "custom-page:one", label: "صفحة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    customDomains: [{ id: "domain-one", name: "Repair Center", enabled: true, pageIds: ["custom-page:one"] }]
  });

  assert.deepEqual([...pagesForDomain(catalog, "custom", " repair center ")], ["custom-page:one"]);
});

test("duplicate custom-domain names are normalized to one selectable domain", () => {
  const catalog = normalisePlatformCatalog({
    customDomains: [
      { id: "domain-first", name: "مركز الصيانة", enabled: true, pageIds: ["page:المبيعات"] },
      { id: "domain-second", name: " مركز الصيانة ", enabled: true, pageIds: ["page:المشتريات"] }
    ]
  });

  assert.equal(catalog.customDomains.length, 1);
  assert.equal(catalog.customDomains[0].id, "domain-first");
  assert.deepEqual([...pagesForDomain(catalog, "custom", "مركز الصيانة")], ["page:المبيعات"]);
});

test("an unconfigured custom name receives no owner-assigned pages", () => {
  const catalog = normalisePlatformCatalog({
    customDomains: [{ id: "domain-one", name: "مركز الصيانة", enabled: true, pageIds: ["page:المبيعات"] }]
  });

  assert.equal(pagesForDomain(catalog, "custom", "اسم غير معروف").size, 0);
});

test("malformed HTTP URLs without a hostname are rejected", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "custom-page:bad-host", label: "رابط ناقص", targetPage: "external:https://", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:good-host", label: "رابط صحيح", targetPage: "external:https://example.com", group: "صفحات مخصصة", enabled: true }
    ]
  });
  assert.equal(catalog.pages.some(page => page.id === "custom-page:bad-host"), false);
  assert.equal(catalog.pages.some(page => page.id === "custom-page:good-host"), true);
});

test("renaming a managed domain preserves page access through its previous name", () => {
  const catalog = normalisePlatformCatalog({
    pages: [{ id: "custom-page:service", label: "صفحة الخدمة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    customDomains: [{
      id: "domain-service",
      name: "مركز خدمة جديد",
      aliases: ["مركز الخدمة القديم"],
      enabled: true,
      pageIds: ["custom-page:service"]
    }]
  });

  assert.deepEqual([...pagesForDomain(catalog, "custom", "مركز خدمة جديد")], ["custom-page:service"]);
  assert.deepEqual([...pagesForDomain(catalog, "custom", "مركز الخدمة القديم")], ["custom-page:service"]);
});
