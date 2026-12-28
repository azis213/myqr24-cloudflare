import { requireAccount, type AdminAuthEnv } from "./auth";
import { fail, json, readJsonBody } from "./http";
import { TAG_TYPES, TAG_TIERS, type TagType, type TagTier } from "./tags";
import { defaultTagText } from "../tag-text";
import { ensureTagAccount } from "./tag-features";

/**
 * TAG anlegen (Umsetzungsplan T5, Spezifikation §6).
 *
 * Der Server entscheidet alles, was der Client nicht entscheiden darf: Region
 * (aus dem Konto), Mindeststufe (aus `feature-config`), Test-Slot, Status und
 * Laufzeit. Der Client sendet nur Art, Name, Details und die gewünschte Stufe.
 */

export interface CreateTagEnv extends AdminAuthEnv {
  TAG_CONFIG?: KVNamespace;
  /** Oeffentliche App-Origin fuer den Default-Redirect (`/info/<tagId>`). */
  TAG_APP_ORIGIN?: string;
  /** `staging` = keine Feature-/Quota-Grenzen. */
  TAG_ENTITLEMENTS_MODE?: string;
  /** Injizierbar für deterministische Tests. */
  now?: () => Date;
  randomTagId?: () => string;
}

export interface TagDetails {
  date?: string;
  location?: string;
  targetUrl?: string;
  returnNote?: string;
  contactMethod?: string;
  category?: string;
  galleryMode?: "now" | "after";
  guestbook?: boolean;
}

export interface CreateTagInput {
  tagType: TagType;
  name: string;
  subtitle?: string;
  details: TagDetails;
  tier: TagTier;
  ownerPin?: string;
}

const TIER_RANK: Record<TagTier, number> = {
  free: 0,
  starter: 1,
  standard: 2,
  comfort: 3,
  premium: 4,
  all: 5,
};

/** Nur Sortierung, kein Preis- oder Grenzwert (die kommen aus KV). */
const DEFAULT_MIN_TIER: Record<TagType, TagTier> = {
  redirect: "starter",
  text: "starter",
  content: "standard",
  "lost-found": "starter",
  event: "standard",
};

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

  const minTierRaw = (entry as { minTier?: unknown }).minTier;
  const minTier =
    typeof minTierRaw === "string" && (TAG_TIERS as readonly string[]).includes(minTierRaw)
      ? (minTierRaw as TagTier)
      : DEFAULT_MIN_TIER[tagType];

  const runtime = (entry as { runtime?: unknown }).runtime;
  const free = runtime && typeof runtime === "object" ? (runtime as { free?: unknown }).free : undefined;
  const value = free && typeof free === "object" ? (free as { value?: unknown }).value : undefined;
  if (typeof value !== "number" || value <= 0) return null;

  return { minTier, freeDays: Math.floor(value) };
}

export interface ValidationIssue {
  code: string;
  field: string;
  message: string;
}

