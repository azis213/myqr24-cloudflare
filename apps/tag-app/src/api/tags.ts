import { fixtureTagList } from "../mocks/adminFixtures";
import { usesFixtureData } from "../services/tagContentView";
import { apiFetch, apiGet } from "./client";
import type {
  TagType,
  TagDashboard,
  TagDetail,
  TagListResponse,
  TagRegion,
  TagStatus,
  TagTier,
} from "./types";
/**
 * Client für „Meine Tags" (Umsetzungsplan T3).
 *
 * Der Server filtert, gruppiert und zählt; der Client schickt nur Parameter und
 * zeigt die Antwort. Im Fixture-Modus (`VITE_TAG_APP_DATA_SOURCE=fixtures`,
 * im Testmodus immer) kommt die Antwort aus `mocks/adminFixtures`.
 */

export type TagSort = "updated" | "created" | "expiry" | "name" | "storage";

export interface TagListParams {
  q?: string;
  status?: TagStatus[];
  tagType?: TagType;
  region?: "eu" | "world";
  free?: boolean;
  sort?: TagSort;
  cursor?: string;
  limit?: number;
}

/** Query-String der Liste; leere Filter werden weggelassen. */
export function buildTagsQuery(params: TagListParams): Record<string, string | number | boolean | undefined> {
  return {
    q: params.q?.trim() || undefined,
    status: params.status && params.status.length > 0 ? params.status.join(",") : undefined,
    tagType: params.tagType,
    region: params.region,
    free: params.free ? "true" : undefined,
    sort: params.sort,
    cursor: params.cursor,
    limit: params.limit,
  };
}

/** Sichtbare Gruppen in fester Reihenfolge (Spezifikation §5.1). */
export const TAG_GROUP_ORDER = ["limit", "freeTest", "active", "draft", "expired", "suspended"] as const;
export type TagGroupKey = (typeof TAG_GROUP_ORDER)[number];

const GROUP_FOR_STATUS: Record<TagStatus, TagGroupKey> = {
  draft: "draft",
  dormant: "draft",
  active: "active",
  limited: "expired",
  expired: "expired",
  deletion_pending: "expired",
  deactivated: "suspended",
  suspended: "suspended",
};

export function groupForStatus(status: TagStatus): TagGroupKey {
  return GROUP_FOR_STATUS[status] ?? "expired";
}

export async function fetchTags(
  params: TagListParams = {},
  fetchImpl: typeof fetch = fetch,
): Promise<TagListResponse> {
  if (usesFixtureData()) return fixtureTagList;
  return apiGet<TagListResponse>("/api/v1/tags", buildTagsQuery(params), fetchImpl);
}

/* ---------------------------------------------------------------- Anlegen */

/**
 * Vorrat der aktiven Free-Range (`GET /api/v1/tags/issuance`).
 *
 * Der TAG-Typ dieser Range ist der Starttyp neuer TAGs (§2.1.2). `available:
 * false` heißt: Es gibt keine offene Ausgabe-Range mehr – das Anlegen antwortet
 * dann `409 range_exhausted`.
 */
export interface IssuanceInfo {
  available: boolean;
  tagType: TagType | null;
  minTier: TagTier | null;
  freeDays: number | null;
  testSlotFree: boolean;
}

/** Range-Info für die Anlege-Seite; ohne freie Range bleibt `available` false. */
export async function fetchIssuance(fetchImpl: typeof fetch = fetch): Promise<IssuanceInfo> {
  return apiGet<IssuanceInfo>("/api/v1/tags/issuance", undefined, fetchImpl);
}

export interface CreateTagResponse {
  tagId: string;
  status: TagStatus;
  tier: TagTier;
  tagType: TagType;
  region: "eu" | "world";
  rangeId?: string;
  validUntil?: string;
}

/**
 * TAG anlegen – **ein** Schritt (T22): Der Server wählt die Ausgabe-Range,
 * zieht den Zähler, verschlüsselt die ID und übernimmt Starttyp, Initialtext
 * und Tarif. Der Client sendet höchstens einen Namen.
 */
