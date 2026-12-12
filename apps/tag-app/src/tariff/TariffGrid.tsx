import type { TariffModel, TariffTier, TagTier } from "../api/types";
import { formatPrice, formatTerm, matrixGroups } from "./model";
import "../styles/tariff.css";

/**
 * Tarifkarten (Umsetzungsplan T4, Spezifikation §6.4/§8).
 *
 * Eine Darstellung für drei Orte: `/tarife`, Schritt 3 des Assistenten und
 * (T4b) die Startseite. Die Karten zeigen ausschließlich, was das Modell
 * liefert; Auswahl und Aktion sind injiziert.
 */

export interface TariffGridProps {
  model: TariffModel;
  tiers: TariffTier[];
  /** Gewählte Stufe; `null` bedeutet „noch nichts gewählt". */
  selected?: TagTier | null;
  onSelect?: (tier: TagTier) => void;
  /** Aktion je Karte (z. B. „Nimm Comfort" oder „TAG anlegen"). */
  actionLabel?: (tier: TariffTier) => string;
  /** Linkziel je Karte; ohne Angabe wird ein Button gerendert. */
  hrefFor?: (tier: TariffTier) => string;
  showMatrix?: boolean;
}

export function TariffGrid({
  model,
  tiers,
  selected = null,
  onSelect,
  actionLabel,
  hrefFor,
  showMatrix = false,
}: TariffGridProps) {
  const groups = showMatrix ? matrixGroups(model, tiers) : [];

  return (
    <div className="tariff-wrap">
      <div className="tariff-grid" data-tiers={tiers.length}>
        {tiers.map((tier) => {
          const isSelected = selected === tier.id;
          const label = actionLabel?.(tier) ?? (tier.freeOnly ? "Kostenlos starten" : `Nimm ${tier.label}`);
          const href = hrefFor?.(tier);
          const actionClass = isSelected ? "tariff-action is-selected" : "tariff-action";

          return (
            <article
              className={isSelected ? "tariff-card is-selected" : "tariff-card"}
              data-recommended={tier.recommended ? "true" : undefined}
              data-selected={isSelected ? "true" : undefined}
              data-tier={tier.id}
              key={tier.id}
            >
              <header>
                <h3>{tier.label}</h3>
                {tier.recommended && <span className="tariff-badge">Empfohlen</span>}
                {tier.id === "all" && <span className="tariff-badge">Alles inklusive</span>}
              </header>

              <p className="tariff-price">
                <data value={tier.priceCents}>{formatPrice(tier.priceCents, model.currency)}</data>
                <span>{tier.freeOnly ? "kostenlos" : "einmalig"}</span>
              </p>

              {tier.term && <p className="tariff-term">{formatTerm(tier.term)}</p>}
              {typeof tier.renewalMonths === "number" && tier.renewalMonths > 0 && (
                <p className="tariff-renewal">Verlängerung +{tier.renewalMonths} Monate</p>
              )}

              {tier.limits && tier.limits.length > 0 && (
                <ul className="tariff-features">
                  {tier.limits.map((limit) => (
                    <li className="tariff-feature" key={limit.label}>
                      <span aria-hidden="true">✓</span> {limit.label}
                    </li>
                  ))}
                </ul>
              )}

              {tier.unavailable && tier.unavailable.length > 0 && (
                <ul className="tariff-features">
                  {tier.unavailable.map((label) => (
                    <li className="tariff-feature tariff-feature--off" key={label}>
                      <span aria-hidden="true">–</span> kein {label}
                    </li>
                  ))}
                </ul>
              )}

              {href ? (
                <a className={actionClass} href={href}>
                  {label}
                </a>
              ) : (
                <button
                  aria-pressed={isSelected}
                  className={actionClass}
                  onClick={() => onSelect?.(tier.id)}
                  type="button"
                >
                  {isSelected ? "Ausgewählt" : label}
                </button>
              )}
            </article>
          );
        })}
      </div>

      <p className="tariff-note">
        Zahlung einmalig · kein Abo · Steuern siehst du beim Bezahlen
      </p>

      {groups.length > 0 && (
        <details className="tariff-matrix">
          <summary>Alle Funktionen vergleichen</summary>
          <div className="tariff-matrix-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Funktion</th>
                  {tiers.map((tier) => (
                    <th key={tier.id} scope="col">
                      {tier.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <>
                    <tr className="tariff-matrix-group" key={`group-${group.label}`}>
                      <th colSpan={tiers.length + 1} scope="colgroup">
                        {group.label}
                      </th>
                    </tr>
                    {group.rows.map((row) => (
                      <tr key={`${group.label}-${row.feature}`}>
                        <th scope="row">{row.feature}</th>
                        {row.values.map((value) => (
                          <td key={`${row.feature}-${value.tierId}`}>{value.value}</td>
                        ))}
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
