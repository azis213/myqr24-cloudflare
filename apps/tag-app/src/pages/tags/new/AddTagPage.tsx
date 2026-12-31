import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../../../api/client";
import {
  createTag as apiCreateTag,
  fetchIssuance as apiFetchIssuance,
  type ClaimTagResponse,
  type CreateTagResponse,
  type IssuanceInfo,
} from "../../../api/tags";
import { tagTypeLabel } from "../tagTypeLabels";
import { ClaimTagForm } from "./ClaimTagForm";
import "../../../styles/wizard.css";

/**
 * Einstieg „TAG hinzufügen" (Spezifikation §5.6, §6).
 *
 * Drei Wege, ein Ziel:
 * 1. **TAG scannen** – Kamera; der Scanner führt in den Claim-Dialog, wenn die
 *    Charge eine Claim-PIN verlangt.
 * 2. **Freies TAG** – zieht die nächste ID aus der Free-Range; TAG-Typ und
 *    Startseite kommen aus der Range (§2.1.2).
 * 3. **TAG per Kennung** – Kennung + Claim-PIN; deckt vorproduzierte TAGs und
 *    TAGs ab, für die der Besitzer eine neue Claim-PIN vergeben hat.
 *
 * Der Claim-Fall (Scan und Kennung) nutzt denselben Service; nur der Weg
 * „Freies TAG" legt serverseitig einen neuen Datensatz an.
 */

type Mode = "menu" | "claim" | "id" | "free";

export interface AddTagPageProps {
  /** Nur für Tests: Claim ohne Netzwerk. */
  claim?: (tagId: string, pin: string) => Promise<ClaimTagResponse>;
  /** Nur für Tests: Anlegen ohne Netzwerk. */
  create?: (input: { name?: string }) => Promise<CreateTagResponse>;
  /** Nur für Tests: Range-Info ohne Netzwerk. */
  issuance?: () => Promise<IssuanceInfo>;
}

export function AddTagPage({ claim, create = apiCreateTag, issuance = apiFetchIssuance }: AddTagPageProps) {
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
        variant={mode === "claim" ? "claim" : "id"}
      />
    );
  }

  if (mode === "free") {
    return <CreateTagSection create={create} issuance={issuance} onCancel={() => setMode("menu")} />;
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">TAG hinzufügen</p>
      <h1>Wie möchtest du das TAG hinzufügen?</h1>
      <div className="wizard-art-grid">
        <button className="wizard-art" onClick={() => navigate("/scanner")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            📷
          </span>
          <strong>TAG scannen</strong>
          <span>Kamera öffnen – die Claim-PIN wird abgefragt, wenn die Charge eine verlangt</span>
        </button>
        <button className="wizard-art" onClick={() => setMode("free")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            ✨
          </span>
          <strong>Freies TAG</strong>
          <span>Neue ID aus der Free-Range; TAG-Typ und Startseite kommen aus der Range</span>
        </button>
        <button className="wizard-art" onClick={() => setMode("id")} type="button">
          <span aria-hidden="true" className="wizard-art-icon">
            🔑
          </span>
          <strong>TAG per Kennung</strong>
          <span>Kennung und Claim-PIN eingeben</span>
        </button>
      </div>
      <p className="admin-note">
        Alle Wege landen in deinem Konto. Ein TAG, der dir bereits gehört, wird nicht erneut übernommen.
      </p>
    </section>
  );
}

/**
 * Freies TAG aus der Free-Range (Spezifikation §6.1–§6.3, §2.1.2).
 *
 * Ein Schritt, keine Typwahl: Die ID kommt aus dem Zähler der Range, der
 * TAG-Typ (und damit der Initialtext) aus `tag_ranges.tag_type`. Der Client
 * sendet höchstens einen Namen. Typ und Details ändert der Owner später in den
 * Einstellungen (`/accounts/tags/{tagId}/settings`).
 */
export interface CreateTagSectionProps {
  create: (input: { name?: string }) => Promise<CreateTagResponse>;
  /** Nur für Tests: Range-Info ohne Netzwerk. */
  issuance?: () => Promise<IssuanceInfo>;
  onCancel: () => void;
}

/** Übersetzt die Fehlercodes aus §6.3 in konkrete Sätze. */
function createFailureMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Der TAG konnte nicht angelegt werden.";
  switch (error.code) {
    case "range_exhausted":
      return "Dieser TAG-Vorrat ist aufgebraucht. Weitere TAGs gibt es über TAG-Pakete.";
    case "codec_unavailable":
      return "Die TAG-ID konnte nicht erzeugt werden. Bitte in einem Moment erneut versuchen.";
    case "issuance_unavailable":
      return "Zurzeit können keine neuen TAGs ausgegeben werden.";
    case "config_invalid":
      return "Die Laufzeit dieses TAG-Typs ist nicht konfiguriert.";
    default:
      return error.message || "Der TAG konnte nicht angelegt werden.";
  }
}

export function CreateTagSection({ create, issuance = apiFetchIssuance, onCancel }: CreateTagSectionProps) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<IssuanceInfo>();

  useEffect(() => {
    let active = true;
    void issuance()
      .then((value) => {
        if (active) setInfo(value);
      })
      .catch(() => {
        /* Ohne Info bleibt der neutrale Hinweis; entscheidend ist der Server. */
      });
    return () => {
      active = false;
    };
  }, [issuance]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(undefined);
    try {
      // Kein `tagType`: Der Starttyp kommt aus der Free-Range (§2.1.2).
      const result = await create(name.trim() ? { name: name.trim() } : {});
      navigate("/accounts/tags", { replace: true, state: { createdTagId: result.tagId } });
    } catch (reason) {
      setError(createFailureMessage(reason));
      setBusy(false);
    }
  }

  const rangeInfo = info && info.available === false
    ? "Zurzeit ist keine freie Range verfügbar."
    : info?.tagType
      ? `Aktuell: ${tagTypeLabel(info.tagType)}${info.freeDays ? ` · ${info.freeDays} Tage Free-Test` : ""}.`
      : undefined;

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">Freies TAG</p>
      <h1>Neues TAG aus der Free-Range</h1>
      <p className="admin-note">
        Die TAG-ID kommt aus dem Nummernvorrat der Free-Range, der TAG-Typ aus der Range.
        {rangeInfo ? ` ${rangeInfo}` : ""} Typ und Details änderst du später in den Einstellungen.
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

        <p className="hint">Free-Tarif: bis zu 3 eigene TAGs – mehr über TAG-Pakete.</p>

        <p>
          <button className="button button-primary" disabled={busy} type="submit">
            {busy ? "Wird angelegt …" : "TAG aus Free-Range anlegen"}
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
