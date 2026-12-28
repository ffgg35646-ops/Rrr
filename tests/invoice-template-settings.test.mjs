import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

test("invoice template settings persist with the system settings snapshot", () => {
  const state = createDefaultSnapshot();
  const templates = state.systemSettings.invoiceTemplates.map((template, index) => index === 0
    ? {
        ...template,
        name: "قالب مبيعات الفرع",
        paperSize: "A5",
        orientation: "عرضي",
        accentColor: "#a32f5d",
        footerText: "شكرًا لتعاملكم",
        showCompany: false,
        showTaxNumbers: false,
        showDiscount: false,
        showNotes: true,
        showJournal: false
      }
    : template
  );
  const updated = applyShopOperation(state, {
    id: "save-invoice-template-settings",
    type: "system.settings.save",
    payload: { settings: { ...state.systemSettings, invoiceTemplates: templates } },
    createdAt: "2026-12-16T12:00:00.000Z"
  });

  assert.equal(updated.systemSettings.invoiceTemplates[0].name, "قالب مبيعات الفرع");
  assert.equal(updated.systemSettings.invoiceTemplates[0].paperSize, "A5");
  assert.equal(updated.systemSettings.invoiceTemplates[0].orientation, "عرضي");
  assert.equal(updated.systemSettings.invoiceTemplates[0].accentColor, "#a32f5d");
  assert.equal(updated.systemSettings.invoiceTemplates[0].footerText, "شكرًا لتعاملكم");
  assert.equal(updated.systemSettings.invoiceTemplates[0].showCompany, false);
  assert.equal(updated.systemSettings.invoiceTemplates[0].showTaxNumbers, false);
  assert.equal(updated.systemSettings.invoiceTemplates[0].showDiscount, false);
  assert.equal(updated.systemSettings.invoiceTemplates[0].showNotes, true);
  assert.equal(updated.systemSettings.invoiceTemplates[0].showJournal, false);
});

test("removed invoice and general document template tabs stay out of settings navigation", () => {
  const source = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /id:"invoice_templates",label:"قوالب الفواتير"/);
  assert.doesNotMatch(source, /label:"القوالب العامة والمستندات"/);
  assert.match(source, /invoiceTemplates/);
});

test("shared invoice output consumes the selected template paper, color, visibility and footer values", () => {
  const source = readFileSync(new URL("../components/invoice-print-document.tsx", import.meta.url), "utf8");
  assert.match(source, /selectedTemplate\?\.accentColor/);
  assert.match(source, /selectedTemplate\?\.showCompany/);
  assert.match(source, /selectedTemplate\?\.showTaxNumbers/);
  assert.match(source, /selectedTemplate\?\.showDiscount/);
  assert.match(source, /selectedTemplate\?\.showNotes/);
  assert.match(source, /selectedTemplate\?\.showJournal/);
  assert.match(source, /selectedTemplate\?\.footerText/);
  assert.match(source, /orientationClass/);
  const invoiceScreen = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");
  assert.match(invoiceScreen, /<InvoicePrintDocument doc=\{doc\}/);
});


test("printed invoices show the configured company logo instead of a QR or barcode placeholder", () => {
  const source = readFileSync(new URL("../components/invoice-print-document.tsx", import.meta.url), "utf8");
  assert.match(source, /showCompany && companyLogo && <div className="rrr-invoice-paper-logo-slot"/);
  assert.match(source, /alt="شعار الشركة أو المؤسسة"/);
  assert.doesNotMatch(source, /rrr-invoice-paper-qr-placeholder/);
  assert.doesNotMatch(source, /مكان باركود/);
});
