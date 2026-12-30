/**
 * Datentypen der TAG-Verwaltung (Umsetzungsplan Kapitel 6).
 *
 * Die Typen beschreiben ausschließlich, was die API liefert. Sie enthalten
 * keine Preis- oder Quotenlogik: Stufen, Grenzen und Laufzeiten kommen immer
 * aus `/api/v1/tariffs` bzw. aus dem Dashboard des Servers.
 */

/** TAG-Typ (Preset) – verbindlich in Spezifikation §2. */
export type TagType = "redirect" | "text" | "content" | "lost-found" | "event";

/** Lebenszyklus eines TAGs (Spezifikation §10.2). */
export type TagStatus =
  | "draft"
  | "active"
  | "dormant"
  | "limited"
  | "expired"
  | "deletion_pending"
  | "deactivated"
  | "suspended";

/** Stufe eines TAGs. */
export type TagTier = "free" | "starter" | "standard" | "comfort" | "premium" | "all";

/** Region der Datenhaltung. */
export type TagRegion = "eu" | "world";

/** Eine Zeile aus `GET /api/v1/tags`. */
export interface TagListItem {
  tagId: string;
  tagType: TagType | null;
  displayName: string;
  subtitle?: string;
  status: TagStatus;
  tier: TagTier;
  region: TagRegion;
  createdAt: string;
  validUntil?: string;
  /** Verbleibende Tage; negativ nach Ablauf. */
  daysToExpiry?: number;
  mediaCount?: number;
  contentCount?: number;
  storageBytes?: number;
  storageLimitBytes?: number;
  thumbs?: string[];
  /** Hauptaktion der Kachel: `open`, `pay`, `details`. */
  action?: "open" | "pay" | "details";
  /** Gruppe der Liste (vom Server bestimmt). */
  group?: "limit" | "freeTest" | "active" | "draft" | "expired" | "suspended";
}

/** Gruppenzähler aus derselben Antwort (Spezifikation §5.1). */
export interface TagCounts {
  limit: number;
  freeTest: number;
  active: number;
  draft: number;
  expired: number;
  suspended: number;
}

export interface TagListResponse {
  items: TagListItem[];
  counts: TagCounts;
  nextCursor: string | null;
}

/** Kopf und Eckdaten eines TAGs (`GET /api/v1/tags/{tagId}`). */
export interface TagDetail {
  tagId: string;
  /** `null` bedeutet „undefiniert“ (zurueckgesetzt, Typ noch nicht gewaehlt). */
  tagType: TagType | null;
  /** Ziel-URL bzw. Anzeigetext; im Account aenderbar. */
  tagText?: string;
  /** Typspezifische Wizard-Felder (JSON). */
  details?: Record<string, unknown>;
  displayName: string;
  subtitle?: string;
  status: TagStatus;
  tier: TagTier;
  region: TagRegion;
  createdAt: string;
  validUntil?: string;
  daysToExpiry?: number;
  /** Ziel-URL bei `dynamic-link`. */
  targetUrl?: string;
  /** Kontaktweg bei `lost-found` (nie die Daten selbst). */
  contactMethod?: string;
}

/** Kennzahlen der Übersicht (`GET /api/v1/tags/{tagId}/dashboard`). */
export interface TagDashboard {
  daysToExpiry?: number;
  daysToEvent?: number;
  openReports?: number;
  reportsTotal?: number;
  mediaCount?: number;
  photos?: number;
  videos?: number;
  audio?: number;
  storageBytes?: number;
  storageLimitBytes?: number;
  views7d?: number;
  participants?: number;
  quota?: Array<{ feature: string; used: number; limit: number }>;
}

/** Eine Stufe aus `GET /api/v1/tariffs`. */
export interface TariffTier {
  id: TagTier;
  label: string;
  priceCents: number;
  order: number;
  termMonths: number | null;
  renewalMonths: number;
  freeOnly?: boolean;
  recommended?: boolean;
  term?: { unit: "days" | "months"; value: number; label: string };
  limits?: Array<{ label: string }>;
  unavailable?: string[];
}

export interface TariffAddon {
  id: string;
  label: string;
  priceCents: number;
}

/** Antwort von `GET /api/v1/tariffs`. */
export interface TariffModel {
  configVersion: number;
  currency: string;
  updatedAt?: string;
  tiers: TariffTier[];
  addons?: TariffAddon[];
  matrix?: {
    groups: Array<{
      label: string;
      rows: Array<{ feature: string; values: Record<string, string> }>;
    }>;
  };
}

/** Ein Beleg aus `GET /api/v1/payments`. */
export interface PaymentReceipt {
  intentId: string;
  tagId: string;
  product: string;
  tier?: string;
  addonId?: string;
  amountCents: number;
  currency: string;
  status: "created" | "pending" | "succeeded" | "declined" | "canceled" | "refunded";
  simulated: boolean;
  createdAt: string;
  settledAt?: string;
}
