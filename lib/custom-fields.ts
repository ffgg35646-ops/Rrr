export type CustomFieldPosition = "beforeLines" | "afterLines" | "end";
export type CustomFieldDefinition = {
  id: string;
  key?: string;
  group?: string;
  name: string;
  entity: string;
  type: string;
  required?: boolean;
  position?: CustomFieldPosition;
  options?: string[];
};

export type CustomFieldValues = Record<string, string>;

export function normalizeCustomFieldValues(
  definitions: CustomFieldDefinition[],
  entities: string[],
  values: Record<string, unknown> | undefined,
): CustomFieldValues {
  const source = values && typeof values === "object" && !Array.isArray(values) ? values : {};
  const next: CustomFieldValues = Object.fromEntries(
    Object.entries(source).filter(([key, value]) => key.trim() && typeof value === "string").map(([key, value]) => [key, String(value).slice(0, 2000)])
  );
  const selected = definitions.filter((field) => entities.includes(field.entity));
  for (const field of selected) {
    const id = String(field.id || "").trim();
    if (!id) throw new Error("تعريف أحد الحقول الإضافية لا يحتوي على معرف.");
    const raw = source[id] ?? (field.key ? source[field.key] : undefined) ?? "";
    const value = typeof raw === "boolean" ? (raw ? "true" : "false") : String(raw ?? "").trim();
    if (field.required && (!value || (field.type === "مربع تحديد" && value !== "true"))) {
      throw new Error("الحقل الإضافي «" + field.name + "» مطلوب.");
    }
    if (!value) {
      next[id] = "";
      continue;
    }
    if (field.type === "رقم" && !Number.isFinite(Number(value))) {
      throw new Error("أدخل رقمًا صحيحًا في الحقل الإضافي «" + field.name + "».");
    }
    if (field.type === "تاريخ") {
      const parsed = Date.parse(value + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) {
        throw new Error("أدخل تاريخًا صحيحًا في الحقل الإضافي «" + field.name + "».");
      }
    }
    if (field.type === "بريد إلكتروني" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw new Error("أدخل بريدًا إلكترونيًا صحيحًا في الحقل الإضافي «" + field.name + "».");
    }
    if (field.type === "مربع تحديد" && !["true", "false"].includes(value)) {
      throw new Error("قيمة مربع التحديد غير صحيحة للحقل «" + field.name + "».");
    }
    if (field.type === "قائمة اختيار" && !(field.options || []).includes(value)) {
      throw new Error("اختر قيمة صحيحة للحقل «" + field.name + "».");
    }
    next[id] = value.slice(0, 2000);
  }
  return next;
}

export function resolveCustomFieldTemplate(
  template: string,
  values: Record<string, string> | undefined,
  definitions: CustomFieldDefinition[],
): string {
  const customValues = values || {};
  const resolve = (key: string) => {
    const field = definitions.find((entry) => entry.key === key || entry.id === key);
    return String(customValues[field?.id || key] ?? (field?.key ? customValues[field.key] : "") ?? "");
  };
  const conditional = String(template || "").replace(
    /\{\{#if\s+invoice\.custom_fields\.([a-z0-9_-]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/gi,
    (_match, key: string, body: string) => {
      const value = resolve(key).trim();
      const field = definitions.find((entry) => entry.key === key || entry.id === key);
      const hasValue = field?.type === "مربع تحديد" ? value.toLowerCase() === "true" : Boolean(value);
      return hasValue ? body : "";
    },
  );
  return conditional.replace(/\{\{invoice\.custom_fields\.([a-z0-9_-]+)\}\}/gi, (_match, key: string) => resolve(key));
}

export function customFieldDefinitionsFor(
  definitions: CustomFieldDefinition[],
  entities: string[],
): CustomFieldDefinition[] {
  return definitions.filter((field) => entities.includes(field.entity));
}
