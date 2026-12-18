/**
 * Startseite `/de/` – Sektionen S1–S14 der Spezifikation.
 * S1 (Header) und S14 (Footer/Sticky) liefert `layout.ts`.
 */
import {
  CAPABILITIES,
  FREE_FACTS,
  HERO,
  PRESETS,
  SECTION_COPY,
} from "../content.ts";
import {
  addonGrid,
  authLink,
  cardGrid,
  closingCta,
  faqList,
  priceLadder,
  regionTable,
  section,
  stepFlow,
  tagCard,
} from "../layout.ts";
import { qrSvg } from "../qr.ts";
import type { Page, Site } from "../types.ts";

const HERO_HTML = (site: Site, qr: string): string => `<section class="hero">
  <div class="wrap hero-inner">
    <div class="hero-copy">
      <p class="eyebrow"><span class="eyebrow-index">01</span>${HERO.eyebrow}</p>
      <h1>${HERO.title}</h1>
      <p class="lead">${HERO.lead}</p>
      <div class="hero-actions">
        ${authLink(site, "register", { className: "btn-primary", label: "TAG anlegen" })}
        <a class="btn-secondary" href="#funktionen">Funktionen ansehen</a>
      </div>
      <ul class="check-list">
        ${HERO.checks.map((check) => `<li>${check}</li>`).join("")}
      </ul>
      <p class="hero-free">${FREE_FACTS.map((fact) => `<span class="chip">${fact}</span>`).join(" ")}</p>
    </div>
    ${tagCard(site, qr)}
  </div>
</section>`;

const MAINTENANCE_TABLE = `<table class="spec-table">
  <caption>Beispiel: Verlauf an einer Heizung</caption>
  <thead>
    <tr><th scope="col">Datum</th><th scope="col">Ereignis</th><th scope="col">Notiz</th><th scope="col">Beleg</th></tr>
  </thead>
  <tbody>
    <tr><td class="mono">12.03.2026</td><td>Wartung</td><td>Brenner gereinigt</td><td>Rechnung_2026-03.pdf</td></tr>
    <tr><td class="mono">11.09.2026</td><td>Prüfung</td><td>Abgaswerte in Ordnung</td><td>–</td></tr>
    <tr><td class="mono">04.01.2027</td><td>Störung</td><td>Zündelektrode getauscht</td><td>–</td></tr>
  </tbody>
</table>`;

export const homePage: Page = {
  path: "/de/",
  title: "myQR24 – Ein TAG. Jeder Zweck. Ein Scan.",
  description:
    "NFC- und QR-TAGs mit Inhalten, die sich ändern lassen: Fundmeldung, Anleitung, Wartung oder Fotos. Einmalig zahlen, 24 Monate nutzbar, 10 TAGs kostenlos testen.",
  async render(site: Site) {
    const qr = await qrSvg(site.exampleTagUrl);

    return `${HERO_HTML(site, qr)}
${section({
  id: "funktionen",
  index: "02",
  eyebrow: "Vier Wege zum Start",
  title: "Wofür Menschen TAGs wirklich benutzen",
  lead: "Jeder TAG kann seinen Zweck wechseln. Du entscheidest beim Einrichten, was der Scan zeigt – und änderst es später ohne neuen Aufkleber.",
  content: cardGrid(PRESETS, { className: "grid-4" }),
})}
${section({
  index: "03",
  eyebrow: "So funktioniert es",
  title: "Vier Schritte, kein neues Gerät",
  content: stepFlow(),
})}
${section({
  index: "04",
  eyebrow: "Das Problem",
  title: "Aufkleber bleiben, Inhalte veralten",
  lead: SECTION_COPY.problem,
  content: `<div class="split">
    <div class="card">
      <h3>Ohne TAG</h3>
      <p>Zettel am Kasten, Nummer am Schlüssel, Hinweis am Gerät: Sobald sich etwas ändert, muss alles neu gedruckt und neu verteilt werden.</p>
    </div>
    <div class="card card-accent">
      <h3>Mit TAG</h3>
      <p>Der Aufkleber bleibt. Du änderst das Ziel, ergänzt Fotos oder trägst die nächste Wartung ein – der nächste Scan zeigt den neuen Stand.</p>
    </div>
  </div>`,
})}
${section({
  index: "05",
  eyebrow: "Fähigkeiten",
  title: "Was ein TAG kann",
  lead: "Alle Funktionen lassen sich im kostenlosen Test ausprobieren. Die Stufe entscheidet später über Grenzen, nicht über die Art der Funktion.",
  content: cardGrid(CAPABILITIES),
})}
${section({
  index: "06",
  eyebrow: "Claim und Übergabe",
  title: "Vorproduziert übernehmen, später weitergeben",
  content: `<div class="split">
    <div>
      <h3>Claim-PIN</h3>
      <p>${SECTION_COPY.claim}</p>
    </div>
    <div>
      <h3>Übergabe</h3>
      <p>${SECTION_COPY.transfer}</p>
    </div>
  </div>`,
})}
${section({
  index: "07",
  eyebrow: "Zeitliche Freigabe",
  title: "Zugriff auf Zeit statt für immer",
  lead: SECTION_COPY.release,
  content: `<p class="chips">${["5 Minuten", "15 Minuten", "30 Minuten", "60 Minuten"].map((value) => `<span class="chip">${value}</span>`).join(" ")}</p>`,
})}
${section({
  index: "08",
  eyebrow: "Wartung und Betrieb",
  title: "Der TAG als Geräteakte",
  lead: SECTION_COPY.maintenance,
  content: MAINTENANCE_TABLE,
})}
${section({
  index: "09",
  eyebrow: "Für Organisationen",
  title: "Viele TAGs, eine Übersicht",
  lead: SECTION_COPY.organizations,
  content: `<div class="grid-3">
    <article class="card"><h3>Sammeln</h3><p>Rallyes und Stationen: Gäste sammeln Scans, du siehst den Fortschritt je TAG.</p></article>
    <article class="card"><h3>Gutscheine</h3><p>Ein TAG am Tresen, Gutschein oder Aushang – Inhalte wechseln ohne Neudruck.</p></article>
    <article class="card"><h3>Serien</h3><p>Mehrere Gegenstände mit gleicher Vorlage, aber eigenem Inhalt und eigener Historie.</p></article>
  </div>`,
})}
${section({
  index: "10",
  eyebrow: "Regionen",
  title: "Daten in deiner Region",
  lead: SECTION_COPY.regions,
  content: regionTable(),
})}
${section({
  id: "preise",
  index: "11",
  eyebrow: "Preise",
  title: "Einmalig zahlen, 24 Monate nutzen",
  lead: "Sechs Stufen von 0 bis 50 €, keine Abos, keine automatische Verlängerung. Verlängerung ist ein eigener Vorgang und läuft 36 Monate.",
  content: `${priceLadder()}
  <p class="section-more"><a class="btn-link" href="/de/preise">Alle Grenzen und Erweiterungen im Detail</a></p>
  ${addonGrid()}`,
})}
${section({
  index: "12",
  eyebrow: "Häufige Fragen",
  title: "Was vor dem ersten TAG gefragt wird",
  content: faqList(),
})}
${closingCta(site)}`;
  },
};
