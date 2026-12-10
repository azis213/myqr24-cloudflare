/**
 * Regionskatalog und Regionsauflösung (Spezifikation Kapitel 3).
 *
 * Es gibt keine geografische Ableitung und keinen Fallback: die Region kommt
 * aus `?region=`, aus dem Cookie oder aus `WORKER_REGION`, und jede Region hat
 * genau eine Datenbank.
 */
import type { AccountEnv } from "./env";

export type RegionCode = "eu" | "us" | "world";
export type RegionSource = "query" | "cookie" | "worker";

export interface RegionDescriptor {
  code: RegionCode;
  label: string;
  flag: string;
}

export const REGION_COOKIE_NAME = "myqr24_account_region";

/** Anzeigereihenfolge im Regionsdialog. */
export const REGION_ORDER: readonly RegionCode[] = ["eu", "us", "world"];

export const REGION_CATALOG: Readonly<Record<RegionCode, RegionDescriptor>> = {
  eu: { code: "eu", label: "Europa", flag: "🇪🇺" },
  us: { code: "us", label: "USA", flag: "🇺🇸" },
  world: { code: "world", label: "Welt (übrige Regionen)", flag: "🌍" },
};

export function isRegionCode(value: unknown): value is RegionCode {
  return value === "eu" || value === "us" || value === "world";
}

/**
 * Parst `REGIONS_ENABLED`. `null` bedeutet ungültige Konfiguration (unbekannter
 * Code oder leere Liste); Duplikate und Leereinträge werden entfernt.
 */
export function parseRegionList(raw: string | undefined): RegionCode[] | null {
  if (typeof raw !== "string") {
    return null;
  }

  const seen = new Set<RegionCode>();

  for (const entry of raw.split(",")) {
    const code = entry.trim().toLowerCase();

    if (code === "") {
      continue;
    }

    if (!isRegionCode(code)) {
      return null;
    }

    seen.add(code);
  }

  if (seen.size === 0) {
    return null;
  }

  return REGION_ORDER.filter((code) => seen.has(code));
}

export interface RegionSelection {
  code: RegionCode;
  source: RegionSource;
  explicit: boolean;
}

export type RegionResolution =
  | { ok: true; selection: RegionSelection }
  | { ok: false; reason: "region_not_enabled" };

export interface ResolveRegionInput {
  query: string | null;
  cookie: string | null;
  enabled: readonly RegionCode[];
  workerRegion: RegionCode;
}

export function resolveRegion(input: ResolveRegionInput): RegionResolution {
  const query = typeof input.query === "string" ? input.query.trim().toLowerCase() : "";

  if (query !== "") {
    if (!isRegionCode(query) || !input.enabled.includes(query)) {
      /* Eine explizite Auswahl wird niemals stillschweigend ersetzt. */
      return { ok: false, reason: "region_not_enabled" };
    }

    return { ok: true, selection: { code: query, source: "query", explicit: true } };
  }

  const cookie = typeof input.cookie === "string" ? input.cookie.trim().toLowerCase() : "";

  if (cookie !== "" && isRegionCode(cookie) && input.enabled.includes(cookie)) {
    return { ok: true, selection: { code: cookie, source: "cookie", explicit: false } };
  }

  return { ok: true, selection: { code: input.workerRegion, source: "worker", explicit: false } };
}

export function regionBindingName(code: RegionCode): string {
  return `DB_${code.toUpperCase()}`;
}

/** Liefert die Datenbank der Region oder `null`; es gibt keinen Fallback. */
export function regionDatabase(env: AccountEnv, code: RegionCode): D1Database | null {
  if (code === "eu") return env.DB_EU ?? null;
  if (code === "us") return env.DB_US ?? null;
  return env.DB_WORLD ?? null;
}

/** Übrige aktivierte Regionen für den `retryWithRegion`-Hinweis. */
export function otherRegions(enabled: readonly RegionCode[], current: RegionCode): RegionCode[] {
  return enabled.filter((code) => code !== current);
}
