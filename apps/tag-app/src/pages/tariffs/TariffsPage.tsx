import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { TariffModel, TagTier } from "../../api/types";
import { fetchTariffs, TariffError } from "../../api/tariffs";
import { applicableTiers, recommendedTier } from "../../tariff/model";
import { TariffGrid } from "../../tariff/TariffGrid";

/**
 * Tarifseite der TAG-App (Umsetzungsplan T4).
 *
 * Öffentlich lesbar (ohne Sitzung), weil sie dieselbe Information wie die
 * Startseite zeigt. Ein Klick auf eine Stufe führt in den Assistenten; ohne
 * Sitzung übernimmt `RequireSession` die Anmeldung mit `returnTo`.
 */

type State =
  | { kind: "loading" }
  | { kind: "ready"; model: TariffModel }
  | { kind: "error"; message: string };

export interface TariffsPageProps {
  load?: typeof fetchTariffs;
}

export function TariffsPage({ load = fetchTariffs }: TariffsPageProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [selected, setSelected] = useState<TagTier | null>(null);

  const reload = useCallback(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    void (async () => {
      try {
        const model = await load();
        if (!cancelled) setState({ kind: "ready", model });
      } catch (error) {
        if (cancelled) return;
        setState({
          kind: "error",
          message: error instanceof TariffError ? error.message : "Die Tarife konnten nicht geladen werden.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => reload(), [reload]);

  if (state.kind === "loading") {
    return (
      <section className="admin-page tariffs-page">
        <p className="eyebrow">Tarife</p>
        <h1>Tarife für deine TAGs</h1>
        <p aria-busy="true" className="admin-note">
          Tarife werden geladen …
        </p>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section className="admin-page tariffs-page">
        <p className="eyebrow">Tarife</p>
        <h1>Tarife für deine TAGs</h1>
        <div role="alert">
          <p>{state.message}</p>
          <button className="button button-secondary" onClick={() => void reload()} type="button">
            Erneut versuchen
          </button>
        </div>
      </section>
    );
  }

  const model = state.model;
  const tiers = applicableTiers(model);
  const recommended = recommendedTier(tiers);

  return (
    <section className="admin-page tariffs-page">
      <p className="eyebrow">Tarife</p>
      <h1>Tarife für deine TAGs</h1>
      <p>
        Jeder TAG hat einen eigenen Tarif. Du zahlst einmal, kein Abo; die Laufzeit steht auf jeder
        Karte. Steuern siehst du beim Bezahlen.
      </p>

      <TariffGrid
        actionLabel={(tier) => (tier.freeOnly ? "Kostenlos testen" : `Nimm ${tier.label}`)}
        hrefFor={(tier) => `/accounts/tags/new?tier=${encodeURIComponent(tier.id)}`}
        model={model}
        onSelect={setSelected}
        selected={selected}
        showMatrix
        tiers={tiers}
      />

      {recommended && (
        <p className="admin-note">
          Empfohlen für die meisten TAGs: <strong>{recommended.label}</strong>.
        </p>
      )}

      <p className="admin-note">
        Konfiguration <code>v{model.configVersion}</code> · Preise und Grenzen sind Konfiguration und
        können sich für Neuabschlüsse ändern.{" "}
        <Link to="/accounts/tags">Zu meinen TAGs</Link>
      </p>
    </section>
  );
}
