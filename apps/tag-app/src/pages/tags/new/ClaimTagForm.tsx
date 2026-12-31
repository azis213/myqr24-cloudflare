import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../../api/client";
import { claimTag, fetchTag, type ClaimTagResponse } from "../../../api/tags";
import {
  normalizePin,
  normalizeTagId,
  validateClaimInput,
  type ClaimInputErrors,
  type ClaimVariant,
} from "./claimInput";
import "../../../styles/wizard.css";

/**
 * Claim-Formular der Seite „TAG hinzufügen" (Spezifikation § 5.6, § 6).
 *
 * Zwei Einstiege, ein Aufruf: `claim` kommt vom Scan (`?claim=`), `id` ist der
 * Weg „TAG per Kennung". Beide verlangen die Claim-PIN, weil sich nur TAGs aus
 * einer Claim-Range oder TAGs mit neu vergebener Claim-PIN übernehmen lassen.
 * Der Server entscheidet endgültig; Fehlermeldungen bleiben neutral, damit die
 * Oberfläche nichts über Existenz oder Zustand verrät.
 */
export interface ClaimTagFormProps {
  variant: ClaimVariant;
  initialTagId?: string;
  /** Nur für Tests: Claim ohne Netzwerk. */
  claim?: (tagId: string, pin: string) => Promise<ClaimTagResponse>;
  /** Nur für Tests: Vorprüfung „gehört schon zu mir" ohne Netzwerk. */
  lookup?: (tagId: string) => Promise<unknown>;
  onCancel?: () => void;
}

const TEXT = {
  claim: {
    eyebrow: "Claim per PIN",
    title: "TAG übernehmen",
    hint: "Gib die Claim-PIN ein, die auf der Karte oder der Verpackung steht. Nach der Übernahme gehört der TAG deinem Konto.",
    action: "TAG übernehmen",
    pinHint: "Die Claim-PIN steht auf der Karte oder der Verpackung.",
  },
  id: {
    eyebrow: "TAG per Kennung",
    title: "TAG hinzufügen",
    hint: "Gib die Kennung des TAGs und die Claim-PIN ein. Übernehmen lassen sich vorproduzierte TAGs und TAGs, für die der Besitzer eine neue Claim-PIN vergeben hat.",
    action: "TAG-Übernehmen",
    pinHint: "Ohne Claim-PIN lässt sich kein TAG übernehmen.",
  },
} as const;

export function ClaimTagForm({
  variant,
  initialTagId = "",
  claim = claimTag,
  lookup = fetchTag,
  onCancel,
}: ClaimTagFormProps) {
  const navigate = useNavigate();
  const text = TEXT[variant];
  const [tagId, setTagId] = useState(initialTagId);
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<ClaimInputErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field: "tagId" | "pin", value: string) => {
    if (field === "tagId") setTagId(value);
    else setPin(value);
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFailure(null);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedId = normalizeTagId(tagId);
    const normalizedPin = normalizePin(pin);
    const found = validateClaimInput({ tagId: normalizedId, pin: normalizedPin, variant });
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      // Vorprüfung: Gehört der TAG bereits zu diesem Konto, ist kein zweiter
      // Claim nötig. `GET /api/v1/tags/{id}` antwortet für fremde TAGs neutral
      // mit 404 – dann läuft der normale Claim.
      const alreadyOwned = await lookup(normalizedId).then(() => true).catch(() => false);
      if (alreadyOwned) {
        navigate(`/accounts/tags/${encodeURIComponent(normalizedId)}`, { replace: true });
        return;
      }

      const result = await claim(normalizedId, normalizedPin);
      navigate(`/accounts/tags/${encodeURIComponent(result.tagId)}`, { replace: true });
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.status === 401
          ? "Deine Sitzung ist abgelaufen. Bitte melde dich neu an."
          : "Der TAG konnte nicht übernommen werden. Prüfe Kennung und PIN.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">{text.eyebrow}</p>
      <h1>{text.title}</h1>
      <p className="admin-note">{text.hint}</p>
      <form className="wizard-fields" noValidate onSubmit={submit}>
        <div className="wizard-field">
          <label htmlFor="claim-tag-id">TAG-Kennung</label>
          <input
            aria-invalid={errors.tagId ? "true" : undefined}
            autoComplete="off"
            id="claim-tag-id"
            inputMode="text"
            onChange={(event) => update("tagId", event.target.value)}
            placeholder="z. B. 56cvus01p4"
            spellCheck={false}
            value={tagId}
          />
          {errors.tagId && (
            <p className="wizard-help" role="alert">
              {errors.tagId}
            </p>
          )}
        </div>
        <div className="wizard-field">
          <label htmlFor="claim-pin">Claim-PIN</label>
          <input
            aria-invalid={errors.pin ? "true" : undefined}
            autoComplete="one-time-code"
            id="claim-pin"
            inputMode="numeric"
            onChange={(event) => update("pin", event.target.value)}
            type="password"
            value={pin}
          />
          {errors.pin && (
            <p className="wizard-help" role="alert">
              {errors.pin}
            </p>
          )}
          {!errors.pin && <p className="wizard-help">{text.pinHint}</p>}
        </div>
        {failure && (
          <p className="wizard-error" role="alert">
            {failure}
          </p>
        )}
        <div className="wizard-actions">
          <button className="button button-primary" disabled={submitting} type="submit">
            {submitting ? "Wird geprüft …" : text.action}
          </button>
          {onCancel && (
            <button className="button button-secondary" onClick={onCancel} type="button">
              Zurück
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
