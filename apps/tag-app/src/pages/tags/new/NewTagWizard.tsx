import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { TagArt, TariffModel, TagTier } from "../../../api/types";
import { createTag as apiCreateTag, type CreateTagResponse } from "../../../api/tags";
import { fetchTariffs, TariffError } from "../../../api/tariffs";
import { ApiError } from "../../../api/client";
import { applicableTiers, recommendedTier, tierById } from "../../../tariff/model";
import { TariffGrid } from "../../../tariff/TariffGrid";
import {
  ART_DEFINITIONS,
  artDefinition,
  createPayload,
  emptyFields,
  fieldsForArt,
  validateDetails,
  type DetailFieldName,
  type DraftFields,
} from "./artFields";
import { clearDraft, loadDraft, saveDraft } from "./draft";
import { DetailsFields } from "./DetailsFields";
import "../../../styles/wizard.css";

/**
 * TAG-Assistent (Umsetzungsplan T5, Spezifikation §6).
 *
 * Vier Schritte in fester Reihenfolge: **Typ → Details → Tarif → Prüfen**.
 * Der Server entscheidet Status und Laufzeit; der Assistent sendet nur Art,
 * Name, Details und die gewünschte Stufe. Ein Entwurf überlebt ein Neuladen.
 */

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS: Array<{ step: Step; label: string }> = [
  { step: 1, label: "Typ" },
  { step: 2, label: "Details" },
  { step: 3, label: "Tarif" },
  { step: 4, label: "Prüfen" },
];

const ART_VALUES: TagArt[] = ["event", "content-vault", "lost-found", "dynamic-link"];

function parseStep(value: string | null): Step {
  const parsed = Number(value);
  return parsed === 2 || parsed === 3 || parsed === 4 ? parsed : 1;
}

export interface NewTagWizardProps {
  /** Nur für Tests: Tarife ohne Netzwerk. */
  loadTariffs?: typeof fetchTariffs;
  /** Nur für Tests: Anlegen ohne Netzwerk. */
  create?: (payload: ReturnType<typeof createPayload>) => Promise<CreateTagResponse>;
}

