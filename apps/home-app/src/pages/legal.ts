/**
 * Rechtstexte in Mindestfassung.
 *
 * Wichtig: Diese Texte sind eine technische Vorlage, keine juristische Prüfung.
 * Betreiberangaben kommen aus der Build-Konfiguration (`OPERATOR_*`); fehlen sie,
 * zeigt die Seite das offen an, statt Namen zu erfinden.
 */
import { authLink, esc, section } from "../layout.ts";

function operatorBlock(site: Site): string {
  const { name, address, email, phone, vatId } = site.operator;
  const missing: string[] = [];

  if (name === "") missing.push("OPERATOR_NAME");
  if (address === "") missing.push("OPERATOR_ADDRESS");
  if (email === "") missing.push("OPERATOR_EMAIL");

  if (missing.length > 0) {
    return `<p class="hint" role="note">Betreiberangaben fehlen noch: <span class="mono">${missing.join(", ")}</span>. Sie werden beim Deployment gesetzt; diese Seite ist bis dahin keine gültige Anbieterkennzeichnung.</p>`;
  }

  return `<dl class="spec-list">
    <div><dt>Anbieter</dt><dd>${esc(name)}</dd></div>
    <div><dt>Anschrift</dt><dd>${esc(address)}</dd></div>
    <div><dt>E-Mail</dt><dd>${esc(email)}</dd></div>
    ${phone === "" ? "" : `<div><dt>Telefon</dt><dd>${esc(phone)}</dd></div>`}
    ${vatId === "" ? "" : `<div><dt>USt-IdNr.</dt><dd class="mono">${esc(vatId)}</dd></div>`}
  </dl>`;
}

import type { Page, Site } from "../types.ts";

export const imprintPage: Page = {
  path: "/de/impressum",
  title: "Impressum – myQR24",
  description: "Anbieterkennzeichnung nach § 5 DDG: Anbieter, Anschrift, Kontakt und Verantwortliche.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Impressum",
      title: "Anbieterkennzeichnung",
      lead: "Angaben zum Anbieter dieses Dienstes.",
      content: operatorBlock(site),
    })}
${section({
      eyebrow: "Kontakt",
      title: "Erreichbarkeit",
      content: `<ul class="check-list">
        <li>Anfragen zum Konto: über die <a href="/de/kontakt">Kontaktseite</a>.</li>
        <li>Anfragen zu Inhalten eines TAGs: an den jeweiligen Besitzer, nicht an den Anbieter.</li>
      </ul>`,
    })}`;
  },
};

export const privacyPage: Page = {
  path: "/de/datenschutz",
  title: "Datenschutz – myQR24",
  description:
    "Welche Daten beim Besuch dieser Website und bei der Nutzung eines Kontos anfallen, wo sie liegen und welche Rechte du hast.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Datenschutz",
      title: "Welche Daten wir verarbeiten",
      lead: "Diese Website setzt keine Cookies zu Analysezwecken und lädt keine Ressourcen von Drittanbietern.",
      content: `<ul class="check-list">
        <li><strong>Beim Seitenaufruf:</strong> technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, User-Agent), verarbeitet zur Auslieferung und Sicherheit.</li>
        <li><strong>Konto und TAG:</strong> E-Mail-Adresse, Passwort-Hash, Region, TAG-IDs, Inhalte, Freigaben, Laufzeiten.</li>
        <li><strong>Keine Werbung, keine Tracker, kein Profiling.</strong></li>
      </ul>`,
    })}
${section({
      eyebrow: "Speicherort",
      title: "Daten in der Region des Kontos",
      content: `<ul class="check-list">
        <li>Konto, TAG, Inhalte und Tarif liegen in der beim Konto gewählten Region (Europa oder Welt).</li>
        <li>Jede Region hat eigene Datenbanken und eigene Dateispeicher; es gibt keinen automatischen Wechsel.</li>
        <li>Preisstufen und Grenzen liegen als Konfiguration zentral und enthalten keine personenbezogenen Daten.</li>
      </ul>
      <p class="hint">Es werden keine bestimmten Rechenzentrumsstandorte oder Zertifizierungen zugesichert, die nicht belegt sind.</p>`,
    })}
${section({
      eyebrow: "Rechte",
      title: "Auskunft, Berichtigung, Löschung",
      content: `<ul class="check-list">
        <li>Auskunft, Berichtigung, Löschung und Einschränkung kannst du über die <a href="/de/kontakt">Kontaktseite</a> verlangen.</li>
        <li>Kontodaten werden nach Löschung des Kontos entfernt; gesetzliche Aufbewahrungspflichten bleiben unberührt.</li>
        <li>Inhalte eines TAGs löscht der Besitzer selbst; nach Ablauf von Test und Kulanz werden Medien automatisch entfernt.</li>
      </ul>`,
    })}
${section({
      eyebrow: "Verantwortlich",
      title: "Anbieter",
      content: operatorBlock(site),
    })}`;
  },
};

export const termsPage: Page = {
  path: "/de/agb",
  title: "AGB – myQR24",
  description:
    "Bedingungen für die Nutzung von myQR24: Stufen und Laufzeiten, Testphase, Übergabe, Verfügbarkeit und Verantwortung für Inhalte.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "AGB",
      title: "Bedingungen in Kurzfassung",
      lead: "Diese Fassung beschreibt das tatsächliche Verhalten der Plattform. Die rechtlich geprüfte Langfassung wird vor dem Produktivbetrieb ergänzt.",
      content: `<ol class="numbered">
        <li><strong>Leistung:</strong> Bereitstellung von TAG-IDs, Inhalten, Freigaben und Tarifmerkmalen über die Plattform.</li>
        <li><strong>Stufen und Laufzeit:</strong> Einmalzahlung je TAG; Laufzeit 24 Monate; Verlängerung um 36 Monate als eigener Vorgang. Kein Abo, keine automatische Abbuchung.</li>
        <li><strong>Testphase:</strong> Zehn TAGs je Konto, genau ein aktiver Test-Slot, kein Download. Nach Testende 14 Tage Frist, danach Löschung der Medien.</li>
        <li><strong>Übergabe:</strong> Der Besitz wechselt nur mit Bestätigung beider Seiten; die TAG-ID bleibt unverändert.</li>
        <li><strong>Inhalte:</strong> Für hochgeladene Inhalte ist der Besitzer verantwortlich. Rechtswidrige Inhalte werden gesperrt.</li>
        <li><strong>Verfügbarkeit:</strong> Wir bemühen uns um hohe Verfügbarkeit, sichern aber keine bestimmte Erreichbarkeit zu.</li>
        <li><strong>Änderungen:</strong> Preise und Grenzen können sich für Neuabschlüsse ändern; bestehende TAGs behalten ihre gespeicherten Grenzen.</li>
      </ol>`,
    })}
${section({
      eyebrow: "Kontakt",
      title: "Fragen zu den Bedingungen",
      content: `<p>Über die <a href="/de/kontakt">Kontaktseite</a> oder direkt im Konto: ${authLink(site, "login", { className: "btn-link", label: "Anmelden" })}</p>`,
    })}`;
  },
};
