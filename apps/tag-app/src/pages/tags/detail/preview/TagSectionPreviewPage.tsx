import { Link, useParams } from "react-router-dom";

/**
 * Vorschau für die noch nicht gebauten TAG-Bereiche.
 *
 * Die Seiten liegen unter `/accounts/tags/{tagId}/…`, sind über die
 * `/accounts`-Layout-Route sessiongeschützt und werden vom `TagLayout`
 * eingerahmt (Kopf + Tabs). Sie zeigen deshalb nur den Bereichsinhalt und
 * laden oder speichern nichts.
 */

export type TagSectionKey = "settings" | "content" | "ownership" | "dashboard";

interface SectionPreview {
  eyebrow: string;
  title: string;
  description: string;
  etappe: string;
  planned: string[];
}

const SECTIONS: Record<TagSectionKey, SectionPreview> = {
  settings: {
    eyebrow: "TAG-Einstellungen",
    title: "Einstellungen (Vorschau)",
    description:
      "Name, Region, Benachrichtigungen und Gefahrenzone werden hier bearbeitet. Diese Vorschau zeigt nur die Struktur – es wird noch nichts geladen oder gespeichert.",
    etappe: "T8",
    planned: [
      "Name und Beschreibung",
      "Region und Datenhaltung",
      "Benachrichtigungen je Ereignis",
      "Gefahrenzone: Laufzeit beenden, TAG löschen",
    ],
  },
  content: {
    eyebrow: "Inhalte",
    title: "Inhalte (Vorschau)",
    description:
      "Blöcke, Reihenfolge, Verlauf und Medien werden hier bearbeitet. Editor und Publish-Vertrag bestehen bereits; diese Seite verbindet sie später mit dem TAG.",
    etappe: "T6",
    planned: [
      "Blöcke und Reihenfolge",
      "Medien und Galerie",
      "Verlauf und Veröffentlichen",
      "Berechtigungen je Block",
    ],
  },
  ownership: {
    eyebrow: "Besitz",
    title: "Besitz & Übergabe (Vorschau)",
    description:
      "Besitzer, Besitzverlauf und Übergabe an eine andere Person. Die Daten liegen in `tag_ownership`; diese Vorschau zeigt nur die Struktur.",
    etappe: "T6",
    planned: [
      "Aktueller Besitzer",
      "Besitzverlauf",
      "TAG übergeben (Übergabe-PIN)",
      "Claim-Status",
    ],
  },
  dashboard: {
    eyebrow: "Dashboard",
    title: "Dashboard (Vorschau)",
    description:
      "Kennzahlen zu Aufrufen, Speicher und Laufzeit. Die Übersicht zeigt die Struktur bereits; das Dashboard bündelt später dieselben Daten als Deep-Link-Ziel.",
    etappe: "T6",
    planned: [
      "Aufrufe und Scans",
      "Speicher und Kontingent",
      "Laufzeit und Verlängerung",
      "Letzte Aktivitäten",
    ],
  },
};

export function TagSectionPreviewPage({ section }: { section: TagSectionKey }) {
  const { tagId = "" } = useParams();
  const preview = SECTIONS[section];

  return (
    <section className="panel" data-placeholder="true">
      <p className="eyebrow">{preview.eyebrow}</p>
      <h2>{preview.title}</h2>
      <p>{preview.description}</p>
      <p className="admin-note">
        Etappe <strong>{preview.etappe}</strong> des Umsetzungsplans. Diese Seite zeigt bereits die Struktur;
        die Inhalte folgen im nächsten Schritt.
      </p>
      <p className="admin-note">
        TAG-ID: <code>{tagId.toUpperCase()}</code>
      </p>
      <ul className="install-steps">
        {preview.planned.map((entry) => (
          <li key={entry}>{entry}</li>
        ))}
      </ul>
      <p>
        <Link className="button button-secondary" to={`/accounts/tags/${tagId}`}>
          ← Zum TAG
        </Link>
      </p>
    </section>
  );
}
