import { requireAccount, type AdminAuthEnv } from "./auth";
import { fail, json, readJsonBody } from "./http";
import { TAG_TYPES, type TagType, type TagTier } from "./tags";
import { defaultTagText } from "../tag-text";
import { countOwnedTags, ensureTagAccount, getTagAccount, resolveAccountTagLimit } from "./tag-features";

/**
 * TAG anlegen (Spezifikation §6.1–§6.3, Umsetzungsplan T22).
 *
 * **Ein Schritt, keine Wahl.** Der Client sendet höchstens einen Namen. Der
 * Server entscheidet alles andere:
 *
 * 1. **Ausgabe-Range** wählen: `range_type` `free`/`issuance`, Status
 *    `open`/`limited`, kleinste `start` zuerst.
 * 2. **Zähler atomar** ziehen: `counter < end − start + 1`, sonst
 *    `409 range_exhausted`. Kein ID-Vergabezähler in KV.
 * 3. `decoded = start + counter − 1` bilden und die ID im **Codec-Worker**
 *    verschlüsseln (`POST /api/v1/codec/encode`); ohne Codec gibt es keine ID.
 * 4. **Starttyp aus der Range** übernehmen (`tag_ranges.tag_type`) und den
 *    Initialtext daraus ableiten (§2.1.3).
 * 5. **Tarif aus dem Konto** (`free`/`premium`), Region aus der Identität,
 *    Status/Laufzeit aus `planCreation` (Free-Slot, sonst `draft`).
 *
 * Ohne Ausgabe-Range entsteht kein TAG (`503 issuance_unavailable`).
 */

export interface CreateTagEnv extends AdminAuthEnv {
  TAG_CONFIG?: KVNamespace;
  /** Oeffentliche App-Origin fuer den Default-Redirect (`/info/<tagId>`). */
  TAG_APP_ORIGIN?: string;
  /** `staging` = keine Feature-/Quota-Grenzen. */
  TAG_ENTITLEMENTS_MODE?: string;
  /** Privater Codec-Worker (Service-Binding). */
  CODEC?: Fetcher;
  /** Service-Key im Klartext (nur lokal) bzw. aus dem Secrets Store. */
  TAG_CODEC_API_KEY_S01?: string;
  CODEC_API_KEY?: { get(): Promise<string> };
  /** Injizierbar für deterministische Tests. */
  now?: () => Date;
}

export interface FeatureRuntime {
  minTier: TagTier;
  freeDays: number;
}

/**
 * Uebergang bis `feature-config.features` auf die neuen tagTypes umgestellt
 * ist: `redirect` nutzt den bisherigen `dynamic-link`-Eintrag, `content` den
 * `content-vault`-Eintrag, `text` den `lost-found`-Eintrag.
 */
const FEATURE_KEY: Record<TagType, string> = {
  redirect: "dynamic-link",
  text: "lost-found",
  content: "content-vault",
  "lost-found": "lost-found",
  event: "event",
};

/** Nur Sortierung, kein Preis- oder Grenzwert (die kommen aus KV). */
const DEFAULT_MIN_TIER: Record<TagType, TagTier> = {
  redirect: "starter",
  text: "starter",
  content: "standard",
  "lost-found": "starter",
  event: "standard",
};

/**
 * Liest `minTier` und die Free-Laufzeit eines TAG-Typs aus `feature-config`.
 * Fehlt die Laufzeit, antwortet die API `config_invalid` – keine erfundene Zahl.
 */
export function runtimeForType(featureConfig: unknown, tagType: TagType): FeatureRuntime | null {
  if (!featureConfig || typeof featureConfig !== "object" || Array.isArray(featureConfig)) return null;
  const features = (featureConfig as { features?: unknown }).features;
  if (!features || typeof features !== "object" || Array.isArray(features)) return null;
  const entry = (features as Record<string, unknown>)[FEATURE_KEY[tagType]];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;

  const runtime = (entry as { runtime?: unknown }).runtime;
  const free = runtime && typeof runtime === "object" ? (runtime as { free?: unknown }).free : undefined;
  const value = free && typeof free === "object" ? (free as { value?: unknown }).value : undefined;
  if (typeof value !== "number" || value <= 0) return null;

  return { minTier: DEFAULT_MIN_TIER[tagType], freeDays: Math.floor(value) };
}

/* --------------------------------------------------------------- Ausgabe */

export type CreateStatus = "active" | "dormant" | "draft";

