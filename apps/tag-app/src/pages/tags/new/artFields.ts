import type { TagType, TagTier } from "../../../api/types";

/**
 * TAG-Arten und Detailfelder (Umsetzungsplan T5, Spezifikation §6.2/§6.3).
 *
 * Diese Datei ist die **einzige** Stelle, an der die Felder je Art stehen.
 * Die Prüfung hier spiegelt die Serverregeln (`workers/admin/create.ts`) –
 * der Server prüft immer selbst.
 */

export interface ArtDefinition {
  id: TagType;
  label: string;
  subtitle: string;
  icon: string;
}

export const ART_DEFINITIONS: ArtDefinition[] = [
  { id: "event", label: "Veranstaltung", subtitle: "Fotos, Videos und Grüße von deinen Gästen", icon: "⚑" },
  { id: "content", label: "Inhalte", subtitle: "Alles, was bleiben soll: Anleitungen, Wartung, Dokumente", icon: "▤" },
  { id: "lost-found", label: "Lost & Found", subtitle: "Finder meldet sich, ohne deine Nummer zu sehen", icon: "⌕" },
  { id: "redirect", label: "Weiterleitung", subtitle: "Ein Link, der sich ändern darf", icon: "↗" },
  { id: "text", label: "Text", subtitle: "Ein einfacher Text, der beim Scan erscheint", icon: "¶" },
];

export function artDefinition(tagType: TagType): ArtDefinition {
  return ART_DEFINITIONS.find((entry) => entry.id === tagType) ?? ART_DEFINITIONS[0]!;
}

export type DetailFieldName =
  | "name"
  | "subtitle"
  | "date"
  | "location"
  | "targetUrl"
  | "returnNote"
  | "contactMethod"
  | "category"
  | "galleryMode"
  | "guestbook";

export interface DetailField {
  name: DetailFieldName;
  label: string;
  type: "text" | "date" | "url" | "textarea" | "select" | "checkbox";
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: Array<{ value: string; label: string }>;
  maxLength?: number;
}

/** Felder in der Reihenfolge, in der sie erscheinen. */
export function fieldsForArt(tagType: TagType): DetailField[] {
  const common: DetailField[] = [
    { name: "name", label: "Name", type: "text", required: true, maxLength: 60, placeholder: "z. B. Sylvester 2026" },
    { name: "subtitle", label: "Untertitel (optional)", type: "text", maxLength: 80, placeholder: "z. B. Familie und Freunde" },
  ];

  switch (tagType) {
    case "event":
      return [
        ...common,
        { name: "date", label: "Veranstaltungsdatum", type: "date", required: true },
        { name: "location", label: "Ort (optional)", type: "text", maxLength: 80 },
        {
          name: "galleryMode",
          label: "Galerie",
          type: "select",
          options: [
            { value: "now", label: "Sofort sichtbar" },
            { value: "after", label: "Erst nach dem Fest" },
          ],
        },
        { name: "guestbook", label: "Gästebuch aktivieren (ab Premium)", type: "checkbox" },
      ];
    case "content":
      return [
        ...common,
        {
          name: "category",
          label: "Kategorie (optional)",
          type: "select",
          options: [
            { value: "", label: "Keine Angabe" },
            { value: "wartung", label: "Wartung" },
            { value: "garantie", label: "Garantie" },
            { value: "sammlung", label: "Sammlung" },
            { value: "sonstiges", label: "Sonstiges" },
          ],
        },
        { name: "location", label: "Ort (optional)", type: "text", maxLength: 80 },
      ];
    case "lost-found":
      return [
        ...common,
        {
          name: "returnNote",
          label: "Rückgabehinweis für Finder",
          type: "textarea",
          required: true,
          maxLength: 300,
          placeholder: "z. B. Bitte am Schalter 2 abgeben oder hier melden.",
        },
        {
          name: "contactMethod",
          label: "Kontaktweg (nur intern)",
          type: "select",
          required: true,
          options: [
            { value: "form", label: "Formular im TAG (empfohlen)" },
            { value: "email", label: "E-Mail an mich" },
            { value: "phone", label: "Telefonanruf" },
          ],
          help: "Der Kontaktweg wird nie öffentlich angezeigt.",
        },
      ];
    case "redirect":
      return [
        ...common,
        { name: "targetUrl", label: "Ziel-URL", type: "url", required: true, placeholder: "https://…", help: "Nur HTTPS, kein myQR24-Host." },
      ];
    default:
      return common;
  }
}

