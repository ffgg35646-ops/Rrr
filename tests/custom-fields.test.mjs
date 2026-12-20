import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCustomFieldValues,
  resolveCustomFieldTemplate,
  customFieldDefinitionsFor
} from "../lib/custom-fields.ts";

const definitions = [
  { id: "plate", key: "fne4e33", group: "تفاصيل السيارة", name: "رقم اللوحة", entity: "فواتير المبيعات", type: "نص", required: true, position: "beforeLines" },
  { id: "fault", key: "f83b3nx", group: "تفاصيل السيارة", name: "وصف العطل", entity: "فواتير المبيعات", type: "نص طويل", required: false, position: "afterLines" },
  { id: "model", key: "fmuwhiu", group: "تفاصيل السيارة", name: "الموديل", entity: "فواتير المبيعات", type: "رقم", required: false },
  { id: "serviceDate", key: "fcz4335", group: "تفاصيل السيارة", name: "موعد الصيانة القادمة", entity: "فواتير المبيعات", type: "تاريخ", required: false },
  { id: "warranty", key: "fcxmzdw", group: "تفاصيل السيارة", name: "تحت الضمان", entity: "فواتير المبيعات", type: "مربع تحديد", required: false },
  { id: "make", key: "fy0tfbg", group: "تفاصيل السيارة", name: "الماركة", entity: "فواتير المبيعات", type: "قائمة اختيار", options: ["تويوتا", "نيسان"], required: false },
];

test("normalizes all supported custom field values and preserves older extra values", () => {
  const saved = normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], {
    plate: "ب ح 4521",
    fault: "عطل في الفرامل",
    model: "2026",
    serviceDate: "2026-11-29",
    warranty: true,
    make: "تويوتا",
    legacy: "keep-me",
  });
  assert.equal(saved.plate, "ب ح 4521");
  assert.equal(saved.model, "2026");
  assert.equal(saved.warranty, "true");
  assert.equal(saved.make, "تويوتا");
  assert.equal(saved.legacy, "keep-me");
});

test("rejects required values missing from a document", () => {
  assert.throws(
    () => normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], { model: "2026" }),
    /رقم اللوحة.*مطلوب/,
  );
});

test("validates number, date, checkbox and selection field values", () => {
  assert.throws(() => normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], { plate: "1", model: "abc" }), /أدخل رقمًا صحيحًا/);
  assert.throws(() => normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], { plate: "1", serviceDate: "2026-02-30" }), /أدخل تاريخًا صحيحًا/);
  assert.throws(() => normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], { plate: "1", warranty: "yes" }), /مربع التحديد/);
  assert.throws(() => normalizeCustomFieldValues(definitions, ["فواتير المبيعات"], { plate: "1", make: "هوندا" }), /قيمة صحيحة/);
});

test("does not apply definitions belonging to a different entity", () => {
  const values = normalizeCustomFieldValues(definitions, ["المنتجات"], {});
  assert.deepEqual(values, {});
  assert.deepEqual(customFieldDefinitionsFor(definitions, ["فواتير المبيعات"]).map((field) => field.id), definitions.map((field) => field.id));
});

test("requires an obligatory checkbox to be checked", () => {
  assert.throws(
    () => normalizeCustomFieldValues(definitions.map((field) => field.id === "warranty" ? { ...field, required: true } : field), ["فواتير المبيعات"], { plate: "ب ح 4521", warranty: "false" }),
    /تحت الضمان.*مطلوب/,
  );
});

test("resolves template variables and suppresses empty conditional sections", () => {
  const output = resolveCustomFieldTemplate(
    "Plate: {{invoice.custom_fields.fne4e33}}\n{{#if invoice.custom_fields.f83b3nx}}Fault: {{invoice.custom_fields.f83b3nx}}{{/if}}\n{{#if invoice.custom_fields.fmuwhiu}}Model: {{invoice.custom_fields.fmuwhiu}}{{/if}}",
    { plate: "ب ح 4521", fault: "عطل في الفرامل", model: "" },
    definitions,
  );
  assert.equal(output, "Plate: ب ح 4521\nFault: عطل في الفرامل\n");
});

test("hides conditional template sections when checkbox values are false", () => {
  const output = resolveCustomFieldTemplate(
    "{{#if invoice.custom_fields.fcxmzdw}}In warranty{{/if}}",
    { warranty: "false" },
    definitions,
  );
  assert.equal(output, "");
});
