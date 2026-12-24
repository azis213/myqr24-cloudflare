import type { TagType } from "../../../../api/types";

/**
 * Struktur der TAG-Übersicht je TAG-Art (Umsetzungsplan §8).
 *
 * Diese Liste beschreibt **nur das Gerüst**: Karten, Raster und Zeilen wie im
 * späteren Rendering, aber ohne Inhalte. Beim echten Rendering wird jedes
 * Panel mit `laterElementType` durch den passenden Renderer ersetzt.
 */

export type StructureKind =
  | "hero"
  | "text"
  | "metrics"
  | "window"
  | "gallery"
  | "documents"
  | "maintenance"
  | "notice"
  | "finder-form"
  | "contact"
  | "reports"
  | "finder-preview"
  | "target"
  | "preview"
  | "qr"
  | "validity"
  | "checklist"
  | "activity"
  | "participants"
  | "storage";

export interface StructurePanel {
  key: string;
  kind: StructureKind;
  title: string;
  /** Platzhalter (Bilder, Zeilen) im Gerüst. */
  slots?: number;
  /** Designer-Elementtyp, der später hier rendert. */
  laterElementType?: string;
  hint?: string;
}

export const STRUCTURES: Record<TagType, StructurePanel[]> = {
  event: [
    { key: "hero", kind: "hero", title: "Kopfbereich", laterElementType: "hero", hint: "Titelbild und Festname." },
    { key: "metrics", kind: "metrics", title: "Kennzahlen", hint: "Fotos, Videos, Tage online und Plätze." },
    { key: "window", kind: "window", title: "Zeitfenster", hint: "Ablauf vor dem Fest, Galerie nach dem Fest." },
    { key: "gallery", kind: "gallery", title: "Galerie", slots: 6, laterElementType: "gallery", hint: "Fotos erscheinen hier, sobald Gäste etwas geteilt haben." },
    { key: "documents", kind: "documents", title: "Dokumente", slots: 3, laterElementType: "documents", hint: "Speisekarte, Ablaufplan, Einladung." },
    { key: "checklist", kind: "checklist", title: "Vor dem Tag", hint: "Vier Dinge, die vorher erledigt sein sollten." },
    { key: "activity", kind: "activity", title: "Wann etwas ankam", hint: "Uploads pro Stunde und Tag." },
    { key: "participants", kind: "participants", title: "Wer dabei war", hint: "Wie viele Gäste etwas geteilt haben." },
    { key: "storage", kind: "storage", title: "TAG-Speicher", hint: "Belegter Speicher dieses TAGs." },
  ],
  text: [
    { key: "text", kind: "text", title: "Text", laterElementType: "text", hint: "Der Text, der beim Scan erscheint." },
    { key: "preview", kind: "preview", title: "Vorschau", hint: "So sieht der Scan aus." },
    { key: "qr", kind: "qr", title: "QR & Link", hint: "QR herunterladen oder Link teilen." },
  ],
  "content": [
    { key: "hero", kind: "hero", title: "Kopfbereich", laterElementType: "hero", hint: "Titelbild und Name." },
    { key: "text", kind: "text", title: "Beschreibung", laterElementType: "text", hint: "Freitext mit Formatierung." },
    { key: "gallery", kind: "gallery", title: "Galerie", slots: 6, laterElementType: "gallery", hint: "Bilder zum Gerät, zur Anleitung oder zur Sammlung." },
    { key: "documents", kind: "documents", title: "Dokumente", slots: 3, laterElementType: "documents", hint: "Rechnungen, Garantien, Anleitungen." },
    { key: "maintenance", kind: "maintenance", title: "Verlauf", slots: 3, laterElementType: "maintenance-history", hint: "Wartungen und Ereignisse in zeitlicher Reihenfolge." },
    { key: "storage", kind: "storage", title: "TAG-Speicher", hint: "Belegter Speicher dieses TAGs." },
  ],
  "lost-found": [
    { key: "notice", kind: "notice", title: "Rückgabehinweis", laterElementType: "finder-notice", hint: "Was Finder tun sollen, ohne deine Nummer zu sehen." },
    { key: "finder-form", kind: "finder-form", title: "Fund melden", laterElementType: "finder-form", hint: "Die Meldung läuft über den Dienst, nicht über deine Daten." },
    { key: "contact", kind: "contact", title: "Kontaktweg", laterElementType: "contact-channel", hint: "Nur intern sichtbar; Finder sehen ihn nie." },
    { key: "reports", kind: "reports", title: "Meldungen", slots: 5, hint: "Zeitpunkt, Kurztext und Status." },
    { key: "finder-preview", kind: "finder-preview", title: "Was Finder sehen", hint: "Vorschau der öffentlichen Seite." },
  ],
  "redirect": [
    { key: "target", kind: "target", title: "Ziel-URL", hint: "Wohin der Scan führt." },
    { key: "validity", kind: "validity", title: "Laufzeit", hint: "Gültig bis und Verlängerung." },
    { key: "preview", kind: "preview", title: "Vorschau", hint: "Zielhost und Vorschau-Link." },
    { key: "qr", kind: "qr", title: "QR & Link", hint: "QR herunterladen oder Link teilen." },
  ],
};

export function structureFor(tagType: TagType | null): StructurePanel[] {
  return (tagType ? STRUCTURES[tagType] : undefined) ?? STRUCTURES["content"];
}

/** Arten mit Medienanteil – nur dort gibt es einen Speicherbalken. */
export function hasStoragePanel(tagType: TagType | null): boolean {
  return structureFor(tagType).some((panel) => panel.kind === "storage");
}