/**
 * Entscheidet Status und Laufzeit – **ohne** Datenbank.
 *
 * Free: Slot frei → `active` mit Laufzeit aus `feature-config`; Slot belegt →
 * `dormant`. Bezahlt: immer `draft` bis zur Zahlung (Spezifikation §9.1).
 */
export function planCreation(input: {
  tier: TagTier;
  freeDays: number;
  slotBusy: boolean;
  now: Date;
}): { status: CreateStatus; validUntil?: string } {
  if (input.tier !== "free") return { status: "draft" };
  if (input.slotBusy) return { status: "dormant" };
  const validUntil = new Date(input.now.getTime() + input.freeDays * 86_400_000);
  return { status: "active", validUntil: validUntil.toISOString() };
}

interface ExistingTagRow {
  tag_id: string;
}

async function slotBusy(env: CreateTagEnv, sub: string): Promise<boolean> {
  const row = await env.APP_DB.prepare("SELECT tag_id FROM tag_test_slots WHERE account_sub = ?1 LIMIT 1")
    .bind(sub)
    .first<ExistingTagRow>();
  return row !== null;
}

/**
 * Fallback-Kontingent aus dem Tarif (`price-tiers.tagsPerAccount`), falls der
 * Account kein `tag-count`-Feature gebucht hat. Ohne Konfiguration gilt 3.
 */
async function tierTagLimit(env: CreateTagEnv, planId: string): Promise<number> {
  const document = env.TAG_CONFIG
    ? await env.TAG_CONFIG.get<{ tiers?: Array<{ id?: unknown; tagsPerAccount?: unknown }> }>("price-tiers", "json")
    : null;
  const tier = document?.tiers?.find((entry) => entry?.id === planId);
  const value = tier?.tagsPerAccount;

  return typeof value === "number" && value >= 0 ? value : 3;
}

/* --------------------------------------------------------------- Codec */

interface EncodeResponse {
  tag?: { id?: unknown; length?: unknown };
}

/** Verschlüsselt einen dekodierten Wert im privaten Codec-Worker. */
async function encodeViaCodec(env: CreateTagEnv, value: string, length: 6 | 8 | 10): Promise<string | null> {
  if (!env.CODEC) return null;

  let key = env.TAG_CODEC_API_KEY_S01 ?? "";
  if (!key && env.CODEC_API_KEY) key = await env.CODEC_API_KEY.get();
  if (!key) return null;

  try {
    const response = await env.CODEC.fetch("https://codec.internal/api/v1/codec/encode", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ value, length }),
    });
    if (!response.ok) return null;

    const body = (await response.json()) as EncodeResponse;
    const id = body?.tag?.id;

    return typeof id === "string" && /^[0-9a-z]{6,10}$/.test(id) && id.length === length ? id : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- Anlegen */

interface OutputRangeRow {
  range_id: string;
  length: number;
  start: string;
  end: string;
  tag_type: string | null;
}

const NAME_MAX = 60;

/**
 * Hebt eine Reservierung wieder auf – aber nur die **eigene**.
 *
 * `counter` ist der gezogene Offset (der Wert nach `counter + 1`). Nur wenn er
 * noch unverändert ist, wird zurückgezählt. So kann eine parallele Reservierung
 * nicht versehentlich freigegeben werden (§2.1.2, §6.2).
 */
async function releaseOffset(env: CreateTagEnv, rangeId: string, offset: number, now: string): Promise<void> {
  await env.APP_DB.prepare(
    "UPDATE tag_ranges SET counter = counter - 1, updated_at = ?3 WHERE range_id = ?1 AND counter = ?2",
  )
    .bind(rangeId, offset, now)
    .run();
}

/**
 * Nächste Ausgabe-Range: `free`/`issuance`, offen und **nicht erschöpft**.
 * Erschöpfte Ranges werden übersprungen, damit eine zweite Charge weiterläuft.
 */
async function selectIssuanceRange(env: CreateTagEnv): Promise<OutputRangeRow | null> {
  return env.APP_DB.prepare(
    `SELECT range_id, length, start, end, tag_type
       FROM tag_ranges
      WHERE range_type IN ('free', 'issuance') AND status IN ('open', 'limited')
        AND counter < (CAST(end AS INTEGER) - CAST(start AS INTEGER) + 1)
      ORDER BY CAST(start AS INTEGER) ASC
      LIMIT 1`,
  ).first<OutputRangeRow>();
}

/** Gibt es überhaupt eine (offene) Ausgabe-Range? Trennt `409` von `503`. */
async function hasIssuanceRange(env: CreateTagEnv): Promise<boolean> {
  const row = await env.APP_DB.prepare(
    "SELECT range_id FROM tag_ranges WHERE range_type IN ('free', 'issuance') AND status IN ('open', 'limited') LIMIT 1",
  ).first<{ range_id: string }>();
  return row !== null;
}

