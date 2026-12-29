import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { ApiError } from "../../../../api/client";
import { patchTag, setTagType } from "../../../../api/tags";
import type { TagType } from "../../../../api/types";
import { ART_DEFINITIONS } from "../../new/artFields";
import type { TagContext } from "../TagLayout";
import "../../../../styles/wizard.css";

/**
 * TAG-Einstellungen: Weiterleitung (redirect) oder Text (text).
 *
 * Der Server entscheidet ueber die Darstellung (`render_type`); hier wird nur
 * `tag_text` geaendert. Bei `redirect` sind HTTPS-Adressen und die interne
 * Info-Seite erlaubt, bei `text` 1–2048 Zeichen.
 */
export function TagSettingsPage() {
  const { detail } = useOutletContext<TagContext>();
  const [tagText, setTagText] = useState(detail.tagText ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [selectedType, setSelectedType] = useState<TagType>(detail.tagType ?? "text");
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeMessage, setTypeMessage] = useState<string>();
  const [typeError, setTypeError] = useState<string>();
  const isRedirect = detail.tagType === "redirect";
  const isText = detail.tagType === "text";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(undefined);
    setError(undefined);
    try {
      const updated = await patchTag(detail.tagId, { tagText });
      setTagText(updated.tagText ?? "");
      setMessage("Gespeichert.");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  function restoreDefault() {
    setTagText(`${window.location.origin}/info/${detail.tagId}`);
  }

  /**
   * Typwahl als Sofort-Aktion (7.5, Block 2): Kein Zwischenschritt „undefiniert“.
   * Ein Wechsel loescht Inhalte/Dateien und wird deshalb bestaetigt; die API
   * bekommt `reset: true` und setzt Reset + neuen Typ in einem Vorgang.
   */
  async function saveType() {
    if (detail.tagType === selectedType) {
      setTypeMessage("Dieser Typ ist bereits gesetzt.");
      return;
    }
    const isChange = detail.tagType !== null;
    if (
      isChange
      && !window.confirm("Beim Typwechsel werden alle Inhalte und Dateien dieses TAGs gelöscht. Fortfahren?")
    ) {
      return;
    }

    setTypeBusy(true);
    setTypeMessage(undefined);
    setTypeError(undefined);
    try {
      await setTagType(detail.tagId, selectedType, { reset: isChange });
      window.location.assign(`/accounts/tags/${detail.tagId}/settings#typ`);
    } catch (reason) {
      setTypeError(reason instanceof ApiError ? reason.message : "Der TAG-Typ konnte nicht gespeichert werden.");
    } finally {
      setTypeBusy(false);
    }
  }

  return (
    <section className="detail-section">
      <h2>{isRedirect ? "Weiterleitung" : "TAG-Text"}</h2>
      <p className="admin-note">
        {isRedirect
          ? "Der Scan leitet auf diese Adresse weiter. Erlaubt sind HTTPS-Adressen und die interne Info-Seite."
          : "Dieser Text erscheint beim Scan des TAGs."}
      </p>

      <form onSubmit={save}>
        <label htmlFor="tag-text">{isRedirect ? "Ziel-Adresse" : "Text"}</label>
        {isRedirect ? (
          <>
            <input
              autoComplete="url"
              id="tag-text"
              onChange={(event) => setTagText(event.target.value)}
              placeholder="https://example.com/"
              type="url"
              value={tagText}
            />
            <p>
              <button className="button button-secondary" onClick={restoreDefault} type="button">
                Standardseite wiederherstellen
              </button>
            </p>
          </>
        ) : isText ? (
          <>
            <textarea
              id="tag-text"
              maxLength={2048}
              onChange={(event) => setTagText(event.target.value)}
              rows={6}
              value={tagText}
            />
            <p className="hint">{tagText.length}/2048 Zeichen</p>
          </>
        ) : (
          <p className="hint">
            Inhalte, Veranstaltung und Lost &amp; Found werden ueber die Inhalte-Verwaltung gepflegt.
          </p>
        )}

        <p>
          <button className="button button-primary" disabled={saving} type="submit">
            {saving ? "Speichern …" : "Speichern"}
          </button>
        </p>
        {message && <p role="status">{message}</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
      </form>

      {isRedirect && tagText && (
        <p>
          <a href={tagText} rel="noreferrer" target="_blank">
            Vorschau oeffnen
          </a>
        </p>
      )}

      <section className="detail-section" id="typ">
        <h2>TAG-Typ</h2>
        <p className="admin-note">
          Der Typ bestimmt, was der Scan zeigt und welche Bereiche das TAG hat. Ein Wechsel löscht Inhalte
          und Dateien dieses TAGs; Besitz und Tarif bleiben erhalten.
        </p>
        <div aria-label="TAG-Typ" className="wizard-art-grid" role="radiogroup">
          {ART_DEFINITIONS.map((definition) => (
            <button
              aria-checked={selectedType === definition.id}
              className={selectedType === definition.id ? "wizard-art is-selected" : "wizard-art"}
              key={definition.id}
              onClick={() => setSelectedType(definition.id)}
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
          <button className="button button-primary" disabled={typeBusy} onClick={() => void saveType()} type="button">
            {typeBusy ? "Speichern …" : "Typ speichern"}
          </button>
        </p>
        {typeMessage && <p role="status">{typeMessage}</p>}
        {typeError && <p className="error-text" role="alert">{typeError}</p>}
      </section>
    </section>
  );
}