export function NewTagWizard({ loadTariffs = fetchTariffs, create = apiCreateTag }: NewTagWizardProps) {
  const [params] = useSearchParams();
  const initialArt = ART_VALUES.find((entry) => entry === params.get("art"));
  const initialTier = params.get("tier");

  const [step, setStep] = useState<Step>(parseStep(params.get("step")));
  const [art, setArt] = useState<TagArt | undefined>(initialArt);
  const [fields, setFields] = useState<DraftFields>(() =>
    initialArt ? (loadDraft(initialArt)?.fields ?? emptyFields()) : emptyFields(),
  );
  const [tier, setTier] = useState<TagTier | null>((initialTier as TagTier | null) ?? null);
  const [errors, setErrors] = useState<Partial<Record<DetailFieldName, string>>>({});
  const [tariffs, setTariffs] = useState<TariffModel | null>(null);
  const [tariffError, setTariffError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateTagResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [draftFound, setDraftFound] = useState(() => (initialArt ? loadDraft(initialArt) !== null : false));

  const loadTariffsFor = useCallback(
    async (target: TagArt) => {
      setTariffError(null);
      setTariffs(null);
      try {
        const model = await loadTariffs(target);
        setTariffs(model);
        setTier((current) => current ?? recommendedTier(applicableTiers(model, target))?.id ?? "free");
      } catch (error) {
        setTariffError(error instanceof TariffError ? error.message : "Die Tarife konnten nicht geladen werden.");
      }
    },
    [loadTariffs],
  );

  // Schritt 3 lädt die Tarife der Art; Schritt 1/2 brauchen sie nicht.
  useEffect(() => {
    if (step !== 3 || !art || tariffs || tariffError) return;
    void loadTariffsFor(art);
  }, [step, art, tariffs, tariffError, loadTariffsFor]);

  // Entwurf speichern, sobald sich etwas ändert.
  useEffect(() => {
    if (!art || result) return;
    saveDraft({ art, fields, tier: tier ?? "free", updatedAt: Date.now() });
  }, [art, fields, tier, result]);

  const updateField = (name: DetailFieldName, value: string | boolean) => {
    setFields((current) => ({ ...current, [name]: value }) as DraftFields);
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const chooseArt = (next: TagArt) => {
    if (next !== art) {
      setFields(emptyFields());
      setErrors({});
      setTier(null);
      setTariffs(null);
      setTariffError(null);
      setDraftFound(loadDraft(next) !== null);
    }
    setArt(next);
  };

  const goToTariff = () => {
    if (!art) return;
    const found = validateDetails(art, fields);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setStep(3);
  };

  const submit = async () => {
    if (!art || !tier) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await create(createPayload(art, fields, tier));
      clearDraft(art);
      setResult(created);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : "Der TAG konnte nicht angelegt werden. Bitte versuche es erneut.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const summary = useMemo(() => {
    if (!art) return [];
    const definition = artDefinition(art);
    const term = tariffs ? tierById(tariffs, tier) : undefined;
    const price = term ? (term.priceCents === 0 ? "0 €" : `${term.priceCents / 100} €`) : "–";
    return [
      { label: "TAG-ART", value: definition.label },
      { label: "NAME", value: fields.name || "–" },
      ...(fields.subtitle ? [{ label: "UNTERTITEL", value: fields.subtitle }] : []),
      ...(art === "event" ? [{ label: "VERANSTALTUNGSDATUM", value: fields.date || "–" }] : []),
      ...(art === "dynamic-link" ? [{ label: "ZIEL-URL", value: fields.targetUrl || "–" }] : []),
      ...(art === "lost-found" ? [{ label: "RÜCKGABEHINWEIS", value: fields.returnNote || "–" }] : []),
      { label: "TARIF", value: term ? `${term.label} · ${price}` : "–" },
      { label: "REGION", value: "aus deinem Konto" },
      { label: "LAUFZEIT", value: term?.term?.label ?? "wird beim Anlegen bestimmt" },
      {
        label: "DANACH",
        value: tier === "free" ? "14 Tage kulant, dann werden Inhalte gelöscht" : "Daten bleiben 12 Monate nach Ablauf",
      },
    ];
  }, [art, fields, tariffs, tier]);


  if (result) {
    const active = result.status === "active";
    const tierLabel = (tariffs ? tierById(tariffs, result.tier)?.label : undefined) ?? result.tier;
    return (
      <section className="admin-page wizard-page">
        <p className="eyebrow">Ergebnis</p>
        <h1>
          {active
            ? "Dein TAG ist aktiv."
            : result.status === "dormant"
              ? "Dein TAG wartet auf den Test-Slot."
              : "Dein TAG ist fertig – bezahle, damit er live geht."}
        </h1>
        <p>
          Kennung <code>{result.tagId.toUpperCase()}</code> · Tarif <strong>{tierLabel}</strong>
          {result.validUntil ? ` · gültig bis ${new Date(result.validUntil).toLocaleDateString("de-DE")}` : ""}
        </p>
        <div className="wizard-actions">
          <Link className="button button-primary" to={`/accounts/tags/${result.tagId}`}>
            TAG öffnen
          </Link>
          {result.status === "draft" && (
            <Link className="button button-secondary" to="/accounts/payments">
              Zahlung abschließen
            </Link>
          )}
          <Link className="button button-secondary" to="/accounts/tags/new">
            Weiteren TAG anlegen
          </Link>
        </div>
        <p className="admin-note">QR-Code und Anleitung folgen mit dem Rendering; die Kennung ist bereits gültig.</p>
      </section>
    );
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">TAG erstellen</p>
      <h1>Neuen TAG anlegen</h1>

      <ol className="wizard-steps">
        {STEP_LABELS.map((entry) => (
          <li
            aria-current={entry.step === step ? "step" : undefined}
            className={entry.step === step ? "is-current" : entry.step < step ? "is-done" : undefined}
            key={entry.step}
          >
            <button disabled={entry.step > step && !art} onClick={() => setStep(entry.step)} type="button">
              {entry.step}. {entry.label}
            </button>
          </li>
        ))}
      </ol>

      {draftFound && step === 1 && (
        <p className="admin-note">
          Für diese Art gibt es einen gespeicherten Entwurf.{" "}
          <button
            className="button button-secondary"
            onClick={() => {
              if (!art) return;
              clearDraft(art);
              setFields(emptyFields());
              setDraftFound(false);
            }}
            type="button"
          >
            Entwurf verwerfen
          </button>
        </p>
      )}

      {step === 1 && (
        <div aria-label="TAG-Art" className="wizard-art-grid" role="radiogroup">
          {ART_DEFINITIONS.map((definition) => (
            <button
              aria-checked={art === definition.id}
              className={art === definition.id ? "wizard-art is-selected" : "wizard-art"}
              key={definition.id}
              onClick={() => chooseArt(definition.id)}
              role="radio"
              type="button"
            >
              <span aria-hidden="true" className="wizard-art-icon">
                {definition.icon}
              </span>
              <strong>{definition.label}</strong>
              <span>{definition.subtitle}</span>
            </button>
          ))}
        </div>
      )}

      {step === 2 && art && <DetailsFields art={art} errors={errors} fields={fields} onChange={updateField} />}

      {step === 3 && art && (
        <div>
          {tariffError && (
            <div role="alert">
              <p>{tariffError}</p>
              <button className="button button-secondary" onClick={() => void loadTariffsFor(art)} type="button">
                Erneut versuchen
              </button>
            </div>
          )}
          {!tariffs && !tariffError && <p aria-busy="true">Tarife werden geladen …</p>}
          {tariffs && (
            <TariffGrid
              actionLabel={(entry) => (entry.freeOnly ? "Kostenlos testen" : `Nimm ${entry.label}`)}
              model={tariffs}
              onSelect={setTier}
              selected={tier}
              showMatrix
              tiers={applicableTiers(tariffs, art)}
            />
          )}
        </div>
      )}

      {step === 4 && (
        <div className="wizard-review">
          <dl>
            {summary.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          {submitError && (
            <p className="wizard-error" role="alert">
              {submitError}
            </p>
          )}
          <p className="admin-note">
            {art ? `${fieldsForArt(art).length} Felder geprüft. ` : ""}
            Die Region kommt aus deinem Konto und ist nicht wählbar.
          </p>
        </div>
      )}

      <div className="wizard-actions">
        {step > 1 && (
          <button className="button button-secondary" onClick={() => setStep((step - 1) as Step)} type="button">
            ← Zurück
          </button>
        )}
        {step === 1 && (
          <button className="button button-primary" disabled={!art} onClick={() => setStep(2)} type="button">
            Weiter
          </button>
        )}
        {step === 2 && (
          <button className="button button-primary" onClick={goToTariff} type="button">
            Weiter
          </button>
        )}
        {step === 3 && (
          <button className="button button-primary" disabled={!tier} onClick={() => setStep(4)} type="button">
            Weiter
          </button>
        )}
        {step === 4 && (
          <button className="button button-primary" disabled={submitting} onClick={() => void submit()} type="button">
            {submitting ? "Wird angelegt …" : "TAG erstellen"}
          </button>
        )}
        <Link className="button button-secondary" to="/accounts/tags">
          Abbrechen
        </Link>
      </div>
    </section>
  );
}

