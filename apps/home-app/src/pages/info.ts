/**
 * Über uns, Hilfe, Kontakt.
 */
import { FAQ } from "../content.ts";
import { authLink, cardGrid, faqList, section } from "../layout.ts";

import type { Page, Site } from "../types.ts";

export const aboutPage: Page = {
  path: "/de/ueber-uns",
  title: "Über uns – myQR24",
  description:
    "myQR24 baut TAGs, deren Inhalt sich ändern lässt: ohne App für Besucher, ohne Abo, mit Daten in der gewählten Region.",
  render() {
    return `${section({
      level: 1,
      eyebrow: "Über uns",
      title: "Aufkleber bleiben, Inhalte wandern mit",
      lead: "myQR24 entsteht aus einer einfachen Beobachtung: Am meisten Arbeit macht nicht das Etikett, sondern die Änderung danach. Genau dort setzt ein TAG an, der seinen Inhalt jederzeit wechseln kann.",
    })}
${section({
      eyebrow: "Haltung",
      title: "Woran wir uns halten",
      content: cardGrid([
        {
          title: "Keine App für Gäste",
          text: "Scannen genügt. Wer einen TAG findet, braucht kein Konto und keine Installation.",
        },
        {
          title: "Kein Abo als Standard",
          text: "Eine Stufe wird einmalig bezahlt und gilt 24 Monate. Verlängerungen sind freiwillig.",
        },
        {
          title: "Klare Grenzen",
          text: "Was im Test nicht geht, steht auf der Preisseite – nicht im Kleingedruckten.",
        },
      ]),
    })}
${section({
      eyebrow: "Technik",
      title: "Wie es gebaut ist",
      content: `<ul class="check-list">
        <li>Der Scan läuft über eine Edge-Schicht und antwortet auch bei hoher Last schnell.</li>
        <li>Inhalte und Konten liegen in der Region des Kontos, getrennt je Region.</li>
        <li>Preise und Grenzen sind Konfiguration, keine fest verdrahteten Zahlen.</li>
        <li>Die Verwaltung von TAG-Vorräten und Produktionschargen ist vom Kundenbetrieb getrennt.</li>
      </ul>`,
    })}`;
  },
};

export const helpPage: Page = {
  path: "/de/hilfe",
  title: "Hilfe – myQR24",
  description:
    "Antworten zu Einrichtung, Testphase, Laufzeit, Übergabe und Datenhaltung – sowie der Weg zum Kontakt.",
  render() {
    return `${section({
      level: 1,
      eyebrow: "Hilfe",
      title: "Erste Antworten",
      lead: "Die häufigsten Fragen zur Einrichtung und zu den Grenzen des kostenlosen Tests.",
      content: faqList(),
    })}
${section({
      eyebrow: "Nächster Schritt",
      title: "Wenn die Antwort fehlt",
      content: `<ul class="link-list">
        <li><a href="/de/kontakt">Kontakt aufnehmen</a></li>
        <li><a href="/de/preise">Preise und Grenzen nachlesen</a></li>
        <li><a href="/de/funktionen">Funktionen im Detail</a></li>
      </ul>
      <p class="hint">Hinweis: Es gibt noch keinen Live-Chat und keine Telefon-Hotline. Anfragen laufen über die Kontaktseite.</p>`,
    })}`;
  },
};

export const contactPage: Page = {
  path: "/de/kontakt",
  title: "Kontakt – myQR24",
  description:
    "Kontakt zu myQR24: Fragen zum Test, zu Tarifen, zu Übergaben oder zu Pilotprojekten für Organisationen.",
  render(site: Site) {
    const email = site.operator.email;
    const mailBlock =
      email === ""
        ? `<p class="hint">Die Kontaktadresse wird vom Betreiber gesetzt (<code class="mono">OPERATOR_EMAIL</code>). Bis dahin ist das Kontaktformular nicht verfügbar.</p>`
        : `<p><a class="btn-primary" href="mailto:${email}?subject=Anfrage%20myQR24">E-Mail schreiben</a></p>
           <p class="mono">${email}</p>`;

    return `${section({
      level: 1,
      eyebrow: "Kontakt",
      title: "Schreib uns",
      lead: "Fragen zum Test, zu Tarifen, zu Übergaben oder zu Pilotprojekten beantworten wir per E-Mail.",
      content: mailBlock,
    })}
${section({
      eyebrow: "Schneller selbst",
      title: "Was du ohne Anfrage erledigen kannst",
      content: `<ul class="check-list">
        <li>Konto anlegen: ${authLink(site, "register", { className: "btn-link", label: "Registrierung öffnen" })}</li>
        <li>Anmelden: ${authLink(site, "login", { className: "btn-link", label: "Login öffnen" })}</li>
        <li>Preise und Grenzen: <a href="/de/preise">Preisseite</a></li>
        <li>Häufige Fragen: <a href="/de/hilfe">Hilfeseite</a></li>
      </ul>`,
    })}
${section({
      eyebrow: "Für Organisationen",
      title: "Pilot anfragen",
      lead: "Nenne bei der Anfrage bitte Anzahl der TAGs, Einsatzort und ob Prüffristen oder Belege benötigt werden – dann antworten wir konkret.",
      content: `<p>${FAQ.length} Fragen sind bereits auf der Hilfeseite beantwortet.</p>`,
    })}`;
  },
};
