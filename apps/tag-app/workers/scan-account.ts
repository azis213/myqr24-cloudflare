import { requireAccount, type AdminAuthEnv } from "./admin/auth";
import { fail, isValidTagId, json, notFound, readJsonBody } from "./admin/http";

/**
 * Merkliste „Meine Scans" im Konto (Spezifikation 1.6, §3.7).
 *
 * Ein Eintrag besteht aus **Scan-URL** und **erstem Scan-Datum**. Die TAG-ID
 * wird aus dem Pfad `/t/<tagId>` abgeleitet; sie ist Join-Schlüssel zur lokalen
 * Scanlist, aber keine Spalte. Der Account ist damit unabhängig vom Geräte-Cache:
 * Fehlt der Cache-Eintrag, bleiben `lastOpenedAt`/`scannedAt` einfach leer.
 *
 * Regeln:
 * - nur Session (`requireAccount`), nie Besitz – die Merkliste ist persönlich
 * - nur Scan-Origins der Plattform (Loopback ausschließlich außerhalb Production)
 * - kanonische URL (`origin + /t/<tagId>`) verhindert Query-/Fragment-Rauschen
 * - Schreiben ist idempotent; bei mehreren Scans gewinnt das **früheste** Datum
 * - verwaiste Einträge (TAG in `tag_routing` gelöscht) entfernt der Lesepfad
 */

export interface ScanAccountEnv extends AdminAuthEnv {
  /** Exakte Umgebungsfreigabe; Production setzt den Wert nicht. */
  TAG_TEST_ADMIN_ENVIRONMENT?: string;
}

/** Obergrenze pro Konto; hält die Ableitungsschleifen klein. */
export const MAX_ACCOUNT_SCANS = 500;

const SCAN_PATH = /^\/t\/([0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})\/?$/;
/** Konfigurierte Scan-Origins (Production und Staging). */
const SCAN_ORIGINS = new Set(["https://p.myqr24.com", "https://s.myqr24.com"]);
const MAX_URL_LENGTH = 2048;
/** Toleranz für leicht vorgehende Geräteuhren. */
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
/** D1 bindet höchstens 100 Parameter je Query. */
const LOOKUP_CHUNK = 50;

export interface AccountScanItem {
  tagId: string;
  scanUrl: string;
  addedAt: string;
}

interface AccountScanRow {
  scan_url: string;
  added_at: string;
}

/** TAG-ID aus einer Scan-URL; `null`, wenn der Pfad nicht passt. */
export function tagIdFromScanUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return SCAN_PATH.exec(url.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Loopback und private IPv4 (lokaler Edge-Router im Docker-Stack). */
function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  return /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

/**
 * Prüft und kanonisiert eine Scan-URL.
 *
 * Erlaubt sind ausschließlich `https` auf den Plattform-Origins; Loopback darf
 * `http` sein, aber nur außerhalb von Production. Query und Fragment werden
 * verworfen, damit derselbe Scan immer dieselbe URL ergibt.
 */
export function canonicalScanUrl(
  value: unknown,
  env: { TAG_TEST_ADMIN_ENVIRONMENT?: string },
): { tagId: string; scanUrl: string } | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_URL_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;

  if (isLocalHost(url.hostname)) {
    if (env.TAG_TEST_ADMIN_ENVIRONMENT === "production") return null;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } else if (url.protocol !== "https:" || !SCAN_ORIGINS.has(url.origin)) {
    return null;
  }

  const match = SCAN_PATH.exec(url.pathname);
  if (!match) return null;
  const tagId = match[1]!;
  return { tagId, scanUrl: `${url.origin}/t/${tagId}` };
}

function normalizeAddedAt(value: unknown, now: Date): string {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed <= now.getTime() + MAX_FUTURE_SKEW_MS) {
      return new Date(parsed).toISOString();
    }
  }
  return now.toISOString();
}

async function accountRows(env: ScanAccountEnv, accountSub: string): Promise<AccountScanRow[]> {
  const result = await env.APP_DB.prepare(
    "SELECT scan_url, added_at FROM account_tag_scans WHERE account_sub = ?1 ORDER BY added_at ASC, scan_url ASC",
  )
    .bind(accountSub)
    .all<AccountScanRow>();
  return result.results ?? [];
}

async function deleteRow(env: ScanAccountEnv, accountSub: string, scanUrl: string): Promise<void> {
  await env.APP_DB.prepare("DELETE FROM account_tag_scans WHERE account_sub = ?1 AND scan_url = ?2")
    .bind(accountSub, scanUrl)
    .run();
}

