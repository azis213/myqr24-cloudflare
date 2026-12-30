import { json, fail } from "./http";

/**
 * Tarifprojektion aus KV (Umsetzungsplan T4, Spezifikation §8.1).
 *
 * KV ist die einzige Quelle für Preise, Laufzeiten und Grenzen. Fehlt oder
 * bricht ein Dokument, antwortet die API `503 config_invalid` – es gibt
 * **keine** Default-Preise (Matrix 5.5).
 */

export interface TariffEnv {
  /** KV-Namespace `TAG_CONFIG`; ohne Binding ist die Projektion nicht möglich. */
  TAG_CONFIG?: KVNamespace;
}

interface RawTier {
  id?: unknown;
  label?: unknown;
  price?: unknown;
  order?: unknown;
  termMonths?: unknown;
  renewalMonths?: unknown;
  tagsPerAccount?: unknown;
  freeOnly?: unknown;
  recommended?: unknown;
}

interface RawFeatureConfig {
  features?: Record<
    string,
    {
      minTier?: unknown;
      runtime?: { free?: { unit?: unknown; value?: unknown } };
      limits?: Record<string, Record<string, unknown>>;
    }
  >;
  matrix?: unknown;
}

interface ProjectedTier {
  id: string;
  label: string;
  priceCents: number;
  order: number;
  termMonths: number | null;
  renewalMonths: number;
  /** Erlaubte eigene TAGs dieser Stufe (`price-tiers.tagsPerAccount`). */
  tagsPerAccount?: number;
  freeOnly?: boolean;
  recommended?: boolean;
  term?: { unit: "days" | "months"; value: number; label: string };
  limits?: Array<{ label: string }>;
  unavailable?: string[];
}

const TIER_IDS = ["free", "starter", "standard", "comfort", "premium", "all"] as const;
const ART_IDS = ["dynamic-link", "lost-found", "content-vault", "event"] as const;

