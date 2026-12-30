import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../../../api/client";
import { createTag as apiCreateTag, type ClaimTagResponse, type CreateTagResponse } from "../../../api/tags";
import type { TagType } from "../../../api/types";
import { ART_DEFINITIONS } from "./artFields";
import { ClaimTagForm } from "./ClaimTagForm";
import "../../../styles/wizard.css";

/**
 * Einstieg „TAG hinzufügen" (Spezifikation §5.6, §6.1–§6.3).
 *
 * Vier Wege, ein Ziel: Claim per PIN, Kennung, Scan und **Anlegen**. Das
 * Anlegen ist seit T22 **ein Schritt** ohne Assistenten: Der Server wählt die
 * Ausgabe-Range, zieht den Zähler, verschlüsselt die ID und übernimmt Starttyp,
 * Initialtext und Tarif. Der Client sendet höchstens einen Namen.
 */

type Mode = "menu" | "claim" | "id" | "create";

export interface AddTagPageProps {
  /** Nur für Tests: Claim ohne Netzwerk. */
  claim?: (tagId: string, pin: string) => Promise<ClaimTagResponse>;
  /** Nur für Tests: Anlegen ohne Netzwerk. */
  create?: (input: { name?: string }) => Promise<CreateTagResponse>;
}

export function AddTagPage({ claim, create = apiCreateTag }: AddTagPageProps) {
  const [params] = useSearchParams();
  const initialClaim = params.get("claim") ?? "";
  const [mode, setMode] = useState<Mode>(initialClaim ? "claim" : "menu");
  const navigate = useNavigate();

  if (mode === "claim" || mode === "id") {
    return (
      <ClaimTagForm
        claim={claim}
        initialTagId={mode === "claim" ? initialClaim : undefined}
        onCancel={() => setMode("menu")}
        variant={mode === "claim" ? "claim" : "add"}
      />
    );
  }

  if (mode === "create") {
    return <CreateTagSection create={create} onCancel={() => setMode("menu")} />;
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">TAG hinzufügen</p>
      <h1>Wie möchtest du das TAG hinzufügen?</h1>
      <div className="wizard-art-grid">
        <button className="wizard-art" onClick={() => setMode("claim")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            🔑
          </span>
          <strong>Claim per PIN</strong>
          <span>Vorproduzierter TAG mit Claim-PIN</span>
        </button>
        <button className="wizard-art" onClick={() => setMode("id")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            ⌨️
          </span>
          <strong>TAG per Kennung</strong>
          <span>Kennung eingeben und übernehmen</span>
        </button>
        <button className="wizard-art" onClick={() => navigate("/scanner")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            📷
          </span>
          <strong>TAG scannen</strong>
          <span>Kamera öffnen und TAG scannen</span>
        </button>
        <button className="wizard-art" onClick={() => setMode("create")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            ✨
          </span>
          <strong>TAG anlegen</strong>
          <span>Ein Schritt – Typ und Startseite kommen aus der Range</span>
        </button>
      </div>
      <p className="admin-note">
        Alle Wege landen in deinem Konto. Ein TAG, der dir bereits gehört, wird nicht erneut übernommen.
      </p>
    </section>
  );
}

/** Anlegen in einem Schritt: Name, TAG-Typ, fertig (Spezifikation 1.28, §6.1). */
export function CreateTagSection({
  create,
  onCancel,
  initialType = "event",
}: {
  create: (input: { name?: string; tagType?: TagType }) => Promise<CreateTagResponse>;
  onCancel: () => void;
  initialType?: TagType;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [tagType, setTagType] = useState<TagType>(initialType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(undefined);
    try {
      const result = await create({ tagType, ...(name.trim() ? { name: name.trim() } : {}) });
      navigate("/accounts/tags", { replace: true, state: { createdTagId: result.tagId } });
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Der TAG konnte nicht angelegt werden.");
      setBusy(false);
    }
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">TAG anlegen</p>
      <h1>Neues TAG</h1>
      <p className="admin-note">
        Typ und Name genügen. ID, Startseite und Tarif setzt der Server: Die ID kommt aus dem
        Nummernvorrat der Range, der Tarif aus deinem Konto. Details änderst du später in den
        Einstellungen.
      </p>

      <form onSubmit={submit}>
        <label htmlFor="new-tag-name">Name (optional)</label>
        <input
          autoComplete="off"
          id="new-tag-name"
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          placeholder="z. B. Sylvester 2026"
          value={name}
        />

        <p className="field-label" id="new-tag-type-label">TAG-Typ</p>
        <div aria-labelledby="new-tag-type-label" className="wizard-art-grid" role="radiogroup">
          {ART_DEFINITIONS.map((definition) => (
            <button
              aria-checked={tagType === definition.id}
              className={tagType === definition.id ? "wizard-art is-selected" : "wizard-art"}
              key={definition.id}
              onClick={() => setTagType(definition.id)}
              role="radio"
              type="button"
            >
              <span aria-hidden="true" className="wizard-art-icon">{definition.icon}</span>
              <strong>{definition.label}</strong>
              <span>{definition.subtitle}</span>
            </button>
          ))}
        </div>

        <p className="hint">Free-Tarif: bis zu 3 eigene TAGs – mehr über TAG-Pakete.</p>

        <p>
          <button className="button button-primary" disabled={busy} type="submit">
            {busy ? "Wird angelegt …" : "TAG erstellen"}
          </button>
          <button className="button button-secondary" disabled={busy} onClick={onCancel} type="button">
            Abbrechen
          </button>
        </p>

        {error && <p className="error-text" role="alert">{error}</p>}
      </form>
    </section>
  );
}