/** Welche der IDs existieren noch? (Chunks wegen D1-Parameterlimit.) */
async function knownTagIds(env: ScanAccountEnv, tagIds: string[]): Promise<Set<string>> {
  const known = new Set<string>();
  for (let index = 0; index < tagIds.length; index += LOOKUP_CHUNK) {
    const chunk = tagIds.slice(index, index + LOOKUP_CHUNK);
    const placeholders = chunk.map((_, position) => `?${position + 1}`).join(", ");
    const result = await env.APP_DB.prepare(
      `SELECT tag_id FROM tag_routing WHERE tag_id IN (${placeholders})`,
    )
      .bind(...chunk)
      .all<{ tag_id: string }>();
    for (const row of result.results ?? []) known.add(row.tag_id);
  }
  return known;
}

/** `GET /api/v1/me/tag-scans` – Account zuerst, Cache ergänzt erst im Client. */
export async function listAccountScans(request: Request, env: ScanAccountEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;
  const accountSub = auth.context.identity.sub;

  const rows = await accountRows(env, accountSub);
  const seen = new Set<string>();
  const stale: string[] = [];
  const items: AccountScanItem[] = [];

  for (const row of rows) {
    const canonical = canonicalScanUrl(row.scan_url, env);
    if (!canonical) {
      // Unsauber gespeicherte Zeile (Altbestand): nicht ausliefern, aufräumen.
      stale.push(row.scan_url);
      continue;
    }
    if (seen.has(canonical.tagId)) {
      // Zweite URL-Variante desselben TAGs (Altbestand): frühester Eintrag gewinnt.
      stale.push(row.scan_url);
      continue;
    }
    seen.add(canonical.tagId);
    items.push({ tagId: canonical.tagId, scanUrl: canonical.scanUrl, addedAt: row.added_at });
  }

  const known = await knownTagIds(env, [...seen]);
  const visible = items.filter((item) => {
    if (known.has(item.tagId)) return true;
    const row = rows.find((candidate) => tagIdFromScanUrl(candidate.scan_url) === item.tagId);
    if (row) stale.push(row.scan_url);
    return false;
  });

  for (const scanUrl of stale) await deleteRow(env, accountSub, scanUrl);
  return json({ items: visible });
}

/** `PUT /api/v1/me/tag-scans/{tagId}` – idempotent, frühestes Datum gewinnt. */
export async function saveAccountScan(
  request: Request,
  env: ScanAccountEnv,
  tagId: string | undefined,
): Promise<Response> {
  if (!isValidTagId(tagId)) return notFound();

  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  const canonical = canonicalScanUrl(body?.scanUrl, env);
  if (!canonical) {
    return fail(400, "invalid_scan_url", "Die Scan-URL ist ungültig.", "scanUrl");
  }
  if (canonical.tagId !== tagId) {
    return fail(400, "invalid_scan_url", "Die Scan-URL gehört nicht zu diesem TAG.", "scanUrl");
  }

  const routingRow = await env.APP_DB.prepare("SELECT tag_id FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId)
    .first<{ tag_id: string }>();
  if (!routingRow || routingRow.tag_id !== tagId) return notFound();

  const accountSub = auth.context.identity.sub;
  const now = new Date();
  const requested = normalizeAddedAt(body?.addedAt, now);
  const rows = await accountRows(env, accountSub);

  const existing = rows.find((row) => tagIdFromScanUrl(row.scan_url) === tagId);
  if (existing) {
    const earliest = existing.added_at <= requested ? existing.added_at : requested;
    if (earliest !== existing.added_at) {
      await env.APP_DB.prepare(
        "UPDATE account_tag_scans SET added_at = ?1 WHERE account_sub = ?2 AND scan_url = ?3",
      )
        .bind(earliest, accountSub, existing.scan_url)
        .run();
    }
    return json({ tagId, scanUrl: existing.scan_url, addedAt: earliest, created: false });
  }

  if (rows.length >= MAX_ACCOUNT_SCANS) {
    return fail(409, "limit_reached", "Die Merkliste ist voll. Entferne zuerst einen Eintrag.");
  }

  await env.APP_DB.prepare(
    "INSERT INTO account_tag_scans (account_sub, scan_url, added_at) VALUES (?1, ?2, ?3)",
  )
    .bind(accountSub, canonical.scanUrl, requested)
    .run();
  return json({ tagId, scanUrl: canonical.scanUrl, addedAt: requested, created: true });
}

/** `DELETE /api/v1/me/tag-scans/{tagId}` – idempotent. */
export async function removeAccountScan(
  request: Request,
  env: ScanAccountEnv,
  tagId: string | undefined,
): Promise<Response> {
  if (!isValidTagId(tagId)) return notFound();

  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const accountSub = auth.context.identity.sub;
  const rows = await accountRows(env, accountSub);
  const matches = rows.filter((row) => tagIdFromScanUrl(row.scan_url) === tagId);
  for (const row of matches) await deleteRow(env, accountSub, row.scan_url);
  return json({ tagId, removed: matches.length > 0 });
}
