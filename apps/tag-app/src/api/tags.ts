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

export interface IssuanceInfo {
  tagType: TagType;
  minTier: TagTier;
  freeDays: number;
  testSlotFree: boolean;
}

export interface CreateTagResponse {
  tagId: string;
  status: TagStatus;
  tier: TagTier;
  tagType: TagType;
  region: "eu" | "world";
  validUntil?: string;
}

/** Verfügbarkeit vor Schritt 4 (Free-Test-Slot, Mindeststufe). */
export async function fetchIssuance(tagType: TagType, fetchImpl: typeof fetch = fetch): Promise<IssuanceInfo> {
  return apiGet<IssuanceInfo>("/api/v1/tags/issuance", { tagType }, fetchImpl);
}

/**
 * TAG anlegen. Auch im Fixture-Modus geht das über die API: eine erfundene
 * `tagId` wäre schlimmer als ein Fehler.
 */
export async function createTag(
  payload: ReturnType<typeof buildCreatePayload>,
  fetchImpl: typeof fetch = fetch,
): Promise<CreateTagResponse> {
  return apiFetch<CreateTagResponse>("/api/v1/tags", { method: "POST", body: payload }, fetchImpl);
}

export interface BuildCreatePayloadInput {
  tagType: TagType;
  name: string;
  subtitle?: string;
  tier: TagTier;
  details: Record<string, unknown>;
  ownerPin?: string;
}

export function buildCreatePayload(input: BuildCreatePayloadInput) {
  return {
    tagType: input.tagType,
    name: input.name,
    ...(input.subtitle ? { subtitle: input.subtitle } : {}),
    tier: input.tier,
    details: input.details,
    ...(input.ownerPin ? { ownerPin: input.ownerPin } : {}),
  };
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

