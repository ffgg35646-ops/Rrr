"use client";

import type { CSSProperties, ChangeEvent } from "react";
import type { CustomFieldDefinition, CustomFieldPosition, CustomFieldValues } from "@/lib/custom-fields";

type Props = {
  fields: CustomFieldDefinition[];
  value?: CustomFieldValues;
  onChange: (next: CustomFieldValues) => void;
  position?: CustomFieldPosition;
  className?: string;
};

const labelStyle: CSSProperties = { display: "grid", gap: 6, minWidth: 0 };
const inputStyle: CSSProperties = {
  width: "100%", minWidth: 0, boxSizing: "border-box", padding: "9px 10px",
  border: "1px solid var(--erp-line, #d7deea)", borderRadius: 8,
  background: "var(--erp-input-bg, #fff)", color: "var(--erp-text, #253047)", font: "inherit"
};

export default function CustomFieldsEditor({ fields, value = {}, onChange, position, className }: Props) {
  const visible = fields.filter((field) => !position || (field.position || "end") === position);
  if (!visible.length) return null;
  const update = (id: string, nextValue: string) => onChange({ ...value, [id]: nextValue });
  return <div className={className || "erp-form-grid"} data-custom-fields>
    {visible.map((field) => {
      const fieldValue = String(value[field.id] ?? "");
      const common = {
        id: "custom-field-" + field.id,
        name: "custom-field-" + field.id,
        required: Boolean(field.required),
        value: fieldValue,
        onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => update(field.id, event.target.value),
        style: inputStyle,
        "aria-label": field.name
      };
      return field.type === "مربع تحديد"
        ? <label key={field.id} style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
            <input id={common.id} type="checkbox" required={Boolean(field.required)} checked={fieldValue === "true"} onChange={(event) => update(field.id, event.target.checked ? "true" : "false")} />
            <span>{field.name}{field.required ? " *" : ""}</span>
          </label>
        : <label key={field.id} style={labelStyle} htmlFor={common.id}>
            <span style={{ fontWeight: 600 }}>{field.name}{field.required ? " *" : ""}</span>
            {field.type === "نص طويل"
              ? <textarea {...common} rows={3} />
              : field.type === "قائمة اختيار"
                ? <select {...common}>
                    <option value="">اختر {field.name}</option>
                    {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                : <input {...common} type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} />}
          </label>;
    })}
  </div>;
}
