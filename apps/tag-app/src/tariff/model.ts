import type { TariffAddon, TariffModel, TariffTier, TagType, TagTier } from "../api/types";

/**
 * Tarif-Modell (Umsetzungsplan E-06 / Spezifikation §8).
 *
 * Eine Quelle für Preise, Laufzeiten und Grenzen – hier **rein** und ohne DOM,
 * damit TAG-App und (in T4b) die Startseite dieselbe Logik nutzen. Die Werte
 * kommen ausschließlich aus `/api/v1/tariffs` (KV), nie aus dem Code.
 */

export interface TariffTerm {
  unit: "days" | "months";
  value: number;
  label: string;
}

/** Mindeststufe je TAG-Art – muss zur `feature-config` passen (Server prüft). */
export const MIN_TIER_BY_ART: Record<TagType, TagTier> = {
  "lost-found": "starter",
  redirect: "starter",
  text: "starter",
  content: "standard",
  event: "standard",
};

const TIER_ORDER: Record<TagTier, number> = {
  free: 0,
  starter: 1,
  standard: 2,
  comfort: 3,
  premium: 4,
  all: 5,
};

export function tierRank(tier: TagTier): number {
  return TIER_ORDER[tier] ?? 99;
}

/** Preis in Euro, deutsch formatiert (`15 €`, `0 €`, `5,50 €`). */
export function formatPrice(cents: number, currency = "EUR"): string {
  const amount = Number.isFinite(cents) ? cents / 100 : 0;
  const formatted = new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return formatted;
}

export function formatTerm(term: TariffTerm | undefined): string {
  if (!term) return "";
  return term.label;
}

/**
 * Stufen, die zu einer TAG-Art passen: alle ab der Mindeststufe **plus** Free.
 * Fehlende Karten werden weggelassen, nicht deaktiviert (Spezifikation §6.4).
 */
export function applicableTiers(model: TariffModel, art?: TagType): TariffTier[] {
  const sorted = [...model.tiers].sort((left, right) => left.order - right.order || tierRank(left.id) - tierRank(right.id));
  if (!art) return sorted;
  const minimum = tierRank(MIN_TIER_BY_ART[art]);
  return sorted.filter((tier) => tier.freeOnly === true || tier.id === "free" || tierRank(tier.id) >= minimum);
}

/** Die empfohlene Karte (genau eine, aus der Konfiguration). */
export function recommendedTier(tiers: TariffTier[]): TariffTier | undefined {
  return tiers.find((tier) => tier.recommended === true);
}

export function tierById(model: TariffModel, id: string | null | undefined): TariffTier | undefined {
  if (!id) return undefined;
  return model.tiers.find((tier) => tier.id === id);
}

/** Anzeigename einer Stufe; unbekannte IDs werden nicht erfunden. */
export function tierLabel(model: TariffModel, id: string | null | undefined): string {
  return tierById(model, id)?.label ?? "";
}

export interface MatrixRow {
  feature: string;
  values: Array<{ tierId: string; label: string; value: string }>;
}

export interface MatrixGroup {
  label: string;
  rows: MatrixRow[];
}

/**
 * Matrixzeilen für die Vergleichstabelle. Fehlt die Matrix in der Konfiguration,
 * gibt es **keine** Zeilen – lieber nichts als erfundene Werte.
 */
export function matrixGroups(model: TariffModel, tiers: TariffTier[] = model.tiers): MatrixGroup[] {
  const groups = model.matrix?.groups;
  if (!groups) return [];
  return groups.map((group) => ({
    label: group.label,
    rows: group.rows.map((row) => ({
      feature: row.feature,
      values: tiers.map((tier) => ({
        tierId: tier.id,
        label: tier.label,
        value: row.values[tier.id] ?? "–",
      })),
    })),
  }));
}

/** Aktive Erweiterungen als Karten (Preis aus der Konfiguration). */
export function addonsOf(model: TariffModel): TariffAddon[] {
  return [...(model.addons ?? [])].sort((left, right) => left.priceCents - right.priceCents);
}

export interface ParsedTariffs {
  model: TariffModel | null;
  error?: "invalid_response" | "missing_tiers";
}

/**
 * Prüft die API-Antwort. Ohne `tiers` gibt es keine Tarife – dann zeigt die
 * Oberfläche einen Fehler und **keine** Karten (keine Default-Preise).
 */
export function parseTariffs(value: unknown): ParsedTariffs {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { model: null, error: "invalid_response" };
  const candidate = value as Partial<TariffModel>;
  if (typeof candidate.configVersion !== "number" || !Array.isArray(candidate.tiers) || candidate.tiers.length === 0) {
    return { model: null, error: "missing_tiers" };
  }
  return {
    model: {
      configVersion: candidate.configVersion,
      currency: typeof candidate.currency === "string" ? candidate.currency : "EUR",
      ...(typeof candidate.updatedAt === "string" ? { updatedAt: candidate.updatedAt } : {}),
      tiers: candidate.tiers,
      ...(Array.isArray(candidate.addons) ? { addons: candidate.addons } : {}),
      ...(candidate.matrix ? { matrix: candidate.matrix } : {}),
    },
  };
}