const NAME_MIN = 3;
const NAME_MAX = 60;
const SUBTITLE_MAX = 80;

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Feldprüfung je TAG-Art (Spezifikation §6.3); identisch zum Client. */
export function validateTagInput(
  input: unknown,
): { ok: true; value: CreateTagInput } | { ok: false; issue: ValidationIssue } {
  const body = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const tagTypeRaw = body.tagType ?? body.art;
  const tagType =
    typeof tagTypeRaw === "string" && (TAG_TYPES as readonly string[]).includes(tagTypeRaw)
      ? (tagTypeRaw as TagType)
      : null;
  if (!tagType) {
    return { ok: false, issue: { code: "validation_failed", field: "tagType", message: "Bitte wähle einen TAG-Typ." } };
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < NAME_MIN) {
    return { ok: false, issue: { code: "validation_failed", field: "name", message: "Bitte gib dem TAG einen Namen." } };
  }
  if (name.length > NAME_MAX) {
    return { ok: false, issue: { code: "validation_failed", field: "name", message: "Höchstens 60 Zeichen." } };
  }

  const subtitleRaw = typeof body.subtitle === "string" ? body.subtitle.trim() : "";
  if (subtitleRaw.length > SUBTITLE_MAX) {
    return { ok: false, issue: { code: "validation_failed", field: "subtitle", message: "Höchstens 80 Zeichen." } };
  }

  const details =
    body.details && typeof body.details === "object" && !Array.isArray(body.details)
      ? (body.details as Record<string, unknown>)
      : {};
  const text = (key: string): string => (typeof details[key] === "string" ? (details[key] as string).trim() : "");

  if (tagType === "event") {
    const date = text("date");
    if (!date) {
      return { ok: false, issue: { code: "validation_failed", field: "date", message: "Bitte nenne das Veranstaltungsdatum." } };
    }
    if (!Number.isFinite(Date.parse(date))) {
      return { ok: false, issue: { code: "validation_failed", field: "date", message: "Das Datum ist ungültig." } };
    }
  }

  if (tagType === "redirect") {
    const targetUrl = text("targetUrl");
    if (!targetUrl) {
      return { ok: false, issue: { code: "validation_failed", field: "targetUrl", message: "Bitte gib die Ziel-URL an." } };
    }
    if (!isHttpsUrl(targetUrl)) {
      return {
        ok: false,
        issue: { code: "validation_failed", field: "targetUrl", message: "Nur HTTPS-Adressen sind erlaubt." },
      };
    }
  }

  if (tagType === "lost-found") {
    if (text("returnNote").length < 10) {
      return {
        ok: false,
        issue: { code: "validation_failed", field: "returnNote", message: "Bitte beschreibe die Rückgabe in einem Satz." },
      };
    }
    if (!text("contactMethod")) {
      return {
        ok: false,
        issue: { code: "validation_failed", field: "contactMethod", message: "Ohne Kontaktweg kann dich niemand erreichen." },
      };
    }
  }

  const tierRaw = typeof body.tier === "string" ? body.tier : "free";
  if (!(TAG_TIERS as readonly string[]).includes(tierRaw)) {
    return { ok: false, issue: { code: "validation_failed", field: "tier", message: "Diese Stufe gibt es nicht." } };
  }

  const ownerPin = typeof body.ownerPin === "string" ? body.ownerPin.trim() : undefined;
  if (ownerPin !== undefined && ownerPin !== "" && !/^[0-9]{4,8}$/.test(ownerPin)) {
    return {
      ok: false,
      issue: { code: "validation_failed", field: "ownerPin", message: "Die PIN braucht 4 bis 8 Ziffern." },
    };
  }

  return {
    ok: true,
    value: {
      tagType,
      name,
      ...(subtitleRaw ? { subtitle: subtitleRaw } : {}),
      details: {
        ...(text("date") ? { date: text("date") } : {}),
        ...(text("location") ? { location: text("location") } : {}),
        ...(text("targetUrl") ? { targetUrl: text("targetUrl") } : {}),
        ...(text("returnNote") ? { returnNote: text("returnNote") } : {}),
        ...(text("contactMethod") ? { contactMethod: text("contactMethod") } : {}),
        ...(text("category") ? { category: text("category") } : {}),
        ...(details.galleryMode === "after"
          ? { galleryMode: "after" as const }
          : details.galleryMode === "now"
            ? { galleryMode: "now" as const }
            : {}),
        ...(details.guestbook === true ? { guestbook: true } : {}),
      },
      tier: tierRaw as TagTier,
      ...(ownerPin ? { ownerPin } : {}),
    },
  };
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

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/**
 * Sechs Zeichen aus `[0-9a-z]` – das Format der Plattform.
 *
 * Hinweis (Umsetzungsplan E-13): Die reguläre Ausgabe verschlüsselt einen
 * Zählerwert über den Codec-Worker. Solange dieser nicht angebunden ist,
 * entsteht die ID lokal mit Kollisionsprüfung in D1; das Format bleibt gleich.
 */
export function randomTagId(random: () => number = Math.random): string {
  let id = "";
  for (let index = 0; index < 6; index += 1) {
    id += BASE36[Math.floor(random() * BASE36.length)] ?? "0";
  }
  return id;
}

interface ExistingTagRow {
  tag_id: string;
}

async function tagIdExists(env: CreateTagEnv, tagId: string): Promise<boolean> {
  const row = await env.APP_DB.prepare("SELECT tag_id FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId)
    .first<ExistingTagRow>();
  return row !== null;
}

async function allocateTagId(env: CreateTagEnv, random: () => number): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = env.randomTagId ? env.randomTagId() : randomTagId(random);
    if (!/^[0-9a-z]{6}$/.test(candidate)) continue;
    if (!(await tagIdExists(env, candidate))) return candidate;
  }
  return null;
}

async function slotBusy(env: CreateTagEnv, sub: string): Promise<boolean> {
  const row = await env.APP_DB.prepare("SELECT tag_id FROM tag_test_slots WHERE account_sub = ?1 LIMIT 1")
    .bind(sub)
    .first<ExistingTagRow>();
  return row !== null;
}

