import type { TagType } from "../../../api/types";
import { fieldsForArt, type DetailField, type DetailFieldName, type DraftFields } from "./artFields";

/**
 * Detailformular des Assistenten (Umsetzungsplan T5).
 *
 * Rein darstellend: Werte und Fehler kommen von außen, damit das Markup ohne
 * Effekte getestet werden kann. Felder je Art kommen aus `fieldsForArt`.
 */

export interface DetailsFieldsProps {
  tagType: TagType;
  fields: DraftFields;
  errors: Partial<Record<DetailFieldName, string>>;
  onChange: (name: DetailFieldName, value: string | boolean) => void;
}

function valueOf(fields: DraftFields, name: DetailFieldName): string | boolean {
  return name === "guestbook" ? fields.guestbook : (fields[name] as string);
}

function renderField(field: DetailField, props: DetailsFieldsProps) {
  const value = valueOf(props.fields, field.name);
  const error = props.errors[field.name];
  const id = `field-${field.name}`;
  const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined;

  if (field.type === "checkbox") {
    return (
      <div className="wizard-field wizard-field--check" key={field.name}>
        <label htmlFor={id}>
          <input
            checked={value === true}
            id={id}
            onChange={(event) => props.onChange(field.name, event.target.checked)}
            type="checkbox"
          />
          {field.label}
        </label>
        {field.help && (
          <p className="wizard-help" id={`${id}-help`}>
            {field.help}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="wizard-field" key={field.name}>
      <label htmlFor={id}>
        {field.label}
        {field.required && <span aria-hidden="true"> *</span>}
      </label>
      {field.type === "select" ? (
        <select
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          id={id}
          onChange={(event) => props.onChange(field.name, event.target.value)}
          value={String(value)}
        >
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.type === "textarea" ? (
        <textarea
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          id={id}
          maxLength={field.maxLength}
          onChange={(event) => props.onChange(field.name, event.target.value)}
          placeholder={field.placeholder}
          rows={3}
          value={String(value)}
        />
      ) : (
        <input
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          id={id}
          maxLength={field.maxLength}
          onChange={(event) => props.onChange(field.name, event.target.value)}
          placeholder={field.placeholder}
          type={field.type === "date" ? "date" : field.type === "url" ? "url" : "text"}
          value={String(value)}
        />
      )}
      {field.help && (
        <p className="wizard-help" id={`${id}-help`}>
          {field.help}
        </p>
      )}
      {error && (
        <p className="wizard-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function DetailsFields({ tagType, fields, errors, onChange }: DetailsFieldsProps) {
  return (
    <div className="wizard-fields">
      {fieldsForArt(tagType).map((field) => renderField(field, { tagType, fields, errors, onChange }))}
    </div>
  );
}
