/**
 * Account-Eigenschaften und Features (`tag_accounts`, `tag_features`).
 *
 * Ein Feature hat einen Zeitraum (`valid_from`/`valid_until`, `NULL` =
 * unbefristet) und optional einen Wert (`value`/`unit`). Es gilt entweder fuer
 * einen Account (Pool) oder ein TAG (eigenes Limit). Beide Ebenen werden
 * getrennt geprueft: der Pool begrenzt die Summe aller TAGs, das TAG-Feature
 * das einzelne TAG.
 */
export type FeatureUnit = "bytes" | "count" | "bool";

export interface TagAccount {
  accountSub: string;
  plan: "free" | "premium";
  status: "active" | "suspended";
  validUntil: string | null;
}

export interface TagFeature {
  id: string;
  accountSub: string | null;
  tagId: string | null;
  feature: string;
  value: number | null;
  unit: FeatureUnit | null;
  validFrom: string;
  validUntil: string | null;
  source: "purchase" | "free" | "manual" | "addon";
}

export interface FeatureLimits {
  accountPool: number | null;
  tagLimit: number | null;
  usedByTag: number;
  usedByAccount: number;
  /** `min(tagLimit, poolRest)`; `null` = unbegrenzt. */
  effective: number | null;
}

export interface FeatureEnv {
  APP_DB: D1Database;
  /** `staging` = keine Grenzen, alle Accounts Premium. */
  TAG_ENTITLEMENTS_MODE?: string;
}

function unlimited(env: FeatureEnv): boolean {
  return env.TAG_ENTITLEMENTS_MODE === "staging";
}

function placeholders(values: unknown[]): string {
  return values.map((_, index) => `?${index + 1}`).join(", ");
}

/** Legt den Account an, ohne bestehende Eigenschaften zu ueberschreiben. */
export async function ensureTagAccount(env: FeatureEnv, accountSub: string): Promise<void> {
  const now = new Date().toISOString();
  await env.APP_DB.prepare(
    "INSERT INTO tag_accounts (account_sub, plan, status, created_at, updated_at) VALUES (?1, 'free', 'active', ?2, ?2) ON CONFLICT(account_sub) DO NOTHING",
  ).bind(accountSub, now).run();
}

export async function getTagAccount(env: FeatureEnv, accountSub: string): Promise<TagAccount | null> {
  const row = await env.APP_DB.prepare(
    "SELECT account_sub, plan, status, valid_until FROM tag_accounts WHERE account_sub = ?1 LIMIT 1",
  ).bind(accountSub).first<{ account_sub: string; plan: string; status: string; valid_until: string | null }>();
  if (!row) return null;
  return {
    accountSub: row.account_sub,
    plan: row.plan === "premium" ? "premium" : "free",
    status: row.status === "suspended" ? "suspended" : "active",
    validUntil: row.valid_until,
  };
}

/** Aktiver Premium-Plan (Staging immer true). */
export async function accountPlanPremium(env: FeatureEnv, accountSub: string): Promise<boolean> {
  if (unlimited(env)) return true;
  const now = new Date().toISOString();
  const row = await env.APP_DB.prepare(
    "SELECT plan FROM tag_accounts WHERE account_sub = ?1 AND status = 'active' AND (valid_until IS NULL OR valid_until > ?2) LIMIT 1",
  ).bind(accountSub, now).first<{ plan: string }>();
  return row?.plan === "premium";
}

/** Aktives Feature (Account ODER TAG). Die blosse Existenz aktiviert es. */
export async function featureEnabled(
  env: FeatureEnv,
  accountSub: string,
  tagId: string | null,
  feature: string,
): Promise<boolean> {
  if (unlimited(env)) return true;
  const now = new Date().toISOString();
  const row = await env.APP_DB.prepare(
    `SELECT 1 AS present FROM tag_features
      WHERE feature = ?1 AND status = 'active'
        AND valid_from <= ?2 AND (valid_until IS NULL OR valid_until > ?2)
        AND (account_sub = ?3 OR (?4 IS NOT NULL AND tag_id = ?4))
      LIMIT 1`,
  ).bind(feature, now, accountSub, tagId).first<{ present: number }>();
  return row !== null;
}