export interface DraftFields {
  name: string;
  subtitle: string;
  date: string;
  location: string;
  targetUrl: string;
  returnNote: string;
  contactMethod: string;
  category: string;
  galleryMode: "now" | "after";
  guestbook: boolean;
}

export function emptyFields(): DraftFields {
  return {
    name: "",
    subtitle: "",
    date: "",
    location: "",
    targetUrl: "",
    returnNote: "",
    contactMethod: "form",
    category: "",
    galleryMode: "now",
    guestbook: false,
  };
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Prüft die Detailfelder einer Art und liefert Feldfehler.
 * Ein leeres Objekt bedeutet „weiter zum nächsten Schritt erlaubt".
 */
export function validateDetails(tagType: TagType, fields: DraftFields): Partial<Record<DetailFieldName, string>> {
  const errors: Partial<Record<DetailFieldName, string>> = {};
  const name = fields.name.trim();
  if (name.length < 3) errors.name = "Bitte gib dem TAG einen Namen.";
  else if (name.length > 60) errors.name = "Höchstens 60 Zeichen.";
  if (fields.subtitle.trim().length > 80) errors.subtitle = "Höchstens 80 Zeichen.";

  if (tagType === "event") {
    if (!fields.date) errors.date = "Bitte nenne das Veranstaltungsdatum.";
    else if (!Number.isFinite(Date.parse(fields.date))) errors.date = "Das Datum ist ungültig.";
  }

  if (tagType === "redirect") {
    const url = fields.targetUrl.trim();
    if (!url) errors.targetUrl = "Bitte gib die Ziel-URL an.";
    else if (!isHttpsUrl(url)) errors.targetUrl = "Nur HTTPS-Adressen sind erlaubt.";
  }

  if (tagType === "lost-found") {
    if (fields.returnNote.trim().length < 10) errors.returnNote = "Bitte beschreibe die Rückgabe in einem Satz.";
    if (!fields.contactMethod) errors.contactMethod = "Ohne Kontaktweg kann dich niemand erreichen.";
  }

  return errors;
}

/** Baut den API-Body aus den Feldern (kein Preis, keine Region). */
export function createPayload(tagType: TagType, fields: DraftFields, tier: TagTier, ownerPin?: string) {
  return {
    tagType,
    name: fields.name.trim(),
    ...(fields.subtitle.trim() ? { subtitle: fields.subtitle.trim() } : {}),
    tier,
    details: {
      ...(tagType === "event" && fields.date ? { date: fields.date } : {}),
      ...(tagType === "event" ? { galleryMode: fields.galleryMode } : {}),
      ...(tagType === "event" && fields.guestbook ? { guestbook: true } : {}),
      ...(fields.location.trim() ? { location: fields.location.trim() } : {}),
      ...(tagType === "redirect" && fields.targetUrl.trim() ? { targetUrl: fields.targetUrl.trim() } : {}),
      ...(tagType === "lost-found" && fields.returnNote.trim() ? { returnNote: fields.returnNote.trim() } : {}),
      ...(tagType === "lost-found" && fields.contactMethod ? { contactMethod: fields.contactMethod } : {}),
      ...(tagType === "content" && fields.category ? { category: fields.category } : {}),
    },
    ...(ownerPin ? { ownerPin } : {}),
  };
}