export async function createTag(
  input: { name?: string; tagType?: TagType } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<CreateTagResponse> {
  const body = {
    ...(input.name && input.name.trim() ? { name: input.name.trim() } : {}),
    ...(input.tagType ? { tagType: input.tagType } : {}),
  };
  return apiFetch<CreateTagResponse>("/api/v1/tags", { method: "POST", body }, fetchImpl);
}


/* ---------------------------------------------------------------- Detail */

/** Kopf und Eckdaten eines TAGs. */
export async function fetchTag(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagDetail> {
  return apiGet<TagDetail>(`/api/v1/tags/${encodeURIComponent(tagId)}`, undefined, fetchImpl);
}

/** Kennzahlen der Übersicht; fehlende Werte bedeuten „noch keine Daten". */
export async function fetchDashboard(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagDashboard> {
  return apiGet<TagDashboard>(`/api/v1/tags/${encodeURIComponent(tagId)}/dashboard`, undefined, fetchImpl);
}

export interface PatchTagInput {
  displayName?: string;
  subtitle?: string;
  details?: Record<string, unknown>;
  /** TAG-Text: Ziel-URL (redirect) oder Anzeigetext (text). */
  tagText?: string;
}

export async function patchTag(tagId: string, input: PatchTagInput, fetchImpl: typeof fetch = fetch): Promise<TagDetail> {
  return apiFetch<TagDetail>(
    `/api/v1/tags/${encodeURIComponent(tagId)}`,
    { method: "PATCH", body: input },
    fetchImpl,
  );
}

/** Setzt oder wechselt den TAG-Typ; ein Wechsel erfordert `reset: true` (löscht Inhalte). */
export async function setTagType(
  tagId: string,
  tagType: TagType,
  options: { reset?: boolean } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<TagDetail> {
  return apiFetch<TagDetail>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/type`,
    { method: "PUT", body: { tagType, ...(options.reset ? { reset: true } : {}) } },
    fetchImpl,
  );
}

/** Setzt den Betriebszustand: `active` (an) oder `deactivated` (pausiert). */
export async function setTagStatus(
  tagId: string,
  status: "active" | "deactivated",
  fetchImpl: typeof fetch = fetch,
): Promise<TagDetail> {
  return apiFetch<TagDetail>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/status`,
    { method: "PUT", body: { status } },
    fetchImpl,
  );
}

/** Loescht Inhalte/Dateien und setzt den TAG auf „undefiniert“. */
export async function resetTagType(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagDetail> {
  return apiFetch<TagDetail>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/type/reset`,
    { method: "POST", body: {} },
    fetchImpl,
  );
}

export interface TagAccountFeature {
  feature: string;
  value: number | null;
  unit: string | null;
  validFrom: string;
  validUntil: string | null;
  source: string;
}

export interface TagAccountResponse {
  accountSub: string;
  plan: "free" | "premium";
  status: "active" | "suspended";
  validUntil: string | null;
  /** Staging: alle Accounts Premium, keine Grenzen. */
  staging?: boolean;
  features: TagAccountFeature[];
}

/** Account-Eigenschaften (Plan, Status, Features mit Zeitraum). */
export async function fetchTagAccount(fetchImpl: typeof fetch = fetch): Promise<TagAccountResponse> {
  return apiGet<TagAccountResponse>("/api/v1/me/account", undefined, fetchImpl);
}

/** Löscht ein TAG; nur `draft` ist sofort löschbar. */
export async function deleteTag(tagId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  await apiFetch<void>(`/api/v1/tags/${encodeURIComponent(tagId)}`, { method: "DELETE" }, fetchImpl);
}

/* ----------------------------------------------------------------- Claim */

export interface ClaimTagResponse {
  status: "claimed";
  tagId: string;
  /** Nächster Schritt der Oberfläche, z. B. `open_tag`. */
  next?: string;
}

/**
 * Claim ausführen (`POST /api/v1/claim`, Spezifikation § 5.4).
 *
 * Der Client schickt nur TAG-ID und PIN. Die Range-Mitgliedschaft entscheidet
 * der Server über den dekodierten Wert; Fehler sind neutral (`claim_failed`),
 * damit die Oberfläche keine Rückschlüsse auf Existenz oder Zustand zulässt.
 */
export async function claimTag(
  tagId: string,
  pin: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClaimTagResponse> {
  return apiFetch<ClaimTagResponse>(
    "/api/v1/claim",
    { method: "POST", body: { tagId: tagId.trim().toLowerCase(), pin } },
    fetchImpl,
  );
}

/* -------------------------------------------------------------- Übergabe */

export interface TagClaimPinStatus {
  /** true = es gibt eine offene Claim-PIN für dieses TAG. */
  configured: boolean;
  expiresAt?: string;
}

export interface TagClaimPinGrant {
  /** Einmal-PIN im Klartext; der Server speichert nur den Hash. */
  pin: string;
  expiresAt: string;
}

/**
 * Übergabe-PIN erzeugen (`PUT /api/v1/tags/{tagId}/claim-pin`, Spezifikation
 * §11, Claiming-Spez §6.3).
 *
 * Ohne `pin` erzeugt der Server eine 8-stellige Zufalls-PIN; `expiresInDays`
 * steuert die Laufzeit (1…90, Default 14). Die PIN wird genau einmal
 * angezeigt; der TAG bleibt bis zum Claim beim Owner.
 */
export async function createTagClaimPin(
  tagId: string,
  options: { pin?: string; expiresInDays?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<TagClaimPinGrant> {
  const body = {
    ...(options.pin ? { pin: options.pin } : {}),
    ...(options.expiresInDays ? { expiresInDays: options.expiresInDays } : {}),
  };
  return apiFetch<TagClaimPinGrant>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/claim-pin`,
    { method: "PUT", body },
    fetchImpl,
  );
}

/** Status der Übergabe-PIN (nie PIN oder Hash). */
export async function fetchTagClaimPin(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagClaimPinStatus> {
  return apiGet<TagClaimPinStatus>(`/api/v1/tags/${encodeURIComponent(tagId)}/claim-pin`, undefined, fetchImpl);
}

/** Übergabe-PIN widerrufen: Der TAG ist danach nicht mehr claimbar. */
export async function revokeTagClaimPin(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagClaimPinStatus> {
  return apiFetch<TagClaimPinStatus>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/claim-pin`,
    { method: "DELETE" },
    fetchImpl,
  );
}