interface FeatureRow {
  id: string;
  account_sub: string | null;
  tag_id: string | null;
  feature: string;
  value: number | null;
  unit: string | null;
  valid_from: string;
  valid_until: string | null;
  source: string;
}

function toFeature(row: FeatureRow): TagFeature {
  return {
    id: row.id,
    accountSub: row.account_sub,
    tagId: row.tag_id,
    feature: row.feature,
    value: row.value,
    unit: row.unit === "bytes" || row.unit === "count" || row.unit === "bool" ? row.unit : null,
    validFrom: row.valid_from,
    validUntil: row.valid_until,
    source:
      row.source === "purchase" || row.source === "free" || row.source === "addon" ? row.source : "manual",
  };
}

const ACTIVE = "status = 'active' AND valid_from <= ?1 AND (valid_until IS NULL OR valid_until > ?1)";

/** Aktive Features eines Accounts (Pool). */
export async function listAccountFeatures(env: FeatureEnv, accountSub: string): Promise<TagFeature[]> {
  const now = new Date().toISOString();
  const rows = await env.APP_DB.prepare(
    `SELECT id, account_sub, tag_id, feature, value, unit, valid_from, valid_until, source
       FROM tag_features WHERE account_sub = ?2 AND ${ACTIVE} ORDER BY feature, valid_from`,
  ).bind(now, accountSub).all<FeatureRow>();
  return (rows.results ?? []).map(toFeature);
}

/** Aktive Features eines TAGs (eigenes Limit). */
export async function listTagFeatures(env: FeatureEnv, tagId: string): Promise<TagFeature[]> {
  const now = new Date().toISOString();
  const rows = await env.APP_DB.prepare(
    `SELECT id, account_sub, tag_id, feature, value, unit, valid_from, valid_until, source
       FROM tag_features WHERE tag_id = ?2 AND ${ACTIVE} ORDER BY feature, valid_from`,
  ).bind(now, tagId).all<FeatureRow>();
  return (rows.results ?? []).map(toFeature);
}