async function tagIdExists(env: CreateTagEnv, tagId: string): Promise<boolean> {
  const row = await env.APP_DB.prepare("SELECT tag_id FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId)
    .first<{ tag_id: string }>();
  return row !== null;
}

type AllocationResult =
  | { ok: true; tagId: string; counter: number }
  | { ok: false; response: Response };

/**
 * Zieht den nächsten Offset und verschlüsselt ihn (Spezifikation §6.2, Schritt 3–5).
 * Bei einer Kollision in `tag_routing` wird der nächste Offset genommen (max. 5).
 */
async function allocateTagId(
  env: CreateTagEnv,
  rangeId: string,
  start: bigint,
  limit: bigint,
  length: 6 | 8 | 10,
  createdAt: string,
): Promise<AllocationResult> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const next = await env.APP_DB.prepare(
      `UPDATE tag_ranges
          SET counter = counter + 1, updated_at = ?2
        WHERE range_id = ?1 AND counter < ?3
        RETURNING counter`,
    )
      .bind(rangeId, createdAt, Number(limit))
      .first<{ counter: number }>();

    if (!next || typeof next.counter !== "number") {
      return { ok: false, response: fail(409, "range_exhausted", "Die Ausgabe-Range ist erschöpft.") };
    }

    const tagId = await encodeViaCodec(env, (start + BigInt(next.counter) - 1n).toString(), length);

    if (!tagId) {
      await releaseOffset(env, rangeId, next.counter, createdAt);
      return { ok: false, response: fail(503, "codec_unavailable", "Die TAG-ID konnte nicht erzeugt werden.") };
    }

    if (!(await tagIdExists(env, tagId))) return { ok: true, tagId, counter: next.counter };
    // Kollision: Die ID ist bereits vergeben, der nächste Offset wird genommen.
  }

  return {
    ok: false,
    response: fail(503, "issuance_unavailable", "Nach mehreren Versuchen konnte keine freie TAG-ID erzeugt werden."),
  };
}