/** Reihenfolge der Stufen; „nicht genannte Stufen erben von der niedrigeren". */
const TIER_RANK: Record<string, number> = {
  free: 0,
  starter: 1,
  standard: 2,
  comfort: 3,
  premium: 4,
  all: 5,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function formatStorage(megabytes: number): string {
  if (megabytes >= 1000) {
    const gb = megabytes / 1000;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1).replace(".", ",")} GB`;
  }
  return `${megabytes} MB`;
}

function formatVideo(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) return `Video bis ${seconds / 60} Min.`;
  return `Video bis ${seconds} s`;
}

/**
 * Übersetzt die Grenzen einer Stufe in Anzeigetexte. Unbekannte Schlüssel
 * werden weggelassen – lieber keine Zeile als eine falsche Zahl.
 */
export function limitLabels(limits: Record<string, unknown> | undefined): Array<{ label: string }> {
  if (!limits) return [];
  const result: Array<{ label: string }> = [];
  const push = (label: string) => result.push({ label });

  for (const [key, value] of Object.entries(limits)) {
    if (value === false) continue;
    switch (key) {
      case "media":
        if (typeof value === "number") push(`${value} Bilder`);
        break;
      case "storageMb":
        if (typeof value === "number") push(formatStorage(value));
        break;
      case "videoSeconds":
        if (typeof value === "number") push(formatVideo(value));
        break;
      case "documents":
        if (typeof value === "number") push(`${value} Dokumente`);
        break;
      case "blocks":
        if (typeof value === "number") push(`${value} Blöcke`);
        break;
      case "reportsPerDay":
        if (typeof value === "number") push(`${value} Meldungen/Tag`);
        break;
      case "targetChangesPerDay":
        if (typeof value === "number") push(`${value} Zielwechsel/Tag`);
        break;
      case "guestbook":
        if (value === true) push("Gästebuch");
        break;
      case "download":
        if (value === true) push("Download");
        break;
      case "chat":
        if (value === true) push("Chat");
        break;
      default:
        break;
    }
  }
  return result;
}

/** Grenzen, die ausdrücklich `false` sind, erscheinen als „kein …". */
export function unavailableLabels(limits: Record<string, unknown> | undefined): string[] {
  if (!limits) return [];
  const labels: Record<string, string> = { guestbook: "Gästebuch", download: "Download", chat: "Chat" };
  return Object.entries(limits)
    .filter(([, value]) => value === false)
    .map(([key]) => labels[key])
    .filter((label): label is string => typeof label === "string");
}

/**
 * Grenzen einer Stufe **mit Vererbung je Feature**: Die nächstniedrigere
 * aufgeführte Stufe liefert die Basis, die eigene Stufe überschreibt einzelne
 * Schlüssel. So erbt Comfort z. B. `videoSeconds` von Standard, ohne dass der
 * Wert doppelt in der Konfiguration steht.
 */
export function limitsForTier(
  limitsByTier: Record<string, Record<string, unknown>> | undefined,
  tierId: string,
): Record<string, unknown> | undefined {
  if (!limitsByTier) return undefined;
  const rank = TIER_RANK[tierId];
  if (rank === undefined) return limitsByTier[tierId];

  const lower = Object.keys(limitsByTier)
    .filter((id) => typeof TIER_RANK[id] === "number" && TIER_RANK[id] < rank)
    .sort((left, right) => TIER_RANK[right] - TIER_RANK[left]);

  const inherited = lower.length > 0 ? { ...limitsByTier[lower[0] as string] } : {};
  const merged = { ...inherited, ...(limitsByTier[tierId] ?? {}) };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function termLabel(unit: "days" | "months", value: number): string {
  if (unit === "months") return `${value} Monate`;
  return `${value} ${value === 1 ? "Tag" : "Tage"} Test`;
}

export interface TariffProjection {
  configVersion: number;
  currency: string;
  updatedAt: string;
  tiers: ProjectedTier[];
  addons?: Array<{ id: string; label: string; priceCents: number }>;
  matrix?: unknown;
}

/** Baut die Projektion aus den KV-Dokumenten; `null` bedeutet ungültig. */
export function projectTariffs(
  priceTiers: unknown,
  featureConfig: unknown,
  addons: unknown,
  art: string | undefined,
  now = new Date(),
): TariffProjection | null {
  if (!isRecord(priceTiers) || !Array.isArray(priceTiers.tiers)) return null;

  const configVersion = typeof priceTiers.configVersion === "number" ? priceTiers.configVersion : null;
  if (!configVersion || configVersion < 1) return null;

  const features = isRecord(featureConfig) ? (featureConfig as RawFeatureConfig).features : undefined;
  const artConfig = art && features && isRecord(features[art]) ? features[art] : undefined;
  const minimumRank = artConfig && typeof artConfig.minTier === "string" ? TIER_RANK[artConfig.minTier] : undefined;

  const tiers: ProjectedTier[] = [];
  for (const raw of priceTiers.tiers as RawTier[]) {
    if (!isRecord(raw)) continue;
    const id = typeof raw.id === "string" && (TIER_IDS as readonly string[]).includes(raw.id) ? raw.id : undefined;
    if (!id) continue;
    if (minimumRank !== undefined && id !== "free" && (TIER_RANK[id] ?? 99) < minimumRank) continue;

    const priceCents = typeof raw.price === "number" && raw.price >= 0 ? raw.price : null;
    if (priceCents === null) continue;

    const isFree = raw.freeOnly === true || id === "free";
    const termMonths = typeof raw.termMonths === "number" ? raw.termMonths : null;
    const limits = limitsForTier(artConfig?.limits, id);

    let term: ProjectedTier["term"];
    if (isFree) {
      const runtime = artConfig?.runtime?.free;
      if (runtime && typeof runtime.value === "number" && runtime.value > 0) {
        const unit = runtime.unit === "months" ? "months" : "days";
        term = { unit, value: runtime.value, label: termLabel(unit, runtime.value) };
      }
    } else if (termMonths && termMonths > 0) {
      term = { unit: "months", value: termMonths, label: termLabel("months", termMonths) };
    }

    const projected: ProjectedTier = {
      id,
      label: typeof raw.label === "string" && raw.label.length > 0 ? raw.label : id,
      priceCents,
      order: typeof raw.order === "number" ? raw.order : TIER_RANK[id] + 1,
      termMonths: isFree ? null : termMonths,
      renewalMonths: typeof raw.renewalMonths === "number" ? raw.renewalMonths : 0,
      ...(typeof raw.tagsPerAccount === "number" ? { tagsPerAccount: raw.tagsPerAccount } : {}),
      ...(isFree ? { freeOnly: true } : {}),
      ...(raw.recommended === true ? { recommended: true } : {}),
      ...(term ? { term } : {}),
    };

    const labels = limitLabels(limits);
    if (labels.length > 0) projected.limits = labels;
    const unavailable = unavailableLabels(limits);
    if (unavailable.length > 0) projected.unavailable = unavailable;
    tiers.push(projected);
  }

  if (tiers.length === 0) return null;

  const addonList =
    isRecord(addons) && Array.isArray(addons.addons)
      ? (addons.addons as Array<Record<string, unknown>>)
          .filter(
            (entry) =>
              typeof entry.id === "string" && typeof entry.label === "string" && typeof entry.price === "number",
          )
          .map((entry) => ({ id: entry.id as string, label: entry.label as string, priceCents: entry.price as number }))
      : [];

  return {
    configVersion,
    currency: typeof priceTiers.currency === "string" ? priceTiers.currency : "EUR",
    updatedAt: now.toISOString(),
    tiers: tiers.sort((left, right) => left.order - right.order),
    ...(addonList.length > 0 ? { addons: addonList } : {}),
    ...(isRecord(featureConfig) && (featureConfig as RawFeatureConfig).matrix
      ? { matrix: (featureConfig as RawFeatureConfig).matrix }
      : {}),
  };
}

/** `GET /api/v1/tariffs` – öffentlich und cachebar (Spezifikation §8.1). */
export async function getTariffs(request: Request, env: TariffEnv, now = new Date()): Promise<Response> {
  if (!env.TAG_CONFIG) {
    return fail(503, "config_invalid", "Die Tarif-Konfiguration ist nicht verfügbar.");
  }

  const url = new URL(request.url);
  const art = url.searchParams.get("art") ?? undefined;
  if (art && !(ART_IDS as readonly string[]).includes(art)) {
    return fail(400, "invalid_request", "art muss dynamic-link, lost-found, content-vault oder event sein.");
  }

  let priceTiers: unknown;
  let featureConfig: unknown;
  let addons: unknown;
  try {
    [priceTiers, featureConfig, addons] = await Promise.all([
      env.TAG_CONFIG.get("price-tiers", "json"),
      env.TAG_CONFIG.get("feature-config", "json"),
      env.TAG_CONFIG.get("addons", "json"),
    ]);
  } catch {
    return fail(503, "config_invalid", "Die Tarif-Konfiguration konnte nicht gelesen werden.");
  }

  const projection = projectTariffs(priceTiers, featureConfig, addons, art, now);
  if (!projection) {
    return fail(503, "config_invalid", "Die Tarif-Konfiguration ist unvollständig.");
  }

  return json(projection, 200, {
    "cache-control": "public, max-age=300, stale-while-revalidate=3600",
  });
}

