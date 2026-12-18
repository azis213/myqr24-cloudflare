/**
 * Seite „Für Organisationen".
 */
import { SECTION_COPY } from "../content.ts";
import { authLink, cardGrid, section } from "../layout.ts";

import type { Page, Site } from "../types.ts";

export const organizationsPage: Page = {
  path: "/de/fuer-organisationen",
  title: "Für Organisationen – myQR24",
  description:
    "Mehrere TAGs unter einem Konto, einheitliche Vorlagen und Übersicht: myQR24 für Vereine, Praxen, Hausverwaltungen und Agenturen.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Organisationen",
      title: "Viele TAGs, eine Übersicht",
      lead: SECTION_COPY.organizations,
      content: cardGrid([
        {
          title: "Hausverwaltung",
          text: "Anlagen, Prüffristen und Belege je Objekt – der Techniker sieht am Gerät den aktuellen Stand.",
        },
        {
          title: "Praxis und Werkstatt",
          text: "Geräteakten mit Wartungen, Prüfungen und Dokumenten, ohne Ordner im Schrank.",
        },
        {
          title: "Verein und Veranstaltung",
          text: "Mehrere TAGs je Fest, Fotos der Gäste am gemeinsamen TAG, danach wiederverwendbar.",
        },
      ]),
    })}
${section({
      eyebrow: "Was heute geht",
      title: "Ehrliche Einordnung",
      lead: "myQR24 ist im Aufbau. Diese Seite beschreibt den Stand, der umgesetzt ist – angekündigte Funktionen sind als solche gekennzeichnet.",
      content: `<ul class="check-list">
        <li>Konto, TAG, Inhalte, Freigaben, Übergabe und Tarife sind die Basis des Produkts.</li>
        <li>Sammlungen, Gutscheine und Standort-TAGs sind angekündigt, aber noch nicht verfügbar.</li>
        <li>Es gibt keine Zertifizierungen und keine Zusicherung bestimmter Rechenzentrumsstandorte.</li>
        <li>Für Pilotprojekte stimmen wir Umfang und Grenzen vorab ab.</li>
      </ul>`,
    })}
${section({
      eyebrow: "Kontakt",
      title: "Pilot anfragen",
      content: `<p>Schreib uns über <a href="/de/kontakt">die Kontaktseite</a> mit dem Stichwort „Organisation" – oder lege direkt ein Konto an und teste mit zehn TAGs.</p>
  <p>${authLink(site, "register", { className: "btn-primary", label: "Konto anlegen" })}</p>`,
    })}`;
  },
};
