/**
 * Unterseiten (Mindestfassung v1, Spezifikation Kapitel 10).
 *
 * Inhaltlich bewusst schmal: jede Seite beantwortet eine Frage und verlinkt
 * zurück. Keine Platzhalter-Buttons, keine Funktionen, die es nicht gibt.
 */
import { CAPABILITIES, PRESETS, SECTION_COPY } from "../content.ts";
import { authLink, cardGrid, section } from "../layout.ts";

const FEATURE_ANCHORS = [
  { id: "dynamic-link", label: "Dynamic Link" },
  { id: "lost-found", label: "Lost & Found" },
  { id: "content-vault", label: "Content Vault" },
  { id: "event", label: "Veranstaltung" },
];

import type { Page, Site } from "../types.ts";

export const featuresPage: Page = {
  path: "/de/funktionen",
  title: "Funktionen – myQR24",
  description:
    "Dynamic Link, Lost & Found, Content Vault, Verlauf, zeitliche Freigaben: was ein myQR24-TAG kann und welche Grenzen je Stufe gelten.",
  render() {
    return `${section({
      level: 1,
      eyebrow: "Funktionen",
      title: "Ein TAG, mehrere Zwecke",
      lead: "Der TAG ist die Identität. Was er zeigt, entscheidest du beim Einrichten – und änderst es jederzeit.",
      content: `<p class="chips">${FEATURE_ANCHORS.map(
        (anchor) => `<a class="chip" href="#${anchor.id}">${anchor.label}</a>`,
      ).join(" ")}</p>`,
    })}
${PRESETS.map((preset) =>
  section({
    id: preset.id,
    eyebrow: preset.test,
    title: preset.title,
    lead: preset.text,
  }),
).join("\n")}
${section({
  eyebrow: "Grenzen",
  title: "Was je Stufe möglich ist",
  lead: "Grenzen gelten pro TAG. Nicht genannte Stufen erben von der nächstniedrigeren Stufe.",
  content: cardGrid(
    CAPABILITIES.map((capability) => ({
      title: capability.title,
      text: capability.text,
    })),
  ),
})}
${section({
  eyebrow: "Weiter",
  title: "Abläufe im Detail",
  content: `<ul class="link-list">
    <li><a href="/de/funktionen/claim-uebergabe">Claim-PIN und Übergabe</a></li>
    <li><a href="/de/funktionen/freigabe">Zeitliche Freigaben</a></li>
    <li><a href="/de/preise">Preise und Grenzen</a></li>
  </ul>`,
})}`;
  },
};

export const claimPage: Page = {
  path: "/de/funktionen/claim-uebergabe",
  title: "Claim-PIN und Übergabe – myQR24",
  description:
    "Vorproduzierte TAGs per Claim-PIN übernehmen und TAGs später an eine andere Person übergeben – ohne neuen Aufkleber.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Claim-PIN",
      title: "Vorproduzierten TAG übernehmen",
      lead: SECTION_COPY.claim,
      content: `<ol class="numbered">
        <li>Du kaufst einen TAG mit bereits gedruckter ID.</li>
        <li>Du erhältst eine Claim-PIN – getrennt vom TAG selbst.</li>
        <li>Im Konto gibst du TAG-ID und PIN ein; der TAG gehört dir.</li>
        <li>Inhalte hinzufügen, fertig. Die ID bleibt unverändert.</li>
      </ol>`,
    })}
${section({
      eyebrow: "Übergabe",
      title: "Besitzer wechseln, Identität behalten",
      lead: SECTION_COPY.transfer,
      content: `<ul class="check-list">
        <li>Die Übergabe startet der aktuelle Besitzer im Konto.</li>
        <li>Die Gegenseite bestätigt – erst danach wechselt der Besitz.</li>
        <li>Währenddessen sind Freigaben und Fundmeldungen gesperrt.</li>
        <li>Nach der Übergabe gilt die Laufzeit des TAGs weiter.</li>
      </ul>`,
    })}
${section({
      eyebrow: "Loslegen",
      title: "Konto anlegen und TAG einrichten",
      content: `<p>${authLink(site, "register", { className: "btn-primary", label: "TAG anlegen" })}</p>`,
    })}`;
  },
};

export const releasePage: Page = {
  path: "/de/funktionen/freigabe",
  title: "Zeitliche Freigaben – myQR24",
  description:
    "Inhalte für 5, 15, 30 oder 60 Minuten freigeben. Der Zugriff endet automatisch, der Rest des TAGs bleibt unverändert.",
  render() {
    return `${section({
      level: 1,
      eyebrow: "Freigabe",
      title: "Zugriff auf Zeit",
      lead: SECTION_COPY.release,
      content: `<p class="chips">${["5 Minuten", "15 Minuten", "30 Minuten", "60 Minuten"].map(
        (value) => `<span class="chip">${value}</span>`,
      ).join(" ")}</p>`,
    })}
${section({
  eyebrow: "Typische Fälle",
  title: "Wann sich Freigaben lohnen",
  content: cardGrid([
    {
      title: "Rechnung am Gerät",
      text: "Der Handwerker sieht den Beleg während der Arbeit – danach ist der Block wieder unsichtbar.",
    },
    {
      title: "Zugangscode",
      text: "Der Code gilt für das Zeitfenster der Lieferung, nicht für die nächsten Monate.",
    },
    {
      title: "Private Fotos",
      text: "Der Fotoblock wird für die Familie geöffnet und schließt sich von selbst.",
    },
  ]),
})}
${section({
  eyebrow: "Gut zu wissen",
  title: "Was Freigaben nicht tun",
  content: `<ul class="check-list">
    <li>Sie erweitern keine Sichtbarkeiten: <span class="mono">ownerOnly</span> bleibt in jedem Zustand unsichtbar.</li>
    <li>Sie ändern die TAG-ID nicht.</li>
    <li>Sie laufen ohne Kündigung automatisch aus.</li>
  </ul>`,
})}`;
  },
};