/** `POST /api/v1/tags { name?, tagType }` */
export async function createTag(request: Request, env: CreateTagEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length > NAME_MAX) {
    return fail(400, "validation_failed", "Höchstens 60 Zeichen.", "name");
  }

  // Der Typ kommt aus dem Request (Spezifikation 1.28, §2.1.2); ohne Angabe
  // gilt der Starttyp der Range.
  const requestedType =
    typeof body.tagType === "string" ? body.tagType : typeof body.tag_type === "string" ? body.tag_type : "";
  if (requestedType && !(TAG_TYPES as readonly string[]).includes(requestedType)) {
    return fail(400, "tag_type_invalid", "Diesen TAG-Typ gibt es nicht.", "tagType");
  }

  const identity = auth.context.identity;
  await ensureTagAccount(env, identity.sub);

  // Kontingent: gebuchtes Konto-Feature `tag-count`, sonst der Tarif-Wert.
  // Claims zählen nicht (`source != 'claim'`).
  const account = await getTagAccount(env, identity.sub);
  const planId = account?.plan ?? "free";
  const fallbackLimit = await tierTagLimit(env, planId);
  const { limit: tagLimit } = await resolveAccountTagLimit(env, identity.sub, fallbackLimit);
  const used = await countOwnedTags(env, identity.sub);

  if (used >= tagLimit) {
    return json(
      {
        error: {
          code: "tag_limit_reached",
          message: `Dein Kontingent von ${tagLimit} TAGs ist ausgeschöpft. Weitere TAGs gibt es über TAG-Pakete.`,
          details: { used, limit: tagLimit, plan: planId, free: 0 },
        },
      },
      409,
    );
  }

  const range = await selectIssuanceRange(env);

  if (!range) {
    // Es gibt Ranges, aber alle sind aufgebraucht → 409; sonst ist nichts
    // konfiguriert (503). Beides bleibt ein harter Fehler ohne halben TAG.
    return (await hasIssuanceRange(env))
      ? fail(409, "range_exhausted", "Die Ausgabe-Range ist erschöpft.")
      : fail(503, "issuance_unavailable", "Zurzeit können keine neuen TAGs ausgegeben werden.");
  }

  const tagType = (requestedType || range.tag_type || "redirect") as TagType;
  const featureConfig = env.TAG_CONFIG ? await env.TAG_CONFIG.get("feature-config", "json") : null;
  const runtime = runtimeForType(featureConfig, tagType);
  if (!runtime) return fail(503, "config_invalid", "Die Laufzeit dieses TAG-Typs ist nicht konfiguriert.");

  const length = range.length as 6 | 8 | 10;
  const start = BigInt(range.start);
  const limit = BigInt(range.end) - start + 1n;
  const now = env.now?.() ?? new Date();
  const createdAt = now.toISOString();

  const allocation = await allocateTagId(env, range.range_id, start, limit, length, createdAt);
  if (!allocation.ok) return allocation.response;
  const tagId = allocation.tagId;

  const region = identity.region === "world" ? "world" : "eu";

  // Tarif kommt aus dem Konto, nicht aus dem Request.
  const tier: TagTier = planId === "premium" ? "premium" : "free";
  const plan = planCreation({ tier, freeDays: runtime.freeDays, slotBusy: await slotBusy(env, identity.sub), now });
  const tagText = defaultTagText(env.TAG_APP_ORIGIN, tagId, tagType);

  const statements = [
    env.APP_DB.prepare(
      `INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode,
         access_version, content_revision, tag_type, region, display_name, tier, owner_sub,
         tag_text, created_at, updated_at)
       VALUES (?1, ?2, 'internal', NULL, 'public', 1, 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`,
    ).bind(tagId, plan.status, tagType, region, name || `Mein TAG ${tagId}`, tier, identity.sub, tagText, createdAt),
    env.APP_DB.prepare(
      "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?1, ?2, 'created', ?3)",
    ).bind(tagId, identity.sub, createdAt),
    env.APP_DB.prepare(
      "INSERT INTO tag_issuance (tag_id, block_id, source, issued_at) VALUES (?1, ?2, ?3, ?4)",
    ).bind(tagId, range.range_id, tier === "free" ? "free" : "manual", createdAt),
    env.APP_DB.prepare(
      "INSERT INTO tag_stats (tag_id, media_count, item_count, open_reports, participants, updated_at) VALUES (?1, 0, 0, 0, 0, ?2)",
    ).bind(tagId, createdAt),
  ];

  if (plan.status === "active" && plan.validUntil) {
    statements.push(
      env.APP_DB.prepare(
        `INSERT INTO tag_entitlements (tag_id, tier, source, config_version, valid_from, valid_until, renewal_count, status)
         VALUES (?1, ?2, 'free_block', 1, ?3, ?4, 0, 'active')`,
      ).bind(tagId, tier, createdAt, plan.validUntil),
    );
    statements.push(
      env.APP_DB.prepare("INSERT INTO tag_test_slots (account_sub, tag_id, granted_at) VALUES (?1, ?2, ?3)").bind(
        identity.sub,
        tagId,
        createdAt,
      ),
    );
  }

  try {
    await env.APP_DB.batch(statements);
  } catch {
    await releaseOffset(env, range.range_id, allocation.counter, createdAt);
    return fail(500, "issuance_unavailable", "Der TAG konnte nicht angelegt werden.");
  }

  return json(
    {
      tagId,
      status: plan.status,
      tier,
      tagType,
      region,
      rangeId: range.range_id,
      ...(plan.validUntil ? { validUntil: plan.validUntil } : {}),
    },
    201,
  );
}

/* -------------------------------------------------- Range-Info für die UI */

/**
 * `GET /api/v1/tags/issuance` – Range-Info der Anlege-Seite (§6.1).
 *
 * Zeigt nur, was die Oberfläche braucht: Starttyp, Mindesttarif und
 * Free-Laufzeit der aktiven Free-Range. `available: false` heißt: keine offene
 * Range mehr – das Anlegen antwortet dann `409 range_exhausted`.
 */
export async function getIssuanceInfo(request: Request, env: CreateTagEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const identity = auth.context.identity;
  await ensureTagAccount(env, identity.sub);

  const range = await selectIssuanceRange(env);
  if (!range) {
    return json({ available: false, tagType: null, minTier: null, freeDays: null, testSlotFree: false });
  }

  const tagType = (range.tag_type || "redirect") as TagType;
  const featureConfig = env.TAG_CONFIG ? await env.TAG_CONFIG.get("feature-config", "json") : null;
  const runtime = runtimeForType(featureConfig, tagType);

  return json({
    available: true,
    tagType,
    minTier: runtime?.minTier ?? DEFAULT_MIN_TIER[tagType],
    freeDays: runtime?.freeDays ?? null,
    testSlotFree: !(await slotBusy(env, identity.sub)),
  });
}
