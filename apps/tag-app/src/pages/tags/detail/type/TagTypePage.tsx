import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { ApiError } from "../../../../api/client";
import { fetchTagAccount, patchTag, resetTagType, setTagType } from "../../../../api/tags";
import type { TagDetail, TagType } from "../../../../api/types";
import { ART_DEFINITIONS, fieldsForArt } from "../../new/artFields";
import { tagTypeLabel } from "../../tagTypeLabels";
import type { TagContext } from "../TagLayout";
import "../../../../styles/wizard.css";

/**
 * TAG-Typ und typspezifische Details.
 *
 * `tag_type IS NULL` = „undefiniert“: hier wird ein Typ gewaehlt und ueber
 * `PUT /api/v1/tags/{id}/type` gesetzt. Ist ein Typ gesetzt, lassen sich die
 * Felder des Typs pflegen; ein Typ-Wechsel ist nur ueber den Reset
 * (`POST /type/reset`, loescht Inhalte/Dateien) moeglich.
 */
function initialValues(detail: TagDetail): Record<string, string> {
  const values: Record<string, string> = {
    name: detail.displayName,
    subtitle: detail.subtitle ?? "",
  };
  for (const [key, value] of Object.entries(detail.details ?? {})) {
    if (typeof value === "string") values[key] = value;
    else if (typeof value === "boolean") values[key] = value ? "true" : "false";
  }
  return values;
}

export function TagTypePage() {
  const { detail } = useOutletContext<TagContext>();
  const [selected, setSelected] = useState<TagType | null>(detail.tagType);
  const [account, setAccount] = useState<{ plan: string; staging?: boolean }>();
  useEffect(() => {
    void fetchTagAccount().then(setAccount).catch(() => undefined);
  }, []);
  const accountLabel = account?.staging ? "Premium (Staging)" : account?.plan === "premium" ? "Premium" : "Free";
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(detail));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const fields = detail.tagType ? fieldsForArt(detail.tagType) : [];

  function update(name: string, value: string) {
    setValues((previous) => ({ ...previous, [name]: value }));
  }

  async function saveType() {
    if (!selected) return;
    setBusy(true);
    setError(undefined);
    try {
      await setTagType(detail.tagId, selected);
      window.location.assign(`/accounts/tags/${detail.tagId}/type`);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Der TAG-Typ konnte nicht gesetzt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const details: Record<string, unknown> = {};
      for (const field of fields) {
        if (field.name === "name" || field.name === "subtitle") continue;
        if (field.type === "checkbox") details[field.name] = values[field.name] === "true";
        else if (values[field.name]) details[field.name] = values[field.name];
      }
      await patchTag(detail.tagId, {
        displayName: values.name,
        subtitle: values.subtitle,
        details,
      });
      setMessage("Gespeichert.");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!window.confirm("Alle Inhalte und Dateien dieses TAGs werden geloescht. Fortfahren?")) return;
    setBusy(true);
    setError(undefined);
    try {
      await resetTagType(detail.tagId);
      window.location.assign(`/accounts/tags/${detail.tagId}/type`);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Zuruecksetzen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  if (!detail.tagType) {
    return (
      <section className="detail-section">
        <h2>TAG-Typ waehlen</h2>
        <p className="admin-note">Account: <strong>{accountLabel}</strong></p>
        <p className="admin-note">
          Dieser TAG ist <strong>undefiniert</strong>. Waehle einen Typ; danach kannst du die Details ausfuellen.
        </p>
        <div aria-label="TAG-Typ" className="wizard-art-grid" role="radiogroup">
          {ART_DEFINITIONS.map((definition) => (
            <button
              aria-checked={selected === definition.id}
              className={selected === definition.id ? "wizard-art is-selected" : "wizard-art"}
              key={definition.id}
              onClick={() => setSelected(definition.id)}
              role="radio"
              type="button"
            >
              <span aria-hidden="true" className="wizard-art-icon">{definition.icon}</span>
              <strong>{definition.label}</strong>
              <span>{definition.subtitle}</span>
            </button>
          ))}
        </div>
        <p>
          <button className="button button-primary" disabled={!selected || busy} onClick={() => void saveType()} type="button">
            {busy ? "Speichern …" : "Typ speichern"}
          </button>
        </p>
        {error && <p className="error-text" role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section className="detail-section">
      <h2>{tagTypeLabel(detail.tagType)} · Details</h2>
      <p className="admin-note">Account: <strong>{accountLabel}</strong></p>
      <p className="admin-note">Diese Felder gehoeren zum TAG-Typ „{tagTypeLabel(detail.tagType)}“.</p>

      <form onSubmit={saveDetails}>
        {fields.map((field) => (
          <label key={field.name}>
            {field.label}
            {field.type === "select" ? (
              <select
                onChange={(event) => update(field.name, event.target.value)}
                required={field.required}
                value={values[field.name] ?? ""}
              >
                <option value="">Bitte waehlen</option>
                {(field.options ?? []).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : field.type === "checkbox" ? (
              <input
                checked={values[field.name] === "true"}
                onChange={(event) => update(field.name, event.target.checked ? "true" : "false")}
                type="checkbox"
              />
            ) : field.type === "textarea" ? (
              <textarea
                maxLength={field.maxLength}
                onChange={(event) => update(field.name, event.target.value)}
                placeholder={field.placeholder}
                required={field.required}
                rows={5}
                value={values[field.name] ?? ""}
              />
            ) : (
              <input
                maxLength={field.maxLength}
                onChange={(event) => update(field.name, event.target.value)}
                placeholder={field.placeholder}
                required={field.required}
                type={field.type === "date" ? "date" : field.type === "url" ? "url" : "text"}
                value={values[field.name] ?? ""}
              />
            )}
            {field.help && <span className="hint">{field.help}</span>}
          </label>
        ))}
        <p>
          <button className="button button-primary" disabled={busy} type="submit">
            {busy ? "Speichern …" : "Speichern"}
          </button>
        </p>
        {message && <p role="status">{message}</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
      </form>

      <h3>Typ aendern</h3>
      <p className="admin-note">
        Ein Typ-Wechsel ist nur ueber <strong>undefiniert</strong> moeglich. Dabei werden alle Inhalte und Dateien
        dieses TAGs geloescht; Besitz und Tarif bleiben erhalten.
      </p>
      <button className="button button-secondary" disabled={busy} onClick={() => void reset()} type="button">
        Auf undefiniert zuruecksetzen
      </button>
    </section>
  );
}
