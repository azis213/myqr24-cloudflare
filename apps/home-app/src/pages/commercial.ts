/**
 * Preise, Regionen und Organisationen.
 */
import { FREE_FACTS, TIERS } from "../content.ts";
import {
  addonGrid,
  authLink,
  priceDetails,
  priceLadder,
  section,
} from "../layout.ts";

import type { Page, Site } from "../types.ts";

export const pricingPage: Page = {
  path: "/de/preise",
  title: "Preise – myQR24",
  description:
    "Sechs Stufen von 0 bis 50 €, einmalig statt Abo: Free, Starter, Standard, Comfort, Premium und All Inclusive mit Laufzeit 24 Monate.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Preise",
      title: "Einmal zahlen, 24 Monate nutzen",
      lead: "Kein Abo, keine automatische Abbuchung. Verlängerungen sind eigene Vorgänge und laufen 36 Monate.",
      content: priceLadder(),
    })}
${section({
      eyebrow: "Free",
      title: "Kostenlos testen – mit klaren Grenzen",
      lead: "Der Test ist ein befristetes Angebot, kein Dauerprodukt. Er ist so begrenzt, dass sich ein Kauf lohnt, und so vollständig, dass du jede Funktion ausprobieren kannst.",
      content: `<ul class="check-list">${FREE_FACTS.map((fact) => `<li>${fact}</li>`).join("")}
        <li>Ohne Zahlungsdaten, ohne Abo</li>
        <li>Kauf jederzeit möglich – TAG-ID und Inhalte bleiben</li>
      </ul>`,
    })}
${section({
      id: "details",
      eyebrow: "Details",
      title: "Alle Grenzen im Vergleich",
      content: priceDetails(),
    })}
${section({
      eyebrow: "Erweiterungen",
      title: "Nachkaufen ohne neuen TAG",
      lead: "Erweiterungen wirken sofort und verändern die TAG-ID nicht. Free-TAGs können erst nach einem Stufenkauf erweitern.",
      content: addonGrid(),
    })}
${section({
      eyebrow: "Ablauf und Kulanz",
      title: "Was nach der Laufzeit passiert",
      content: `<ul class="check-list">
        <li>Nach 24 Monaten endet die Laufzeit; es folgen 90 Tage Kulanz.</li>
        <li>Während der Kulanz bleibt der TAG erreichbar, Erinnerungen laufen vorher.</li>
        <li>Danach wird der TAG eingeschränkt; Daten bleiben 12 Monate erhalten.</li>
        <li>Ein Upgrade zahlt nur die Differenz und behält TAG-ID und Laufzeit.</li>
        <li>Preisänderungen gelten nur für Neuabschlüsse und Verlängerungen – bestehende TAGs behalten ihre Grenzen.</li>
      </ul>
  <p>${authLink(site, "register", { className: "btn-primary", label: "Kostenlos testen" })}</p>`,
    })}
${section({
      eyebrow: "Fragen",
      title: "Häufige Fragen zu Preisen",
      content: `<div class="faq">
    ${TIERS.slice(0, 3)
      .map(
        (tier) =>
          `<details class="faq-item"><summary>Was ist in ${tier.name} enthalten?</summary><p>${tier.features.join(" · ")}</p></details>`,
      )
      .join("")}
    <details class="faq-item"><summary>Kann ich eine Stufe später wechseln?</summary><p>Ja. Ein Upgrade zahlt die Differenz; die TAG-ID und die Laufzeit bleiben gleich. Ein Downgrade ist nicht vorgesehen.</p></details>
  </div>`,
    })}`;
  },
};