/** `GET /api/v1/tags/issuance?tagType=` – Verfuegbarkeit vor Schritt 4. */
export async function getIssuance(request: Request, env: CreateTagEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const tagTypeRaw = url.searchParams.get("tagType") ?? url.searchParams.get("art") ?? "";
  if (!(TAG_TYPES as readonly string[]).includes(tagTypeRaw)) {
    return fail(400, "invalid_request", "Bitte gib einen gueltigen TAG-Typ an.", "tagType");
  }
  const tagType = tagTypeRaw as TagType;

  const featureConfig = env.TAG_CONFIG ? await env.TAG_CONFIG.get("feature-config", "json") : null;
  const runtime = runtimeForType(featureConfig, tagType);
  if (!runtime) return fail(503, "config_invalid", "Die Free-Laufzeit dieses TAG-Typs ist nicht konfiguriert.");

  return json({
    tagType,
    minTier: runtime.minTier,
    freeDays: runtime.freeDays,
    testSlotFree: !(await slotBusy(env, auth.context.identity.sub)),
  });
}


/** `POST /api/v1/tags` */
export async function createTag(request: Request, env: CreateTagEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const validated = validateTagInput(body);
  if (!validated.ok) return fail(400, validated.issue.code, validated.issue.message, validated.issue.field);
  const input = validated.value;

  const featureConfig = env.TAG_CONFIG ? await env.TAG_CONFIG.get("feature-config", "json") : null;
  const runtime = runtimeForType(featureConfig, input.tagType);
  if (!runtime) return fail(503, "config_invalid", "Die Laufzeit dieses TAG-Typs ist nicht konfiguriert.");

  if (input.tier !== "free" && TIER_RANK[input.tier] < TIER_RANK[runtime.minTier]) {
    return fail(400, "tier_too_low", "Diese Stufe passt nicht zu dieser TAG-Art.", "tier");
  }

  const now = env.now?.() ?? new Date();
  const identity = auth.context.identity;
  await ensureTagAccount(env, identity.sub);
  const region = identity.region === "world" ? "world" : "eu";
  const plan = planCreation({ tier: input.tier, freeDays: runtime.freeDays, slotBusy: await slotBusy(env, identity.sub), now });

  const tagId = await allocateTagId(env, Math.random);
  if (!tagId) return fail(503, "issuance_unavailable", "Zurzeit können keine neuen TAGs ausgegeben werden.");

  const createdAt = now.toISOString();
  const statements = [
    env.APP_DB.prepare(
      `INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode,
         access_version, content_revision, tag_type, region, display_name, subtitle, owner_sub, tier,
         tag_text, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, 'public', 1, 1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
    ).bind(
      tagId,
      plan.status,
      "internal",
      input.details.targetUrl ?? null,
      input.tagType,
      region,
      input.name,
      input.subtitle ?? null,
      identity.sub,
      input.tier,
      input.details.targetUrl ?? defaultTagText(env.TAG_APP_ORIGIN, tagId, input.tagType),
      createdAt,
    ),
    env.APP_DB.prepare(
      "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?1, ?2, 'created', ?3)",
    ).bind(tagId, identity.sub, createdAt),
    env.APP_DB.prepare(
      "INSERT INTO tag_issuance (tag_id, block_id, source, issued_at) VALUES (?1, ?2, ?3, ?4)",
    ).bind(tagId, `local-${region}`, input.tier === "free" ? "free" : "manual", createdAt),
    env.APP_DB.prepare(
      "INSERT INTO tag_stats (tag_id, media_count, item_count, open_reports, participants, updated_at) VALUES (?1, 0, 0, 0, 0, ?2)",
    ).bind(tagId, createdAt),
  ];

  if (plan.status === "active" && plan.validUntil) {
    statements.push(
      env.APP_DB.prepare(
        `INSERT INTO tag_entitlements (tag_id, tier, source, config_version, valid_from, valid_until, renewal_count, status)
         VALUES (?1, ?2, 'free_block', 1, ?3, ?4, 0, 'active')`,
      ).bind(tagId, input.tier, createdAt, plan.validUntil),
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
    return fail(500, "issuance_unavailable", "Der TAG konnte nicht angelegt werden.");
  }

  return json(
    {
      tagId,
      status: plan.status,
      tier: input.tier,
      tagType: input.tagType,
      region,
      ...(plan.validUntil ? { validUntil: plan.validUntil } : {}),
    },
    201,
  );
}

