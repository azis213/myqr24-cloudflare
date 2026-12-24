import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { ApiError } from "../../../../api/client";
import { patchTag } from "../../../../api/tags";
import type { TagContext } from "../TagLayout";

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
    </section>
  );
}
