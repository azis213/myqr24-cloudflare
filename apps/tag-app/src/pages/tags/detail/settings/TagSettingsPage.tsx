import { useEffect, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { fetchTagAccess, type TagAccessConfig } from "../../../../api/access";
import { ApiError } from "../../../../api/client";
import { deleteTag, patchTag, setTagStatus, setTagType } from "../../../../api/tags";
import type { TagType } from "../../../../api/types";
import { ART_DEFINITIONS } from "../../new/artFields";
import type { TagContext } from "../TagLayout";
import "../../../../styles/wizard.css";

/**
 * TAG-Einstellungen – der **einzige** Ort, an dem Daten des TAGs geändert
 * werden (Spezifikation §7.5).
 *
 * Blöcke von oben nach unten:
 *
 * 1. **Profil** – einziges Formular mit `Speichern`/`Verwerfen`; bei
 *    ungespeicherten Änderungen greift der Verlassen-Dialog (§7.6).
 * 2. **Weiterleitung / TAG-Text** – `tag_text` je `render_type`.
 * 3. **TAG-Typ** (`#typ`) – fünf Karten, Wechsel mit Reset in einem Vorgang.
 * 4. **Betrieb** (`#betrieb`) – aktiv/inaktiv, Sofort-Aktion ohne Datenverlust.
 * 5. **Zugang** (`#zugang`) – Status der Gäste-PIN; verwaltet wird sie im
 *    Bereich „Zugriff“.
 * 6. **Tarif** (`#tarif`) – Stufe des Kontos, Verlängern über `/tarife`.
 * 7. **Gefahrenzone** (`#gefahrenzone`) – Löschen.
 */
export function TagSettingsPage() {
  const { detail } = useOutletContext<TagContext>();
  const tagTextState = useState(detail.tagText ?? "");

  const [tagText, setTagText] = tagTextState;
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  const [displayName, setDisplayName] = useState(detail.displayName ?? "");
  const [subtitle, setSubtitle] = useState(detail.subtitle ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string>();
  const [profileError, setProfileError] = useState<string>();
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);

  const [statusBusy, setStatusBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>();
  const [statusError, setStatusError] = useState<string>();

  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();

  const [access, setAccess] = useState<TagAccessConfig | null>(null);

  const [selectedType, setSelectedType] = useState<TagType>(detail.tagType ?? "text");
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeMessage, setTypeMessage] = useState<string>();
  const [typeError, setTypeError] = useState<string>();

  const isRedirect = detail.tagType === "redirect";
  const isText = detail.tagType === "text";
  const isPaused = detail.status === "deactivated";
  const profileDirty =
    displayName.trim() !== (detail.displayName ?? "").trim()
    || subtitle.trim() !== (detail.subtitle ?? "").trim();

  /** Gäste-PIN-Status für den Block `#zugang` (Verwaltung bleibt im Bereich „Zugriff“). */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const config = await fetchTagAccess(detail.tagId);
        if (!cancelled) setAccess(config);
      } catch {
        if (!cancelled) setAccess(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail.tagId]);

  /** Ungespeicherte Profiländerungen: Browser-Neuladen/Schließen abfangen. */
  useEffect(() => {
    if (!profileDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [profileDirty]);

  /**
   * Verlassen-Dialog (§7.6) für Links innerhalb der App: Der erste Klick wird
   * abgefangen, der Dialog bietet Speichern, Verwerfen und Bleiben an.
   */
  useEffect(() => {
    if (!profileDirty || leaveTarget) return;
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href") ?? "";
      if (!href || href.startsWith("http") || href.startsWith("#")) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTarget(href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [profileDirty, leaveTarget]);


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

  /** Profil speichern (Formular und „Speichern und verlassen“ teilen sich das). */
  async function persistProfile(): Promise<boolean> {
    setProfileSaving(true);
    setProfileMessage(undefined);
    setProfileError(undefined);
    try {
      const updated = await patchTag(detail.tagId, { displayName, subtitle });
      setDisplayName(updated.displayName ?? "");
      setSubtitle(updated.subtitle ?? "");
      setProfileMessage("Profil gespeichert.");
      return true;
    } catch (reason) {
      setProfileError(
        reason instanceof ApiError ? reason.message : "Das Profil konnte nicht gespeichert werden.",
      );
      return false;
    } finally {
      setProfileSaving(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistProfile();
  }

  function resetProfile() {
    setDisplayName(detail.displayName ?? "");
    setSubtitle(detail.subtitle ?? "");
    setProfileMessage(undefined);
    setProfileError(undefined);
  }

  /** Verlassen-Dialog: Weg 1 – speichern, dann navigieren. */
  async function saveAndLeave() {
    const target = leaveTarget;
    if (!target) return;
    if (await persistProfile()) window.location.assign(target);
  }

  /** Verlassen-Dialog: Weg 2 – verwerfen, dann navigieren. */
  function discardAndLeave() {
    const target = leaveTarget;
    resetProfile();
    setLeaveTarget(null);
    if (target) window.location.assign(target);
  }

  /** Sofort-Aktion „Betrieb“: aktiv ↔ inaktiv, ohne Datenverlust. */
  async function toggleStatus() {
    const next = isPaused ? "active" : "deactivated";
    const question = isPaused
      ? "TAG wieder einschalten? Der Scan funktioniert danach wieder."
      : "TAG pausieren? Der Scan antwortet danach neutral; Inhalte, Besitz und Tarif bleiben erhalten.";
    if (!window.confirm(question)) return;

    setStatusBusy(true);
    setStatusMessage(undefined);
    setStatusError(undefined);
    try {
      await setTagStatus(detail.tagId, next);
      window.location.reload();
    } catch (reason) {
      setStatusError(
        reason instanceof ApiError ? reason.message : "Der Betriebszustand konnte nicht geändert werden.",
      );
      setStatusBusy(false);
    }
  }

  /** Gefahrenzone: TAG löschen (API erlaubt es sofort nur für `draft`). */
  async function removeTag() {
    if (!window.confirm("TAG endgültig löschen? Das kann nicht rückgängig gemacht werden.")) return;

    setDeleteBusy(true);
    setDeleteError(undefined);
    try {
      await deleteTag(detail.tagId);
      window.location.assign("/accounts/tags");
    } catch (reason) {
      setDeleteError(reason instanceof ApiError ? reason.message : "Das TAG konnte nicht gelöscht werden.");
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <section className="detail-section" id="profil">
        <h2>Profil</h2>
        <p className="admin-note">Name und Untertitel erscheinen in „Meine Tags“ und im TAG-Kopf.</p>

        <form onSubmit={saveProfile}>
          <label htmlFor="profile-name">Name</label>
          <input
            id="profile-name"
            maxLength={60}
            minLength={3}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            value={displayName}
          />

          <label htmlFor="profile-subtitle">Untertitel</label>
          <input
            id="profile-subtitle"
            maxLength={80}
            onChange={(event) => setSubtitle(event.target.value)}
            value={subtitle}
          />

          <p className="hint">{profileDirty ? "Ungespeicherte Änderungen." : "Keine Änderungen."}</p>

          <p>
            <button className="button button-primary" disabled={profileSaving || !profileDirty} type="submit">
              {profileSaving ? "Speichern …" : "Speichern"}
            </button>
            <button
              className="button button-secondary"
              disabled={profileSaving || !profileDirty}
              onClick={resetProfile}
              type="button"
            >
              Verwerfen
            </button>
          </p>

          {profileMessage && <p role="status">{profileMessage}</p>}
          {profileError && <p className="error-text" role="alert">{profileError}</p>}
        </form>
      </section>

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

      <section className="detail-section" id="betrieb">
        <h2>Betrieb</h2>
        <p className="admin-note">
          Pausieren schaltet den Scan stumm, ohne Inhalte, Besitz oder Tarif zu ändern. Gesperrte,
          abgelaufene oder noch unbezahlte TAGs lassen sich hier nicht umschalten.
        </p>
        <p>
          <strong>{isPaused ? "pausiert" : "aktiv"}</strong>
          {" · "}
          <button
            className="button button-secondary"
            disabled={statusBusy}
            onClick={() => void toggleStatus()}
            type="button"
          >
            {statusBusy ? "Ändern …" : isPaused ? "Wieder einschalten" : "Pausieren"}
          </button>
        </p>
        {statusMessage && <p role="status">{statusMessage}</p>}
        {statusError && <p className="error-text" role="alert">{statusError}</p>}
      </section>

      <section className="detail-section" id="zugang">
        <h2>Zugang</h2>
        <p className="admin-note">
          Die Gäste-PIN schützt den Inhalt vor fremden Blicken. Gesetzt und geändert wird sie im
          Bereich „Zugriff“ – dort wird auch die Sitzungsdauer bestimmt.
        </p>
        <p>
          {access === null
            ? "Status derzeit nicht abrufbar."
            : access.pinConfigured
              ? "Gäste-PIN ist gesetzt – Gäste müssen sie einmal je Sitzung eingeben."
              : "Keine Gäste-PIN – der Inhalt ist für jeden mit dem TAG sichtbar."}
        </p>
        <p>
          <a className="button button-secondary" href={`/accounts/tags/${detail.tagId}/access#pin`}>
            Zugang verwalten
          </a>
        </p>
      </section>

      <section className="detail-section" id="tarif">
        <h2>Tarif</h2>
        <p className="admin-note">
          Die Stufe hängt am Konto, nicht am TAG. Verlängern und Wechseln laufen über die Tarifseite.
        </p>
        <p>
          <strong>{detail.tier}</strong>
          {detail.validUntil ? ` · gültig bis ${detail.validUntil.slice(0, 10)}` : ""}
        </p>
        <p>
          <a className="button button-secondary" href="/tarife">Tarife ansehen</a>
        </p>
      </section>

      <section className="detail-section" id="gefahrenzone">
        <h2>Gefahrenzone</h2>
        <p className="admin-note">
          Löschen entfernt den TAG endgültig. Sofort möglich ist es nur für TAGs mit offener Zahlung;
          sonst lehnt die API es ab.
        </p>
        <p>
          <button
            className="button button-danger"
            disabled={deleteBusy}
            onClick={() => void removeTag()}
            type="button"
          >
            {deleteBusy ? "Löschen …" : "TAG löschen"}
          </button>
        </p>
        {deleteError && <p className="error-text" role="alert">{deleteError}</p>}
      </section>

      {leaveTarget && (
        <div aria-labelledby="leave-title" aria-modal="true" className="detail-leave-dialog" role="dialog">
          <h2 id="leave-title">Ungespeicherte Änderungen</h2>
          <p>Im Profil gibt es ungespeicherte Änderungen. Was soll passieren?</p>
          <p>
            <button className="button button-primary" onClick={() => void saveAndLeave()} type="button">
              Speichern und verlassen
            </button>
            <button className="button button-secondary" onClick={discardAndLeave} type="button">
              Verwerfen und verlassen
            </button>
            <button className="button button-secondary" onClick={() => setLeaveTarget(null)} type="button">
              Bleiben
            </button>
          </p>
        </div>
      )}
    </>
  );
}