function minimum(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * Loest die Grenzen fuer ein Feature auf: Account-Pool und TAG-Limit werden
 * getrennt geprueft; `effective = min(tagLimit, poolRest)`.
 */
export async function resolveFeatureLimits(
  env: FeatureEnv,
  accountSub: string,
  tagId: string,
  feature: string,
): Promise<FeatureLimits> {
  const now = new Date().toISOString();
  const usedTagRow = await env.APP_DB.prepare(
    "SELECT bytes FROM tag_quota_usage WHERE tag_id = ?1 AND feature = ?2 LIMIT 1",
  ).bind(tagId, feature).first<{ bytes: number }>();
  const usedByTag = usedTagRow?.bytes ?? 0;

  const usedAccountRow = await env.APP_DB.prepare(
    `SELECT COALESCE(SUM(q.bytes), 0) AS bytes
       FROM tag_quota_usage q
       JOIN tag_ownership o ON o.tag_id = q.tag_id AND o.revoked_at IS NULL
      WHERE o.account_sub = ?1 AND q.feature = ?2`,
  ).bind(accountSub, feature).first<{ bytes: number }>();
  const usedByAccount = usedAccountRow?.bytes ?? 0;

  if (unlimited(env)) {
    return { accountPool: null, tagLimit: null, usedByTag, usedByAccount, effective: null };
  }

  const poolRow = await env.APP_DB.prepare(
    `SELECT SUM(value) AS total FROM tag_features
      WHERE account_sub = ?2 AND feature = ?3 AND ${ACTIVE}`,
  ).bind(now, accountSub, feature).first<{ total: number | null }>();
  const tagRow = await env.APP_DB.prepare(
    `SELECT SUM(value) AS total FROM tag_features
      WHERE tag_id = ?2 AND feature = ?3 AND ${ACTIVE}`,
  ).bind(now, tagId, feature).first<{ total: number | null }>();

  const accountPool = typeof poolRow?.total === "number" ? poolRow.total : null;
  const tagLimit = typeof tagRow?.total === "number" ? tagRow.total : null;
  const poolRest = accountPool === null
    ? null
    : Math.max(0, accountPool - Math.max(0, usedByAccount - usedByTag));

  return {
    accountPool,
    tagLimit,
    usedByTag,
    usedByAccount,
    effective: minimum(tagLimit, poolRest),
  };
}

/** Feature-Name des Konto-Kontingents: Anzahl erlaubter eigener TAGs. */
export const TAG_COUNT_FEATURE = "tag-count";

/**
 * Erlaubte eigene TAGs eines Kontos: gebuchtes Feature `tag-count` (aktives
 * Fenster, höchster Wert) oder der Fallback aus dem Tarif.
 */
export async function resolveAccountTagLimit(
  env: FeatureEnv,
  accountSub: string,
  fallback: number,
): Promise<{ limit: number; source: "feature" | "fallback" }> {
  const now = new Date().toISOString();
  const row = await env.APP_DB.prepare(
    `SELECT value FROM tag_features WHERE account_sub = ?2 AND feature = ?3 AND ${ACTIVE}
      ORDER BY value DESC LIMIT 1`,
  )
    .bind(now, accountSub, TAG_COUNT_FEATURE)
    .first<{ value: number | null }>();

  const value = row?.value;
  return typeof value === "number" && value >= 0
    ? { limit: value, source: "feature" }
    : { limit: fallback, source: "fallback" };
}

/**
 * Zählt die eigenen TAGs eines Kontos. **Claims zählen nicht**: sie sind
 * vorab bezahlt oder verteilt (`tag_ownership.source = 'claim'`).
 */
export async function countOwnedTags(env: FeatureEnv, accountSub: string): Promise<number> {
  const row = await env.APP_DB.prepare(
    "SELECT COUNT(*) AS n FROM tag_ownership WHERE account_sub = ?1 AND source != 'claim' AND revoked_at IS NULL",
  )
    .bind(accountSub)
    .first<{ n: number }>();

  return typeof row?.n === "number" ? row.n : 0;
}

/** Setzt Plan/Status eines Accounts (Test-Admin/Backoffice). */
export async function setAccountPlan(
  env: FeatureEnv,
  accountSub: string,
  input: { plan: "free" | "premium"; validUntil?: string | null },
): Promise<void> {
  const now = new Date().toISOString();
  await env.APP_DB.prepare(
    `INSERT INTO tag_accounts (account_sub, plan, status, valid_until, created_at, updated_at)
     VALUES (?1, ?2, 'active', ?3, ?4, ?4)
     ON CONFLICT(account_sub) DO UPDATE SET plan = ?2, valid_until = ?3, updated_at = ?4`,
  ).bind(accountSub, input.plan, input.validUntil ?? null, now).run();
}

/** Setzt ein Feature (Account oder TAG) fuer einen Zeitraum (Test-Admin). */
export async function setFeature(
  env: FeatureEnv,
  input: {
    accountSub?: string;
    tagId?: string;
    feature: string;
    value?: number | null;
    unit?: FeatureUnit | null;
    validFrom?: string;
    validUntil?: string | null;
  },
): Promise<void> {
  const now = new Date().toISOString();
  const validFrom = input.validFrom ?? now;
  const accountSub = input.accountSub ?? null;
  const tagId = input.tagId ?? null;
  if ((accountSub === null) === (tagId === null)) {
    throw new Error("genau eine Ebene (accountSub oder tagId) angeben");
  }
  if (accountSub) await ensureTagAccount(env, accountSub);
  const id = `feat_${crypto.randomUUID()}`;

  await env.APP_DB.batch([
    env.APP_DB.prepare(
      "DELETE FROM tag_features WHERE feature = ?1 AND valid_from = ?2 AND ((account_sub IS NOT NULL AND account_sub = ?3) OR (tag_id IS NOT NULL AND tag_id = ?4))",
    ).bind(input.feature, validFrom, accountSub, tagId),
    env.APP_DB.prepare(
      `INSERT INTO tag_features
        (id, account_sub, tag_id, feature, value, unit, valid_from, valid_until, status, source, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'active', 'manual', ?9, ?9)`,
    ).bind(id, accountSub, tagId, input.feature, input.value ?? null, input.unit ?? null, validFrom, input.validUntil ?? null, now),
  ]);
}
