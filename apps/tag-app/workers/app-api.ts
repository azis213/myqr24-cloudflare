import { Hono } from "hono";
import { parseContentId } from "./content-id";
import { globalItemVariantKey, tagContentFileKey, tagItemVariantKey } from "./content-paths";
import { deleteContentItem, loadItemsByElement, moderateContentItem, readContentItem, readElementItems, uploadContentItem, type UploadCredential } from "./tag-content/items";
import { ELEMENT_DISPLAY_MODE, PRINCIPALS, type Principal } from "./tag-content/limits";
import { elementActions, slotCapacity } from "./tag-content/actions";
import { hashPin, verifyPinHash } from "./pin-hash";
import { resolveAccountSession } from "./account-session";
import { requireOwner } from "./admin/auth";
import {
  API_KEY_PRINCIPALS,
  IS_VISIBILITY,
  allowedPrincipalsForScope,
  isPrincipalAllowed,
  isVisibleToPrincipal,
  principalFromScope,
  type Visibility,
} from "./tag-content/principal";
import { publishTagContent } from "./tag-content/publish";
import { getTagContentDocument, getTagContentSource } from "./tag-content/read";
import { createTag, getIssuanceInfo } from "./admin/create";
import { deleteTag, getTagDashboard, getTagDetail, patchTag } from "./admin/detail";
import { setTagStatus } from "./admin/tag-status";
import { createTagClaimPin, getTagClaimPin, revokeTagClaimPin } from "./admin/handover";
import { resetTagType, setTagType } from "./admin/tag-type";
import { ensureTagAccount, getTagAccount, listAccountFeatures, listTagFeatures } from "./admin/tag-features";
import { createPurchase, listPayments, simulatePayment } from "./admin/payments";
import { listTags } from "./admin/tags";
import { addCollectionScan, listCollectionScans, removeCollectionScan } from "./collection-scans";
import { getTariffs } from "./admin/tariffs";
import { handleTagTestAdminRequest } from "./tag-test-admin";
import { defaultTagText, type TagType } from "./tag-text";
import { TAG_TYPES } from "./admin/tags";

const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;
const VARIANT = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BOOTSTRAP_TTL_SECONDS = 60;
/** Sitzungsdauer des öffentlichen Zugangs (ohne PIN). PIN-Sitzungen folgen dem Owner. */
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const MIN_SESSION_TTL_SECONDS = 300;
const MAX_SESSION_TTL_SECONDS = 60 * 60 * 24 * 90;
/** Erlaubte Stufen für die Owner-Einstellung (1 h … 90 Tage). */
const SESSION_TTL_STEPS = [3600, 21600, 86400, 604800, 2592000, 7776000] as const;
/** Scan-Quittung: erlaubt den PIN-Reentry ohne neuen Scan (Spezifikation 1.2, §2.6). */
const SCAN_RECEIPT_TTL_SECONDS = 60 * 60 * 24 * 180;
const LEGACY_ACCESS_COOKIE = "myqr24_tag_access";
const ACCESS_COOKIE_PREFIX = "myqr24_tag_access_";
const SCAN_RECEIPT_COOKIE_PREFIX = "myqr24_tag_scan_";
const MAX_FAILED_PIN_ATTEMPTS = 5;
const PIN_LOCK_SECONDS = 15 * 60;

export type ProtectionMode = "public" | "pin_required" | "login_required" | "closed";
export type TargetType = "internal" | "external";

/** Secrets-Store-Bindung: liefert den Wert erst beim Lesen (`.get()`). */
interface SecretBinding {
  get(): Promise<string>;
}

export interface AppApiEnv {
  APP_DB: D1Database;
  PRIVATE_CONTENT: R2Bucket;
  APP_BOOTSTRAP_SECRET_S01: string;
  APP_PIN_PEPPER_S01: string;
  APP_MEDIA_SIGNER_KEY_S01: string;
  /** Privater Codec-Worker; fehlt die Bindung, antwortet der Claim fail-closed. */
  CODEC?: Fetcher;
  /** Store-Binding auf `TAG_CODEC_API_KEY_S01` (liefert `.get()`). */
  CODEC_API_KEY?: SecretBinding;
  /** Fallback fuer lokale Tests und Deployments ohne Store-Binding. */
  TAG_CODEC_API_KEY_S01?: string;
  /** Oeffentliche App-Origin fuer Default-Redirects (`/info/<tagId>`). */
  TAG_APP_ORIGIN?: string;
  /** `all` (Staging) oder `premium` (Produktion) fuer den Typ-Wechsel. */
  TAG_TYPE_CHANGE_MODE?: string;
  /** `staging` = keine Feature-/Quota-Grenzen, alle Accounts Premium. */
  TAG_ENTITLEMENTS_MODE?: string;
  /** Claiming (apps/tag-app/docs/Tag-Claiming-Spezifikation.md § 6.3). */
  CLAIM_TAG_LOCK_SECONDS?: string;
  CLAIM_CLIENT_LOCK_SECONDS?: string;
  CLAIM_MAX_ATTEMPTS_PER_TAG?: string;
  /** Eigener Admin-Key (Produktion); Staging nutzt den Test-Admin-Key. */
  CLAIM_ADMIN_KEY_S01?: string;
  /** Publisher-Secret für `PUT /api/v1/tags/{tagId}/content`; fehlt es, ist der Pfad deaktiviert. */
  APP_CONTENT_PUBLISH_KEY_S01?: string;
  /** Server-to-server Content-Item upload/delete key; never sent to browser code. */
  TAG_CONTENT_API_KEY_S01?: string;
  /** Dedicated test-only routing admin key; configured only on staging worker. */
  TAG_TEST_ADMIN_KEY_S01?: string;
  /** Exact environment gate; production does not set this binding. */
  TAG_TEST_ADMIN_ENVIRONMENT?: string;
  /** Basis-URL der account-app für die Verwaltungs-Session (Umsetzungsplan E-03). */
  ACCOUNT_API?: string;
  /** Zahlungsmodus: `simulated` (Staging), `manual` (Produktion). */
  PAYMENT_MODE?: string;
  /** KV `TAG_CONFIG`: Preise, Grenzen, Vorratsblöcke (Definition, kein Zustand). */
  TAG_CONFIG?: KVNamespace;
  /** HMAC-Secret für Zahlungsereignisse (Simulator/Anbieter). */
  PAYMENT_WEBHOOK_SECRET?: string;
  MEDIA_SIGNER: Fetcher;
}

interface RoutingRecord {
  tag_id: string;
  status: "active" | "suspended" | "deactivated" | "expired";
  target_type: TargetType;
  protection_mode: ProtectionMode;
  access_version: number;
  content_revision: number;
  tag_type: TagType | null;
  tag_text: string | null;
  tag_details: string | null;
}

interface AccessSession {
  id: string;
  tag_id: string;
  access_version: number;
  scope: "public" | "pin" | "login";
  expires_at: string;
  revoked_at: string | null;
  /** PIN-Stand bei Ausstellung; ein PIN-Wechsel entwertet die Sitzung sofort. */
  pin_version: number;
}

interface ScanReceiptRow {
  id: string;
  tag_id: string;
  access_version: number;
  expires_at: string;
  revoked_at: string | null;
}

interface PinCredentialRow {
  pin_hash: string;
  pin_version: number;
  session_ttl_seconds: number;
}

interface ContentRow {
  tag_numeric_id: number;
  tag_base36_id: string;
  content_revision: number;
  content_file: string;
  content_sha256: string;
  content_bytes: number;
  content_type: string;
}

interface ContentElementRow {
  content_element_id: string;
  content_element_type: string;
  display_order: number;
  visibility: ElementVisibility;
}

interface ContentDocument {
  schema: "myqr24-tag-content-v2";
  tagNumericId: string;
  tagId: string;
  revision: number;
  view: Record<string, unknown>;
  /** Seit `D-14`: vollständige Element-Nutzlasten im Tag-Dokument. */
  elements: unknown;
}

type ElementVisibility = Visibility;

interface LoadedElement {
  id: string;
  type: string;
  displayOrder: number;
  visibility: ElementVisibility;
  /** `single`: Die PWA zeigt genau ein Item (das neueste sichtbare). */
  displayMode: "single" | "all";
  payload: Record<string, unknown>;
}

interface LoadedContent {
  document: ContentDocument;
  elements: LoadedElement[];
  tagNumericId: number;
  contentSha256: string;
}

interface MediaVisibilityRow {
  content_id: number;
  scope: "tag" | "global";
  owner_tag_numeric_id: number | null;
  content_type: string;
  element_visibility: ElementVisibility;
  assignment_visibility: ElementVisibility;
}

function json(body: Record<string, unknown>, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers },
  });
}

function neutral(status = 404): Response {
  return new Response("Not Found", {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

/* ------------------------------------------------------- Cookies je TAG */

function accessCookieName(tagId: string): string {
  return `${ACCESS_COOKIE_PREFIX}${tagId}`;
}

function receiptCookieName(tagId: string): string {
  return `${SCAN_RECEIPT_COOKIE_PREFIX}${tagId}`;
}

function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

function sessionCookie(tagId: string, token: string, ttlSeconds: number): string {
  return `${accessCookieName(tagId)}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${ttlSeconds}`;
}

function receiptCookie(tagId: string, token: string, ttlSeconds: number): string {
  return `${receiptCookieName(tagId)}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${ttlSeconds}`;
}

function expiredCookie(name: string): string {
  return `${name}=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0`;
}

function cookieHeaders(cookies: string[], contentType?: string): Headers {
  const headers = new Headers({ "cache-control": "no-store", "x-content-type-options": "nosniff" });
  if (contentType) headers.set("content-type", contentType);
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return headers;
}

/** Antwort mit mehreren `Set-Cookie`-Headern (Session und Scan-Quittung). */
function jsonWithCookies(body: Record<string, unknown>, status: number, cookies: string[]): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: cookieHeaders(cookies, "application/json; charset=utf-8"),
  });
}

/** Owner-Vorgabe auf den erlaubten Bereich begrenzen; Unplausibles fällt auf den Default. */
function clampSessionTtl(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= MIN_SESSION_TTL_SECONDS && value <= MAX_SESSION_TTL_SECONDS
    ? value
    : DEFAULT_SESSION_TTL_SECONDS;
}

function isAllowedTtl(value: number): boolean {
  return (SESSION_TTL_STEPS as readonly number[]).includes(value);
}

const app = new Hono<{ Bindings: AppApiEnv }>();

app.use("*", async (c, next) => {
  if (c.req.method === "HEAD") return neutral();

  await next();
  c.res.headers.set("cache-control", "no-store");
  c.res.headers.set("x-content-type-options", "nosniff");
});

app.notFound(() => neutral());
app.onError(() => neutral(500));

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index++) result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return result === 0;
}

function isVisibleToScope(visibility: ElementVisibility, scope: AccessSession["scope"]): boolean {
  return isVisibleToPrincipal(visibility, principalFromScope(scope));
}

const FORBIDDEN_STORAGE_KEYS = new Set(["object_key", "objectKey", "r2_key", "r2Key"]);

function containsStorageKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || !value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((entry) => containsStorageKey(entry, depth + 1));
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_STORAGE_KEYS.has(key)) return true;
    if (containsStorageKey(child, depth + 1)) return true;
  }
  return false;
}

function isContentDocument(value: unknown, row: ContentRow): value is ContentDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<ContentDocument>;
  return document.schema === "myqr24-tag-content-v2"
    && document.tagId === row.tag_base36_id
    && document.tagNumericId === String(row.tag_numeric_id)
    && document.revision === row.content_revision
    && !!document.view
    && typeof document.view === "object";
}

/** Default-Inhalt fuer neue TAGs: Info-Seite (redirect) oder Willkommenstext (text). */
async function routing(env: AppApiEnv, tagId: string): Promise<RoutingRecord | null> {
  return env.APP_DB.prepare("SELECT tag_id, status, target_type, protection_mode, access_version, content_revision, tag_type, tag_text, tag_details FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId).first<RoutingRecord>();
}

async function verifyBootstrap(env: AppApiEnv, tagId: string, mode: ProtectionMode, accessVersion: number, revision: number, nonce: string, expiresAt: number, signature: string): Promise<boolean> {
  if (!Number.isSafeInteger(expiresAt) || expiresAt < Math.floor(Date.now() / 1000) || expiresAt > Math.floor(Date.now() / 1000) + BOOTSTRAP_TTL_SECONDS) return false;
  const payload = ["myqr24/pwa-bootstrap/v1", `tag=${tagId}`, `mode=${mode}`, `accessVersion=${accessVersion}`, `revision=${revision}`, `nonce=${nonce}`, `exp=${expiresAt}`].join("\n");
  return timingSafeEqual(await hmac(env.APP_BOOTSTRAP_SECRET_S01, payload), signature);
}

/**
 * Löst die Access-Session eines Requests auf.
 *
 * Ein Cookie je TAG (`myqr24_tag_access_<tagId>`); der alte Name
 * `myqr24_tag_access` bleibt lesbar, damit bestehende Sitzungen weiterlaufen.
 * Bei `scope=pin` muss zusätzlich die `pin_version` stimmen: Ein PIN-Wechsel
 * entwertet die Sitzung sofort, ohne die `access_version` (globale Sperre) zu ändern.
 */
async function sessionFromRequest(request: Request, env: AppApiEnv, tagId: string): Promise<AccessSession | null> {
  const token = cookieValue(request, accessCookieName(tagId)) ?? cookieValue(request, LEGACY_ACCESS_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await env.APP_DB.prepare(
    "SELECT session.id, session.tag_id, session.access_version, session.scope, session.expires_at, session.revoked_at, session.pin_version, COALESCE(pin.pin_version, 0) AS current_pin_version FROM tag_access_sessions AS session LEFT JOIN tag_pin_credentials AS pin ON pin.tag_id = session.tag_id WHERE session.token_hash = ?1 AND session.tag_id = ?2 LIMIT 1",
  ).bind(tokenHash, tagId).first<AccessSession & { current_pin_version: number }>();
  if (!session || session.revoked_at !== null || Date.parse(session.expires_at) <= Date.now()) return null;
  if (session.scope === "pin" && (session.pin_version ?? 0) !== (session.current_pin_version ?? 0)) return null;
  const route = await routing(env, tagId);
  if (!route || route.status !== "active" || route.access_version !== session.access_version) return null;
  return session;
}

async function currentPinVersion(env: AppApiEnv, tagId: string): Promise<number> {
  const row = await env.APP_DB.prepare("SELECT pin_version FROM tag_pin_credentials WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId).first<{ pin_version: number }>();
  return typeof row?.pin_version === "number" ? row.pin_version : 0;
}

interface IssuedSession {
  token: string;
  expiresAt: string;
  sessionId: string;
}

async function issueSession(
  env: AppApiEnv,
  record: RoutingRecord,
  scope: AccessSession["scope"],
  ttlSeconds: number,
): Promise<IssuedSession> {
  const token = randomToken();
  const sessionId = crypto.randomUUID();
  const pinVersion = scope === "pin" ? await currentPinVersion(env, record.tag_id) : 0;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  await env.APP_DB.prepare(
    "INSERT INTO tag_access_sessions (id, tag_id, token_hash, access_version, scope, expires_at, created_at, pin_version) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
  ).bind(sessionId, record.tag_id, await sha256(token), record.access_version, scope, expiresAt, new Date().toISOString(), pinVersion).run();
  return { token, expiresAt, sessionId };
}

/* --------------------------------------------------------- Scan-Quittung */

/**
 * Stellt eine Scan-Quittung aus: Sie beweist, dass dieses Gerät den TAG gescannt
 * und die PIN einmal korrekt eingegeben hat. Gespeichert wird nur der Hash; das
 * Token liegt ausschließlich im `HttpOnly`-Cookie.
 */
async function issueScanReceipt(
  env: AppApiEnv,
  tagId: string,
  accessVersion: number,
): Promise<{ token: string; expiresAt: string }> {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SCAN_RECEIPT_TTL_SECONDS * 1000).toISOString();
  const token = randomToken();
  await env.APP_DB.prepare("DELETE FROM tag_scan_receipts WHERE tag_id = ?1 AND (expires_at <= ?2 OR revoked_at IS NOT NULL)")
    .bind(tagId, now).run();
  await env.APP_DB.prepare(
    "INSERT INTO tag_scan_receipts (id, tag_id, token_hash, access_version, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
  ).bind(crypto.randomUUID(), tagId, await sha256(token), accessVersion, now, expiresAt).run();
  return { token, expiresAt };
}

async function scanReceipt(
  request: Request,
  env: AppApiEnv,
  tagId: string,
): Promise<{ row: ScanReceiptRow; token: string } | null> {
  const token = cookieValue(request, receiptCookieName(tagId));
  if (!token) return null;
  const row = await env.APP_DB.prepare(
    "SELECT id, tag_id, access_version, expires_at, revoked_at FROM tag_scan_receipts WHERE tag_id = ?1 AND token_hash = ?2 LIMIT 1",
  ).bind(tagId, await sha256(token)).first<ScanReceiptRow>();
  if (!row || row.revoked_at !== null || Date.parse(row.expires_at) <= Date.now()) return null;
  return { row, token };
}

/** Rotiert das Token bei jedem Reentry; die Restlaufzeit bleibt erhalten. */
async function rotateScanReceipt(
  env: AppApiEnv,
  receiptId: string,
  expiresAt: string,
): Promise<{ token: string; expiresAt: string }> {
  const token = randomToken();
  await env.APP_DB.prepare("UPDATE tag_scan_receipts SET token_hash = ?1, last_used_at = ?2 WHERE id = ?3")
    .bind(await sha256(token), new Date().toISOString(), receiptId).run();
  return { token, expiresAt };
}

async function revokePinSessions(env: AppApiEnv, tagId: string): Promise<void> {
  await env.APP_DB.prepare("UPDATE tag_access_sessions SET revoked_at = ?1 WHERE tag_id = ?2 AND scope = 'pin' AND revoked_at IS NULL")
    .bind(new Date().toISOString(), tagId).run();
}

async function revokeScanReceipts(env: AppApiEnv, tagId: string): Promise<void> {
  await env.APP_DB.prepare("UPDATE tag_scan_receipts SET revoked_at = ?1 WHERE tag_id = ?2 AND revoked_at IS NULL")
    .bind(new Date().toISOString(), tagId).run();
}

function sessionPayload(tagId: string, scope: AccessSession["scope"], issued: IssuedSession, ttlSeconds: number) {
  return { tagId, scope, expiresAt: issued.expiresAt, ttlSeconds };
}

async function content(
  env: AppApiEnv,
  record: RoutingRecord,
  principal: Principal,
): Promise<LoadedContent | null> {
  try {
    const row = await env.APP_DB.prepare(
      "SELECT tag_numeric_id, tag_base36_id, content_revision, content_file, content_sha256, content_bytes, content_type FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1",
    ).bind(record.tag_id).first<ContentRow>();
    if (!row
      || row.tag_base36_id !== record.tag_id
      || row.content_revision !== record.content_revision
      || row.content_type !== "application/json"
      || !Number.isSafeInteger(row.tag_numeric_id)
      || row.tag_numeric_id < 1) return null;

    const tagObject = await env.PRIVATE_CONTENT.get(
      tagContentFileKey(row.tag_numeric_id, row.content_file),
    );
    if (!tagObject) return null;
    if (typeof tagObject.size === "number" && tagObject.size !== row.content_bytes) return null;
    const tagValue = await tagObject.json<unknown>();
    if (!isContentDocument(tagValue, row) || containsStorageKey(tagValue)) return null;
    const document = tagValue;

    const inlineElements = new Map<string, { elementType: string; payload: Record<string, unknown> }>();
    if (!Array.isArray(document.elements)) return null;
    for (const entry of document.elements) {
      if (!entry || typeof entry !== "object") continue;
      const candidate = entry as { elementId?: unknown; elementType?: unknown; payload?: unknown };
      if (typeof candidate.elementId !== "string"
        || typeof candidate.elementType !== "string"
        || !candidate.payload
        || typeof candidate.payload !== "object"
        || Array.isArray(candidate.payload)) continue;
      inlineElements.set(candidate.elementId, {
        elementType: candidate.elementType,
        payload: candidate.payload as Record<string, unknown>,
      });
    }

    const elementRows = await env.APP_DB.prepare(
      "SELECT content_element_id, content_element_type, display_order, visibility FROM tag_content_elements WHERE tag_numeric_id = ?1 ORDER BY display_order, content_element_id",
    ).bind(row.tag_numeric_id).all<ContentElementRow>();

    const elements: LoadedElement[] = [];
    for (const element of elementRows.results ?? []) {
      if (!isVisibleToPrincipal(element.visibility, principal)) continue;
      const inline = inlineElements.get(element.content_element_id);
      if (!inline || inline.elementType !== element.content_element_type) return null;
      const elementType = element.content_element_type as keyof typeof ELEMENT_DISPLAY_MODE;
      elements.push({
        id: element.content_element_id,
        type: element.content_element_type,
        displayOrder: element.display_order,
        visibility: element.visibility,
        displayMode: elementType in ELEMENT_DISPLAY_MODE ? ELEMENT_DISPLAY_MODE[elementType] : "all",
        payload: inline.payload,
      });
    }

    return {
      document,
      elements,
      tagNumericId: row.tag_numeric_id,
      contentSha256: row.content_sha256,
    };
  } catch {
    return null;
  }
}

interface ReadCredential {
  principal: Principal;
  allowed: Principal[];
  /** ID der Access-Session (nur Cookie-Weg); Basis für „eigene Beiträge". */
  sessionId?: string;
}

const ELEMENT_ID = /^cel_[A-Za-z0-9_-]{1,120}$/;

function failJson(status: number, code: string, message: string, field?: string): Response {
  return Response.json(
    { error: { code, message, ...(field ? { field } : {}) } },
    { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
  );
}

/**
 * Löst das Lese-Credential auf: API-Key (Server-zu-Server, darf jede Sicht
 * anfordern) oder TAG-Session (darf nur verengen).
 */
async function readCredential(request: Request, env: AppApiEnv, tagId: string): Promise<ReadCredential | null> {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const key = env.TAG_CONTENT_API_KEY_S01;
    const match = key ? /^Bearer\s+(.+)$/i.exec(authorization.trim()) : null;
    if (match && timingSafeEqual(match[1].trim(), key ?? "")) {
      return { principal: "owner", allowed: API_KEY_PRINCIPALS };
    }
    // Kein gültiger Server-Key: ggf. ist es eine Benutzer-Session (Besitzer-Weg).
  }
  const session = await sessionFromRequest(request, env, tagId);
  if (session) {
    return {
      principal: principalFromScope(session.scope),
      allowed: allowedPrincipalsForScope(session.scope),
      sessionId: session.id,
    };
  }
  // Besitzer-Weg (Spezifikation §2.2): Benutzer-Session **und** Eigentum, ohne Scan-Cookie.
  const identity = await resolveAccountSession(request, env);
  if (!identity) return null;
  const owned = await env.APP_DB.prepare(
    "SELECT 1 AS owned FROM tag_ownership WHERE tag_id = ?1 AND account_sub = ?2 AND revoked_at IS NULL LIMIT 1",
  ).bind(tagId, identity.sub).first<{ owned: number }>();
  if (!owned) return null;
  return { principal: "owner", allowed: API_KEY_PRINCIPALS };
}

/**
 * Schreib-Credential für Upload und Löschen: Server-Key oder Besitzer-Session →
 * `owner`, PIN-Cookie → `guest` mit Session-ID. Ohne passendes Credential
 * antwortet der Aufruf neutral (`404`).
 */
async function writeCredential(request: Request, env: AppApiEnv, tagId: string): Promise<UploadCredential | Response> {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const key = env.TAG_CONTENT_API_KEY_S01;
    const match = key ? /^Bearer\s+(.+)$/i.exec(authorization.trim()) : null;
    if (match && timingSafeEqual(match[1].trim(), key ?? "")) return { principal: "owner" };
  }
  const session = await sessionFromRequest(request, env, tagId);
  if (session) {
    if (session.scope === "public") return neutral();
    const label = request.headers.get("x-contributor-label")?.trim().slice(0, 40);
    return {
      principal: "guest",
      contributorSessionId: session.id,
      ...(label ? { contributorLabel: label } : {}),
    };
  }
  const identity = await resolveAccountSession(request, env);
  if (identity) {
    const owned = await env.APP_DB.prepare(
      "SELECT 1 AS owned FROM tag_ownership WHERE tag_id = ?1 AND account_sub = ?2 AND revoked_at IS NULL LIMIT 1",
    ).bind(tagId, identity.sub).first<{ owned: number }>();
    if (owned) return { principal: "owner" };
  }
  return neutral();
}

/** Freie Item-Kapazität eines Elements für `actions.upload.allowed`. */
function remainingCapacity(payload: unknown, used: number): number {
  const capacity = slotCapacity(payload);
  return capacity > 0 ? Math.max(0, capacity - used) : Number.POSITIVE_INFINITY;
}

interface ContentFlags {
  elements: boolean;
  items: boolean;
  viewAs?: string;
}

/** `elements`/`items` sind strikt true/false; `items=true` impliziert elements. */
function parseContentFlags(url: URL): ContentFlags | null {
  const parse = (value: string | null): { present: boolean; value: boolean } | null => {
    if (value === null) return { present: false, value: false };
    if (value === "true") return { present: true, value: true };
    if (value === "false") return { present: true, value: false };
    return null;
  };
  const elements = parse(url.searchParams.get("elements"));
  const items = parse(url.searchParams.get("items"));
  if (!elements || !items) return null;
  // `elements=false&items=true` ist widersprüchlich; `items=true` allein ist erlaubt.
  if (elements.present && !elements.value && items.value) return null;
  const viewAs = url.searchParams.get("viewAs") ?? undefined;
  return { elements: elements.value || items.value, items: items.value, ...(viewAs ? { viewAs } : {}) };
}

/** `viewAs` darf nur Sichten anfordern, die das Credential erlaubt. */
function resolveViewAs(requested: string | undefined, credential: ReadCredential): Principal | Response {
  if (!requested) return credential.principal;
  if (!(PRINCIPALS as readonly string[]).includes(requested)) {
    return failJson(400, "invalid_request", "viewAs muss scanner, guest oder owner sein.");
  }
  const principal = requested as Principal;
  if (!isPrincipalAllowed(principal, credential.allowed)) {
    return failJson(403, "view_as_not_allowed", "Diese Sicht ist für dieses Credential nicht erlaubt.");
  }
  return principal;
}

/**
 * Filtert die Blöcke der View nach Sichtbarkeit. Ältere Dokumente ohne
 * `visibility` am Block gelten als `public`.
 */
function filterViewByPrincipal(view: Record<string, unknown>, principal: Principal): Record<string, unknown> {
  const vault = view.vault;
  if (!vault || typeof vault !== "object" || Array.isArray(vault)) return view;
  const blocks = (vault as { blocks?: unknown }).blocks;
  if (!Array.isArray(blocks)) return view;
  const visible = blocks.filter((block) => {
    if (!block || typeof block !== "object" || Array.isArray(block)) return false;
    const visibility = (block as { visibility?: unknown }).visibility;
    return IS_VISIBILITY(visibility) ? isVisibleToPrincipal(visibility, principal) : true;
  });
  return { ...view, vault: { ...(vault as Record<string, unknown>), blocks: visible } };
}

function clientKey(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

async function isLocked(env: AppApiEnv, tagId: string, client: string): Promise<boolean> {
  const row = await env.APP_DB.prepare("SELECT locked_until FROM tag_pin_throttles WHERE tag_id = ?1 AND client_key = ?2 LIMIT 1").bind(tagId, client).first<{ locked_until: string | null }>();
  return row !== null && row.locked_until !== null && Date.parse(row.locked_until) > Date.now();
}

async function failedPin(env: AppApiEnv, tagId: string, client: string): Promise<void> {
  const current = await env.APP_DB.prepare("SELECT failed_attempts FROM tag_pin_throttles WHERE tag_id = ?1 AND client_key = ?2 LIMIT 1").bind(tagId, client).first<{ failed_attempts: number }>();
  const attempts = (current?.failed_attempts ?? 0) + 1;
  const lockedUntil = attempts >= MAX_FAILED_PIN_ATTEMPTS ? new Date(Date.now() + PIN_LOCK_SECONDS * 1000).toISOString() : null;
  await env.APP_DB.prepare("INSERT INTO tag_pin_throttles (tag_id, client_key, failed_attempts, locked_until, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(tag_id, client_key) DO UPDATE SET failed_attempts = excluded.failed_attempts, locked_until = excluded.locked_until, updated_at = excluded.updated_at")
    .bind(tagId, client, attempts, lockedUntil, new Date().toISOString()).run();
}

async function clearPinFailures(env: AppApiEnv, tagId: string, client: string): Promise<void> {
  await env.APP_DB.prepare("DELETE FROM tag_pin_throttles WHERE tag_id = ?1 AND client_key = ?2").bind(tagId, client).run();
}

async function requestBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    const value = await request.json<unknown>();
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

app.post("/api/v1/tags/:tagId/access/public", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();

  const body = await requestBody(c.req.raw);
  if (!body || typeof body.mode !== "string" || typeof body.nonce !== "string" || typeof body.exp !== "number" || typeof body.sig !== "string" || typeof body.accessVersion !== "number" || typeof body.revision !== "number") return neutral(400);
  const record = await routing(c.env, tagId);
  if (!record || record.status !== "active" || record.protection_mode !== "public" || record.access_version !== body.accessVersion || record.content_revision !== body.revision || !await verifyBootstrap(c.env, record.tag_id, "public", record.access_version, record.content_revision, body.nonce, body.exp, body.sig)) return neutral();
  const issued = await issueSession(c.env, record, "public", DEFAULT_SESSION_TTL_SECONDS);
  return jsonWithCookies(
    { status: "authorized", mode: "public", session: sessionPayload(tagId, "public", issued, DEFAULT_SESSION_TTL_SECONDS) },
    200,
    [sessionCookie(tagId, issued.token, DEFAULT_SESSION_TTL_SECONDS)],
  );
});

app.post("/api/verify-pin", async (c) => {
  const body = await requestBody(c.req.raw);
  if (!body || typeof body.tagId !== "string" || !TAG_ID.test(body.tagId) || typeof body.pin !== "string" || body.pin.length < 1 || body.pin.length > 20 || typeof body.nonce !== "string" || typeof body.exp !== "number" || typeof body.sig !== "string" || typeof body.accessVersion !== "number" || typeof body.revision !== "number") return neutral(400);
  const record = await routing(c.env, body.tagId);
  const client = clientKey(c.req.raw);
  if (!record || record.status !== "active" || record.protection_mode !== "pin_required" || record.access_version !== body.accessVersion || record.content_revision !== body.revision || !await verifyBootstrap(c.env, record.tag_id, "pin_required", record.access_version, record.content_revision, body.nonce, body.exp, body.sig) || await isLocked(c.env, record.tag_id, client)) return neutral();
  const pinRecord = await c.env.APP_DB.prepare("SELECT pin_hash, pin_version, session_ttl_seconds FROM tag_pin_credentials WHERE tag_id = ?1 LIMIT 1").bind(record.tag_id).first<PinCredentialRow>();
  // PBKDF2-HMAC-SHA-256 (Web Crypto): Argon2id via hash-wasm ist in Workers
  // nicht lauffaehig, weil WebAssembly nicht zur Laufzeit kompiliert werden darf.
  if (!pinRecord || !await verifyPinHash(record.tag_id, body.pin, c.env.APP_PIN_PEPPER_S01, pinRecord.pin_hash)) {
    await failedPin(c.env, record.tag_id, client);
    return neutral();
  }
  await clearPinFailures(c.env, record.tag_id, client);
  const ttlSeconds = clampSessionTtl(pinRecord.session_ttl_seconds);
  const issued = await issueSession(c.env, record, "pin", ttlSeconds);
  // Erst der Scan stellt die Quittung aus: Nur ein Gerät, das die PIN einmal
  // korrekt eingegeben hat, darf später ohne neuen Scan erneut entsperren.
  const receipt = await issueScanReceipt(c.env, record.tag_id, record.access_version);
  return jsonWithCookies(
    { status: "authorized", mode: "pin", scanStored: true, session: sessionPayload(record.tag_id, "pin", issued, ttlSeconds) },
    200,
    [sessionCookie(record.tag_id, issued.token, ttlSeconds), receiptCookie(record.tag_id, receipt.token, SCAN_RECEIPT_TTL_SECONDS)],
  );
});

/**
 * `POST /api/v1/tags/{tagId}/access/reauth` – PIN-Reentry aus der Scanlist.
 *
 * Credential ist allein die Scan-Quittung (kein Bootstrap). Der PIN-Wechsel
 * entwertet Sitzungen, nicht die Quittung; deshalb funktioniert dieser Weg auch
 * nach einer PIN-Änderung ohne neuen Scan. Sperre und Neutralität wie beim Scan.
 */
app.post("/api/v1/tags/:tagId/access/reauth", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const body = await requestBody(c.req.raw);
  if (!body || typeof body.pin !== "string" || body.pin.length < 1 || body.pin.length > 20) return neutral(400);
  const receipt = await scanReceipt(c.req.raw, c.env, tagId);
  if (!receipt) return neutral();
  const record = await routing(c.env, tagId);
  if (!record
    || record.status !== "active"
    || record.protection_mode !== "pin_required"
    || receipt.row.access_version !== record.access_version) return neutral();
  const client = clientKey(c.req.raw);
  if (await isLocked(c.env, tagId, client)) return neutral();
  const pinRecord = await c.env.APP_DB.prepare("SELECT pin_hash, pin_version, session_ttl_seconds FROM tag_pin_credentials WHERE tag_id = ?1 LIMIT 1").bind(tagId).first<PinCredentialRow>();
  if (!pinRecord || !await verifyPinHash(tagId, body.pin, c.env.APP_PIN_PEPPER_S01, pinRecord.pin_hash)) {
    await failedPin(c.env, tagId, client);
    return neutral();
  }
  await clearPinFailures(c.env, tagId, client);
  const ttlSeconds = clampSessionTtl(pinRecord.session_ttl_seconds);
  const issued = await issueSession(c.env, record, "pin", ttlSeconds);
  const rotated = await rotateScanReceipt(c.env, receipt.row.id, receipt.row.expires_at);
  return jsonWithCookies(
    { status: "authorized", mode: "pin", scanStored: true, session: sessionPayload(tagId, "pin", issued, ttlSeconds) },
    200,
    [sessionCookie(tagId, issued.token, ttlSeconds), receiptCookie(tagId, rotated.token, SCAN_RECEIPT_TTL_SECONDS)],
  );
});

/** `POST /api/v1/tags/{tagId}/access/revoke` – Gerät abmelden (Session + Quittung). */
app.post("/api/v1/tags/:tagId/access/revoke", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const now = new Date().toISOString();
  const session = await sessionFromRequest(c.req.raw, c.env, tagId);
  if (session) {
    await c.env.APP_DB.prepare("UPDATE tag_access_sessions SET revoked_at = ?1 WHERE id = ?2")
      .bind(now, session.id).run();
  }
  const receipt = await scanReceipt(c.req.raw, c.env, tagId);
  if (receipt) {
    await c.env.APP_DB.prepare("UPDATE tag_scan_receipts SET revoked_at = ?1 WHERE id = ?2")
      .bind(now, receipt.row.id).run();
  }
  return new Response(null, {
    status: 204,
    headers: cookieHeaders([
      expiredCookie(accessCookieName(tagId)),
      expiredCookie(LEGACY_ACCESS_COOKIE),
      expiredCookie(receiptCookieName(tagId)),
    ]),
  });
});

/* --------------------------------------------------- Gastzugang (Owner) */

interface PinSettingsRow {
  pin_version: number;
  session_ttl_seconds: number;
}

async function pinSettings(env: AppApiEnv, tagId: string): Promise<PinSettingsRow | null> {
  return env.APP_DB.prepare("SELECT pin_version, session_ttl_seconds FROM tag_pin_credentials WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId).first<PinSettingsRow>();
}

/** `GET /api/v1/tags/{tagId}/access` – PIN-Status und Sitzungsdauer (nie der Hash). */
app.get("/api/v1/tags/:tagId/access", async (c) => {
  const tagId = c.req.param("tagId");
  const auth = await requireOwner(c.req.raw, c.env, tagId);
  if (!auth.ok) return auth.response;
  const record = await routing(c.env, tagId);
  if (!record) return neutral();
  const settings = await pinSettings(c.env, tagId);
  return json({
    tagId,
    protectionMode: record.protection_mode,
    pinConfigured: settings !== null,
    sessionTtlSeconds: settings ? clampSessionTtl(settings.session_ttl_seconds) : DEFAULT_SESSION_TTL_SECONDS,
  });
});

/**
 * `PUT /api/v1/tags/{tagId}/access/pin` – PIN setzen/ändern und/oder die
 * Sitzungsdauer bestimmen. Ein PIN-Wechsel erhöht `pin_version` und widerruft
 * alle PIN-Sitzungen; reine TTL-Änderungen lassen bestehende Sitzungen laufen.
 */
app.put("/api/v1/tags/:tagId/access/pin", async (c) => {
  const tagId = c.req.param("tagId");
  const auth = await requireOwner(c.req.raw, c.env, tagId);
  if (!auth.ok) return auth.response;
  const body = await requestBody(c.req.raw);
  if (!body) return failJson(400, "invalid_request", "Body muss ein JSON-Objekt sein.");
  const pin = typeof body.pin === "string" ? body.pin.trim() : undefined;
  if (pin !== undefined && !/^[0-9]{4,20}$/.test(pin)) {
    return failJson(400, "invalid_request", "Die PIN braucht 4 bis 20 Ziffern.", "pin");
  }
  let ttlSeconds: number | undefined;
  if (body.sessionTtlSeconds !== undefined) {
    const value = body.sessionTtlSeconds;
    if (typeof value !== "number" || !isAllowedTtl(value)) {
      return failJson(400, "invalid_request", "sessionTtlSeconds muss eine erlaubte Stufe sein (1 h, 6 h, 24 h, 7 d, 30 d, 90 d).", "sessionTtlSeconds");
    }
    ttlSeconds = value;
  }
  if (pin === undefined && ttlSeconds === undefined) {
    return failJson(400, "invalid_request", "pin oder sessionTtlSeconds erforderlich.");
  }
  const record = await routing(c.env, tagId);
  if (!record) return neutral();
  if (pin !== undefined && record.protection_mode !== "pin_required") {
    return failJson(409, "protection_mode_not_pin", "Ein PIN ist nur bei protectionMode pin_required zulässig.");
  }
  const now = new Date().toISOString();
  if (pin !== undefined) {
    const pinHash = await hashPin(tagId, pin, c.env.APP_PIN_PEPPER_S01);
    await c.env.APP_DB.prepare(
      "INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at, session_ttl_seconds) VALUES (?1, ?2, 1, ?3, ?4) ON CONFLICT(tag_id) DO UPDATE SET pin_hash = excluded.pin_hash, pin_version = tag_pin_credentials.pin_version + 1, updated_at = excluded.updated_at, session_ttl_seconds = excluded.session_ttl_seconds",
    ).bind(tagId, pinHash, now, ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS).run();
    await revokePinSessions(c.env, tagId);
  } else if (ttlSeconds !== undefined) {
    await c.env.APP_DB.prepare("UPDATE tag_pin_credentials SET session_ttl_seconds = ?1, updated_at = ?2 WHERE tag_id = ?3")
      .bind(ttlSeconds, now, tagId).run();
  }
  const settings = await pinSettings(c.env, tagId);
  return json({
    status: "saved",
    tagId,
    protectionMode: record.protection_mode,
    pinConfigured: settings !== null,
    sessionTtlSeconds: settings ? clampSessionTtl(settings.session_ttl_seconds) : DEFAULT_SESSION_TTL_SECONDS,
    sessionsRevoked: pin !== undefined,
  });
});

/** `DELETE /api/v1/tags/{tagId}/access/pin` – PIN entfernen und alle Nachweise widerrufen. */
app.delete("/api/v1/tags/:tagId/access/pin", async (c) => {
  const tagId = c.req.param("tagId");
  const auth = await requireOwner(c.req.raw, c.env, tagId);
  if (!auth.ok) return auth.response;
  await c.env.APP_DB.prepare("DELETE FROM tag_pin_credentials WHERE tag_id = ?1").bind(tagId).run();
  await revokePinSessions(c.env, tagId);
  await revokeScanReceipts(c.env, tagId);
  // Ohne PIN ist kein PIN-Schutz möglich: der TAG fällt auf „öffentlich" zurück.
  await c.env.APP_DB.prepare("UPDATE tag_routing SET protection_mode = 'public', updated_at = ?1 WHERE tag_id = ?2 AND protection_mode = 'pin_required'")
    .bind(new Date().toISOString(), tagId).run();
  return json({ status: "deleted", tagId, protectionMode: "public", pinConfigured: false, sessionsRevoked: true });
});

/**
 * `GET /api/v1/tags/{tagId}/access/session` – Status der Geräte-Session ohne
 * Bootstrap: Hat dieses Gerät eine gültige Session, eine Scan-Quittung oder
 * beides? Grundlage für „Öffnen ohne PIN" in der Scanlist.
 */
app.get("/api/v1/tags/:tagId/access/session", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const session = await sessionFromRequest(c.req.raw, c.env, tagId);
  const receipt = await scanReceipt(c.req.raw, c.env, tagId);
  if (!session && !receipt) return neutral();
  return json({
    tagId,
    authenticated: session !== null,
    scope: session?.scope ?? null,
    expiresAt: session?.expires_at ?? null,
    scanStored: receipt !== null,
  });
});

app.put("/api/v1/tags/:tagId/content", async (c) => {
  return publishTagContent(c.req.raw, c.env, c.req.param("tagId"));
});

app.get("/api/v1/tags/:tagId/features", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const auth = await requireOwner(c.req.raw, c.env, tagId);
  if (!auth.ok) return auth.response;
  return json({ tagId, features: await listTagFeatures(c.env, tagId) });
});

/** Account-Eigenschaften (Plan, Status, Features mit Zeitraum). */
app.get("/api/v1/me/account", async (c) => {
  const identity = await resolveAccountSession(c.req.raw, c.env);
  if (!identity) return neutral();
  await ensureTagAccount(c.env, identity.sub);
  const account = await getTagAccount(c.env, identity.sub);
  const staging = c.env.TAG_ENTITLEMENTS_MODE === "staging";
  const base = account ?? { plan: "free" as const, status: "active" as const, validUntil: null };
  return json({
    accountSub: identity.sub,
    plan: staging ? "premium" : base.plan,
    status: base.status,
    validUntil: base.validUntil,
    staging,
    features: await listAccountFeatures(c.env, identity.sub),
  });
});

/**
 * Verwaltung: eigene TAGs listen (Umsetzungsplan T3).
 *
 * Auth ist die Benutzer-Session (Bearer), nicht die TAG-Zugangssitzung: die
 * Liste zeigt alle TAGs eines Kontos.
 */
app.get("/api/v1/tags", async (c) => {
  return listTags(c.req.raw, c.env);
});

/** TAG anlegen (T22): ein Schritt, Typ und Startseite kommen aus der Range. */
app.post("/api/v1/tags", async (c) => {
  return createTag(c.req.raw, c.env);
});

/**
 * Range-Info der Anlege-Seite (Starttyp, Free-Laufzeit, freie Plätze).
 * Steht **vor** `GET /api/v1/tags/:tagId`, damit „issuance“ nicht als TAG-ID
 * gelesen wird.
 */
app.get("/api/v1/tags/issuance", async (c) => {
  return getIssuanceInfo(c.req.raw, c.env);
});

/*
 * Sammlung im Konto (Spezifikation 1.8, §3.7).
 *
 * Eigenes Namespace `/api/v1/me/…`: `GET /api/v1/tags/:tagId` würde ein
 * `/api/v1/tags/...` sonst als TAG-ID lesen. Die Einträge gehören dem
 * angemeldeten Konto (Session), nicht dem TAG-Besitz.
 */
app.get("/api/v1/me/collections/scans", async (c) => {
  return listCollectionScans(c.req.raw, c.env);
});

app.post("/api/v1/me/collections/scans", async (c) => {
  return addCollectionScan(c.req.raw, c.env);
});

app.delete("/api/v1/me/collections/scans/:id", async (c) => {
  return removeCollectionScan(c.req.raw, c.env, c.req.param("id"));
});

/* TAG-Detail (T6). Die Reihenfolge ist wichtig: `/issuance` steht oben, damit
   „issuance" nicht als `tagId` gelesen wird. */
app.get("/api/v1/tags/:tagId/dashboard", async (c) => {
  return getTagDashboard(c.req.raw, c.env, c.req.param("tagId"));
});

app.get("/api/v1/tags/:tagId", async (c) => {
  return getTagDetail(c.req.raw, c.env, c.req.param("tagId"));
});

app.patch("/api/v1/tags/:tagId", async (c) => {
  return patchTag(c.req.raw, c.env, c.req.param("tagId"));
});

app.delete("/api/v1/tags/:tagId", async (c) => {
  return deleteTag(c.req.raw, c.env, c.req.param("tagId"));
});

/* Typ-Wechsel nur ueber „undefiniert“ (Premium/Staging). */
app.post("/api/v1/tags/:tagId/type/reset", async (c) => {
  return resetTagType(c.req.raw, c.env, c.req.param("tagId"));
});

app.put("/api/v1/tags/:tagId/type", async (c) => {
  return setTagType(c.req.raw, c.env, c.req.param("tagId"));
});

/* Betrieb (aktiv/inaktiv) – Sofort-Aktion ohne Datenverlust. */
app.put("/api/v1/tags/:tagId/status", async (c) => {
  return setTagStatus(c.req.raw, c.env, c.req.param("tagId"));
});

/*
 * Übergabe (Re-Claim): Der Owner gibt sein TAG frei. Die erzeugte Claim-PIN
 * wird genau einmal angezeigt; danach existiert nur noch der Hash.
 * Vertrag: Spezifikation §11 (`/claim-pin`).
 */
app.get("/api/v1/tags/:tagId/claim-pin", async (c) => {
  return getTagClaimPin(c.req.raw, c.env, c.req.param("tagId"));
});

app.put("/api/v1/tags/:tagId/claim-pin", async (c) => {
  return createTagClaimPin(c.req.raw, c.env, c.req.param("tagId"));
});

app.delete("/api/v1/tags/:tagId/claim-pin", async (c) => {
  return revokeTagClaimPin(c.req.raw, c.env, c.req.param("tagId"));
});

/* Zahlungen (T7): Kauf, Belege und der Simulator für Staging. */
app.post("/api/v1/tags/:tagId/purchase", async (c) => {
  return createPurchase(c.req.raw, c.env, c.req.param("tagId"));
});

app.get("/api/v1/payments", async (c) => {
  return listPayments(c.req.raw, c.env);
});

app.post("/api/v1/payments/simulate", async (c) => {
  return simulatePayment(c.req.raw, c.env);
});

/**
 * Tarife aus KV (Umsetzungsplan T4). Öffentlich und kurz cachebar, weil die
 * Startseite dieselbe Antwort nutzt und sie keine personenbezogenen Daten hat.
 */
app.get("/api/v1/tariffs", async (c) => {
  return getTariffs(c.req.raw, c.env);
});

app.post("/api/test-admin/accounts/:sub/plan", async (c) => {
  if (c.env.TAG_TEST_ADMIN_ENVIRONMENT !== "staging") return neutral();
  return handleTagTestAdminRequest(c.req.raw, c.env, "staging");
});

app.post("/api/test-admin/accounts/:sub/feature", async (c) => {
  if (c.env.TAG_TEST_ADMIN_ENVIRONMENT !== "staging") return neutral();
  return handleTagTestAdminRequest(c.req.raw, c.env, "staging");
});

app.post("/api/test-admin/tags/:tagId/feature", async (c) => {
  if (c.env.TAG_TEST_ADMIN_ENVIRONMENT !== "staging") return neutral();
  return handleTagTestAdminRequest(c.req.raw, c.env, "staging");
});

app.all("/api/test-admin/tags/:tagId", async (c) => {
  if (c.env.TAG_TEST_ADMIN_ENVIRONMENT !== "staging") return neutral();
  return handleTagTestAdminRequest(c.req.raw, c.env, "staging");
});

app.get("/api/test-admin/status", async (c) => {
  if (c.env.TAG_TEST_ADMIN_ENVIRONMENT !== "staging") return neutral();
  return handleTagTestAdminRequest(c.req.raw, c.env, "staging");
});

app.get("/api/v1/tags/:tagId/content/document", async (c) => {
  return getTagContentDocument(c.req.raw, c.env, c.req.param("tagId"));
});

/**
 * Original-Quelle einer Revision (Designer-Round-Trip). Ohne `revision` gilt die
 * aktuelle Revision; die Datei wird aus der Revision abgeleitet.
 */
app.get("/api/v1/tags/:tagId/content/template", async (c) => {
  return getTagContentSource(c.req.raw, c.env, c.req.param("tagId"), c.req.query("revision"));
});

app.post("/api/v1/tags/:tagId/elements/:elementId/items", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const credential = await writeCredential(c.req.raw, c.env, tagId);
  if (credential instanceof Response) return credential;
  return uploadContentItem(c.req.raw, c.env, tagId, c.req.param("elementId"), credential);
});

app.delete("/api/v1/tags/:tagId/items/:contentId", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const credential = await writeCredential(c.req.raw, c.env, tagId);
  if (credential instanceof Response) return credential;
  return deleteContentItem(c.req.raw, c.env, tagId, c.req.param("contentId"), {
    principal: credential.principal,
    ...(credential.contributorSessionId ? { contributorSessionId: credential.contributorSessionId } : {}),
  });
});

/** Freigeben oder ablehnen (nur Owner, Spezifikation §8.4). */
app.post("/api/v1/tags/:tagId/items/:contentId/moderate", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const credential = await readCredential(c.req.raw, c.env, tagId);
  if (!credential || credential.principal !== "owner") return neutral();
  const body = await requestBody(c.req.raw);
  if (!body || (body.decision !== "approve" && body.decision !== "reject")) return neutral(400);
  const visibility = body.visibility === "public" ? "public" : body.visibility === "shared" ? "shared" : undefined;
  return moderateContentItem(c.env, tagId, c.req.param("contentId"), body.decision, visibility);
});

app.get("/api/v1/tags/:tagId/content", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();

  const flags = parseContentFlags(new URL(c.req.url));
  if (!flags) {
    return failJson(400, "invalid_request", "elements/items erlauben nur true oder false; items=true impliziert elements=true.");
  }

  const credential = await readCredential(c.req.raw, c.env, tagId);
  if (!credential) return neutral();
  const resolved = resolveViewAs(flags.viewAs, credential);
  if (resolved instanceof Response) return resolved;
  const principal = resolved;

  const record = await routing(c.env, tagId);
  if (!record) return neutral();
  const loaded = await content(c.env, record, principal);
  const tagView = {
    ...(loaded?.document.view.tag ?? {}),
    id: tagId,
    tagType: record.tag_type,
    ...(record.tag_text ? { tagText: record.tag_text } : {}),
  };

  if (!loaded) {
    // Text-TAG ohne R2-Dokument: minimales Dokument, die App rendert den Text.
    if (record.tag_type === "text" && record.tag_text) {
      const body = {
        schema: "tag-info/1",
        tagId,
        revision: record.content_revision,
        view: { tag: tagView, vault: { blocks: [] }, enabledFeatures: [] },
        elements: [],
      };
      return json(body, 200, { etag: `"text-${record.content_revision}"` });
    }
    // Content-Typen ohne R2-Dokument: leerer Rahmen (kein Redirect-Demo).
    // Nur wenn gar kein `tag_content`-Eintrag existiert; ein vorhandenes, aber
    // ungueltiges Dokument bleibt neutral 404.
    const hasContent = record.tag_type !== null && record.tag_type !== "redirect"
      ? await c.env.APP_DB.prepare("SELECT 1 AS present FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1")
        .bind(tagId).first<{ present: number }>()
      : null;
    if (record.tag_type !== null && record.tag_type !== "redirect" && !hasContent) {
      const body = {
        schema: "tag-empty/1",
        tagId,
        revision: record.content_revision,
        view: { tag: tagView, vault: { blocks: [] }, enabledFeatures: [] },
        elements: [],
      };
      return json(body, 200, { etag: `"empty-${record.content_revision}"` });
    }
    return neutral();
  }

  const filtered = filterViewByPrincipal(loaded.document.view, principal);
  const body: Record<string, unknown> = {
    schema: loaded.document.schema,
    tagId: loaded.document.tagId,
    revision: loaded.document.revision,
    view: { ...filtered, tag: tagView },
  };

  let itemSignature = "";
  if (flags.elements) {
    if (flags.items) {
      const byElement = await loadItemsByElement(c.env, tagId, loaded.tagNumericId, principal, credential.sessionId);
      body.elements = loaded.elements.map((element) => {
        const items = byElement.get(element.id) ?? [];
        return {
          ...element,
          actions: elementActions(element.payload, principal, remainingCapacity(element.payload, items.length)),
          items,
        };
      });
      itemSignature = loaded.elements
        .map((element) => `${element.id}:${(byElement.get(element.id) ?? [])
          .map((item) => `${item.contentId}.${item.visibility}.${item.displayOrder}.${item.createdAt}`)
          .join(",")}`)
        .join("|");
    } else {
      body.elements = loaded.elements;
    }
  }

  const etag = `"${await sha256(`${loaded.contentSha256}|${principal}|${flags.elements ? "e" : "-"}|${flags.items ? "i" : "-"}|${itemSignature}`)}"`;
  if (c.req.raw.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { "cache-control": "no-store", etag } });
  }
  return json(body, 200, { etag });
});

app.get("/api/v1/tags/:tagId/elements/:elementId/items", async (c) => {
  const tagId = c.req.param("tagId");
  const elementId = c.req.param("elementId");
  if (!TAG_ID.test(tagId) || !ELEMENT_ID.test(elementId)) return neutral();

  const credential = await readCredential(c.req.raw, c.env, tagId);
  if (!credential) return neutral();
  const resolved = resolveViewAs(new URL(c.req.url).searchParams.get("viewAs") ?? undefined, credential);
  if (resolved instanceof Response) return resolved;

  const record = await routing(c.env, tagId);
  if (!record || record.status !== "active") return neutral();

  const result = await readElementItems(c.env, tagId, elementId, resolved, credential.sessionId);
  if (!result) return neutral();

  const signature = result.items
    .map((item) => `${item.contentId}.${item.visibility}.${item.displayOrder}.${item.createdAt}`)
    .join("|");
  const etag = `"${await sha256(`${result.elementId}|${resolved}|${signature}`)}"`;
  if (c.req.raw.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { "cache-control": "no-store", etag } });
  }
  return json({ ...result, itemsEtag: etag }, 200, { etag });
});

app.get("/api/v1/tags/:tagId/items/:contentId/media", async (c) => {
  const tagId = c.req.param("tagId");
  if (!TAG_ID.test(tagId)) return neutral();
  const session = await sessionFromRequest(c.req.raw, c.env, tagId);
  if (!session) return neutral();
  const requested = c.req.query("variant");
  if (requested !== undefined && requested !== "small" && requested !== "medium") return neutral();
  return readContentItem(
    c.req.raw,
    c.env,
    tagId,
    c.req.param("contentId"),
    session.scope,
    session.id,
    requested === "small" || requested === "medium" ? requested : undefined,
  );
});

app.post("/api/get-image-url", async (c) => {
  const body = await requestBody(c.req.raw);
  if (!body || typeof body.tagId !== "string" || !TAG_ID.test(body.tagId) || typeof body.contentId !== "string" || typeof body.variant !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(body.variant)) return neutral(400);
  const contentId = parseContentId(body.contentId);
  if (contentId === null) return neutral(400);
  const session = await sessionFromRequest(c.req.raw, c.env, body.tagId);
  if (!session) return neutral();
  const record = await routing(c.env, body.tagId);
  if (!record) return neutral();
  const media = await c.env.APP_DB.prepare(
    "SELECT item.content_id, item.scope, item.owner_tag_numeric_id, variant.content_type, element.visibility AS element_visibility, assignment.visibility AS assignment_visibility FROM tag_content AS tc JOIN tag_content_element_items AS assignment ON assignment.tag_numeric_id = tc.tag_numeric_id JOIN tag_content_elements AS element ON element.tag_numeric_id = assignment.tag_numeric_id AND element.content_element_id = assignment.content_element_id JOIN tag_content_items AS item ON item.content_id = assignment.content_id JOIN tag_content_media_variants AS variant ON variant.content_id = item.content_id WHERE tc.tag_base36_id = ?1 AND tc.content_revision = ?2 AND variant.variant = ?3 AND assignment.content_id = ?4 AND item.status = 'ready' AND item.revoked_at IS NULL LIMIT 1",
  ).bind(body.tagId, record.content_revision, body.variant, contentId).first<MediaVisibilityRow>();
  if (!media || !isVisibleToScope(media.element_visibility, session.scope) || !isVisibleToScope(media.assignment_visibility, session.scope)) return neutral();
  let objectKey: string;
  try {
    objectKey = media.scope === "global"
      ? globalItemVariantKey(media.content_id, body.variant)
      : Number.isSafeInteger(media.owner_tag_numeric_id)
        ? tagItemVariantKey(media.owner_tag_numeric_id as number, media.content_id, body.variant)
        : "";
  } catch {
    return neutral();
  }
  if (!objectKey) return neutral();
  const signedResponse = await c.env.MEDIA_SIGNER.fetch("https://media-signer.internal/sign", {
    method: "POST",
    headers: { "content-type": "application/json", "x-myqr24-service-key": c.env.APP_MEDIA_SIGNER_KEY_S01 },
    body: JSON.stringify({ objectKey, contentType: media.content_type, expiresIn: 60 }),
  });
  if (!signedResponse.ok) return neutral();
  const signed = await signedResponse.json<unknown>();
  return signed && typeof signed === "object" ? json(signed as Record<string, unknown>) : neutral();
});

/* ------------------------------------------------------------------ Claim */

const CLAIM_TAG_LOCK_DEFAULT_SECONDS = 43_200;
const CLAIM_CLIENT_LOCK_DEFAULT_SECONDS = 1_800;
const CLAIM_ATTEMPTS_DEFAULT = 5;
const CLAIM_DECIMAL = /^(?:0|[1-9]\d*)$/;
const CLAIM_IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

interface TagRangeRow {
  range_id: string;
  kv_range_id: string | null;
  name: string;
  description: string | null;
  range_type: "claimable" | "free" | "issuance" | "test";
  tag_type: TagType;
  length: number;
  start: string;
  end: string;
  pin_policy: "range_pin" | "none" | null;
  claim_pin_hash: string | null;
  pin_version: number;
  status: string;
}

interface ClaimCredentialRow {
  tag_id: string;
  claim_pin_hash: string;
  status: string;
  expires_at: string;
}

interface ClaimRoutingRow {
  tag_id: string;
  status: string;
  claim_state: string | null;
  owner_sub: string | null;
  access_version: number;
  content_revision: number;
}

function claimFailed(): Response {
  return json({ error: "claim_failed" }, 404);
}

function claimNumber(
  env: AppApiEnv,
  key: "CLAIM_TAG_LOCK_SECONDS" | "CLAIM_CLIENT_LOCK_SECONDS" | "CLAIM_MAX_ATTEMPTS_PER_TAG",
  fallback: number,
  minimum = 0,
): number {
  const raw = env[key];
  const parsed = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= minimum ? parsed : fallback;
}

/** Decodiert die TAG-ID im privaten Codec-Worker; Client-Werte zaehlen nicht. */
async function decodeViaCodec(env: AppApiEnv, tagId: string): Promise<{ value: string; length: 6 | 8 | 10 } | null> {
  if (!env.CODEC) return null;
  let key = env.TAG_CODEC_API_KEY_S01 ?? "";
  if (!key && env.CODEC_API_KEY) key = await env.CODEC_API_KEY.get();
  if (!key) return null;
  try {
    const response = await env.CODEC.fetch("https://codec.internal/api/v1/codec/decode", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ tagId }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { tag?: { value?: unknown; length?: unknown } };
    const value = body?.tag?.value;
    const length = body?.tag?.length;
    return typeof value === "string" && CLAIM_DECIMAL.test(value) && (length === 6 || length === 8 || length === 10)
      ? { value, length }
      : null;
  } catch {
    return null;
  }
}

async function claimLocked(env: AppApiEnv, claimKey: string, client: string): Promise<boolean> {
  const row = await env.APP_DB.prepare(
    "SELECT locked_until FROM tag_claim_throttles WHERE claim_key = ?1 AND client_key = ?2 LIMIT 1",
  ).bind(claimKey, client).first<{ locked_until: string | null }>();
  return row !== null && row.locked_until !== null && Date.parse(row.locked_until) > Date.now();
}

async function claimFailure(env: AppApiEnv, claimKey: string, client: string, limit: number, lockSeconds: number): Promise<void> {
  const current = await env.APP_DB.prepare(
    "SELECT failed_attempts FROM tag_claim_throttles WHERE claim_key = ?1 AND client_key = ?2 LIMIT 1",
  ).bind(claimKey, client).first<{ failed_attempts: number }>();
  const attempts = (current?.failed_attempts ?? 0) + 1;
  const lockedUntil = attempts >= limit && lockSeconds > 0
    ? new Date(Date.now() + lockSeconds * 1000).toISOString()
    : null;
  await env.APP_DB.prepare(
    "INSERT INTO tag_claim_throttles (claim_key, client_key, failed_attempts, locked_until, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(claim_key, client_key) DO UPDATE SET failed_attempts = excluded.failed_attempts, locked_until = excluded.locked_until, updated_at = excluded.updated_at",
  ).bind(claimKey, client, attempts, lockedUntil, new Date().toISOString()).run();
}

async function clearClaimFailures(env: AppApiEnv, claimKey: string, client: string): Promise<void> {
  await env.APP_DB.prepare("DELETE FROM tag_claim_throttles WHERE claim_key = ?1 AND client_key = ?2").bind(claimKey, client).run();
}

/** Gruppenzuordnung der KV-Range (nur Kontext, keine Autoritaet). */
async function kvGroupId(env: AppApiEnv, kvRangeId: string): Promise<string | null> {
  const index = await env.TAG_CONFIG?.get<{ ranges?: Array<{ id?: unknown; groupId?: unknown }> }>("tag-range-index", "json");
  const match = index?.ranges?.find((entry) => entry?.id === kvRangeId);
  return typeof match?.groupId === "string" ? match.groupId : null;
}

app.post("/api/v1/claim", async (c) => {
  const body = await requestBody(c.req.raw);
  if (!body || typeof body.tagId !== "string" || !TAG_ID.test(body.tagId) || typeof body.pin !== "string" || body.pin.length > 20) {
    return claimFailed();
  }

  const tagId = body.tagId.toLowerCase();
  const pin = body.pin.replace(/\s+/g, "");
  const identity = await resolveAccountSession(c.req.raw, c.env);
  if (!identity) return claimFailed();

  await ensureTagAccount(c.env, identity.sub);

  const decoded = await decodeViaCodec(c.env, tagId);
  if (!decoded) return claimFailed();

  const client = clientKey(c.req.raw);
  const tagLockSeconds = claimNumber(c.env, "CLAIM_TAG_LOCK_SECONDS", CLAIM_TAG_LOCK_DEFAULT_SECONDS);
  const clientLockSeconds = claimNumber(c.env, "CLAIM_CLIENT_LOCK_SECONDS", CLAIM_CLIENT_LOCK_DEFAULT_SECONDS);
  const maxAttempts = Math.max(1, claimNumber(c.env, "CLAIM_MAX_ATTEMPTS_PER_TAG", CLAIM_ATTEMPTS_DEFAULT, 1));
  const tagKey = `tag:${tagId}`;
  const now = new Date().toISOString();

  // TAG-Sperre ist global (client_key = "*"); der Client-Lockout gilt je Credential.
  if (tagLockSeconds > 0 && await claimLocked(c.env, tagKey, "*")) return claimFailed();

  const routingRow = await c.env.APP_DB.prepare(
    "SELECT tag_id, status, claim_state, owner_sub, access_version, content_revision FROM tag_routing WHERE tag_id = ?1 LIMIT 1",
  ).bind(tagId).first<ClaimRoutingRow>();
  if (routingRow && routingRow.status !== "active") return claimFailed();

  const credential = await c.env.APP_DB.prepare(
    "SELECT tag_id, claim_pin_hash, status, expires_at FROM tag_claim_credentials WHERE tag_id = ?1 LIMIT 1",
  ).bind(tagId).first<ClaimCredentialRow>();

  // --- Re-Claim: das TAG-Credential hat Vorrang ---------------------------
  if (credential) {
    if (credential.status !== "open" || Date.parse(credential.expires_at) <= Date.now()) return claimFailed();
    // Selbstclaim: Wer bereits Owner ist, übernimmt sein TAG nicht erneut (§6.4).
    if (routingRow?.owner_sub && routingRow.owner_sub === identity.sub) return claimFailed();
    if (await claimLocked(c.env, `credential:${tagId}`, client)) return claimFailed();

    if (!await verifyPinHash(tagId, pin, c.env.APP_PIN_PEPPER_S01, credential.claim_pin_hash)) {
      await claimFailure(c.env, `credential:${tagId}`, client, maxAttempts, clientLockSeconds);
      await claimFailure(c.env, tagKey, "*", maxAttempts, tagLockSeconds);
      return claimFailed();
    }

    try {
      const results = await c.env.APP_DB.batch([
        c.env.APP_DB.prepare("UPDATE tag_routing SET owner_sub = ?1, claim_state = NULL, access_version = access_version + 1, updated_at = ?2 WHERE tag_id = ?3 AND claim_state = 'claimable'").bind(identity.sub, now, tagId),
        c.env.APP_DB.prepare("UPDATE tag_ownership SET revoked_at = ?1 WHERE tag_id = ?2 AND revoked_at IS NULL").bind(now, tagId),
        c.env.APP_DB.prepare("INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?1, ?2, 'claim', ?3)").bind(tagId, identity.sub, now),
        c.env.APP_DB.prepare("UPDATE tag_claim_credentials SET status = 'consumed', updated_at = ?1 WHERE tag_id = ?2").bind(now, tagId),
        c.env.APP_DB.prepare("DELETE FROM tag_access_sessions WHERE tag_id = ?1").bind(tagId),
        c.env.APP_DB.prepare("DELETE FROM tag_scan_receipts WHERE tag_id = ?1").bind(tagId),
      ]);
      const changed = (results[0] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0;
      if (changed !== 1) return claimFailed();
    } catch {
      return claimFailed();
    }

    await clearClaimFailures(c.env, `credential:${tagId}`, client);
    await clearClaimFailures(c.env, tagKey, "*");
    return json({ status: "claimed", tagId, next: "open_tag" });
  }

  if (routingRow) return claimFailed();

  // --- Erstclaim: Range-Credential ---------------------------------------
  const range = await c.env.APP_DB.prepare(
    "SELECT range_id, kv_range_id, name, description, range_type, tag_type, length, start, end, pin_policy, claim_pin_hash, pin_version, status FROM tag_ranges WHERE range_type = 'claimable' AND length = ?1 AND start <= ?2 AND end >= ?2 AND status IN ('open','limited') ORDER BY start LIMIT 1",
  ).bind(decoded.length, decoded.value).first<TagRangeRow>();
  if (!range) return claimFailed();
  if (await claimLocked(c.env, `range:${range.range_id}`, client)) return claimFailed();

  if (range.pin_policy === "range_pin") {
    if (!range.claim_pin_hash || !await verifyPinHash(range.range_id, pin, c.env.APP_PIN_PEPPER_S01, range.claim_pin_hash)) {
      await claimFailure(c.env, `range:${range.range_id}`, client, maxAttempts, clientLockSeconds);
      await claimFailure(c.env, tagKey, "*", maxAttempts, tagLockSeconds);
      return claimFailed();
    }
  }

  const groupId = range.kv_range_id ? await kvGroupId(c.env, range.kv_range_id) : null;
  try {
    await c.env.APP_DB.batch([
      c.env.APP_DB.prepare(
        "INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, schema_version, owner_sub, claim_range_id, claim_group_id, tag_type, tag_text, created_at, updated_at) VALUES (?1, 'active', 'internal', NULL, 'public', 1, 1, 1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
      ).bind(tagId, identity.sub, range.range_id, groupId, range.tag_type, defaultTagText(c.env.TAG_APP_ORIGIN, tagId, range.tag_type), now),
      c.env.APP_DB.prepare(
        "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?1, ?2, 'claim', ?3)",
      ).bind(tagId, identity.sub, now),
    ]);
  } catch {
    // Paralleler Claim: der Primaerschluessel von tag_routing verhindert den zweiten.
    return claimFailed();
  }

  await clearClaimFailures(c.env, `range:${range.range_id}`, client);
  await clearClaimFailures(c.env, tagKey, "*");
  return json({ status: "claimed", tagId, next: "open_tag" });
});

app.post("/api/v1/ranges", async (c) => {
  const expected = c.env.CLAIM_ADMIN_KEY_S01 ?? c.env.TAG_TEST_ADMIN_KEY_S01;
  const match = /^Bearer\s+(.+)$/i.exec(c.req.raw.headers.get("authorization") ?? "");
  if (!expected || !match || !timingSafeEqual(match[1].trim(), expected)) {
    return failJson(401, "unauthorized", "Admin-Key fehlt oder ist ungueltig.");
  }

  const body = await requestBody(c.req.raw);
  if (!body) return failJson(400, "invalid_request", "JSON-Body fehlt.");

  const text = (value: unknown): string | null =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
  const rangeId = text(body.rangeId) ?? text(body.range_id) ?? text(body.claimRangeId);
  const kvRangeId = text(body.kvRangeId) ?? text(body.kv_range_id);
  const name = text(body.name);
  const description = text(body.description);
  const rangeTypeValue = body.rangeType ?? body.range_type ?? body.type;
  const rangeType = rangeTypeValue === "claimable" || rangeTypeValue === "free" || rangeTypeValue === "issuance" || rangeTypeValue === "test"
    ? rangeTypeValue
    : null;
  const tagTypeValue = body.tagType ?? body.tag_type;
  const tagType =
    tagTypeValue === undefined || tagTypeValue === null
      ? "redirect"
      : typeof tagTypeValue === "string" && (TAG_TYPES as readonly string[]).includes(tagTypeValue)
        ? (tagTypeValue as TagType)
        : null;
  const start = text(body.start);
  const end = text(body.end);
  const length = typeof body.length === "number" ? body.length : Number.NaN;
  const pinPolicyValue = body.pinPolicy ?? body.pin_policy;
  const pinPolicy = pinPolicyValue === "range_pin" || pinPolicyValue === "none" ? pinPolicyValue : null;
  const pin = typeof body.pin === "string" ? body.pin.replace(/\s+/g, "") : "";
  const rotatePin = body.rotatePin === true || body.rotate_pin === true;

  if (!rangeId || !CLAIM_IDENTIFIER.test(rangeId) || !name) {
    return failJson(400, "invalid_request", "rangeId und name sind erforderlich.");
  }
  if (!rangeType) return failJson(400, "invalid_request", "rangeType muss claimable, free, issuance oder test sein.");
  if (tagType === null) return failJson(400, "invalid_request", "tagType muss redirect, text, content, lost-found oder event sein.");
  if (!start || !end || !CLAIM_DECIMAL.test(start) || !CLAIM_DECIMAL.test(end)) {
    return failJson(400, "invalid_request", "start und end muessen dezimale Strings sein.");
  }
  if (!(length === 6 || length === 8 || length === 10)) {
    return failJson(400, "invalid_request", "length muss 6, 8 oder 10 sein.");
  }
  if (description && description.length > 200) {
    return failJson(400, "invalid_request", "description darf hoechstens 200 Zeichen haben.");
  }
  if (rangeType === "claimable") {
    if (!pinPolicy) return failJson(400, "invalid_request", "pinPolicy muss range_pin oder none sein.");
    if (pinPolicy === "range_pin" && (pin.length < 4 || pin.length > 20)) {
      return failJson(400, "invalid_request", "pin muss 4 bis 20 Ziffern haben.");
    }
  }
  else if (pinPolicy !== null || pin.length > 0) {
    return failJson(400, "invalid_request", "Nur claimable-Ranges tragen eine PIN.");
  }

  const lower = 36n ** BigInt(length - 2);
  const upper = 36n ** BigInt(length);
  const startValue = BigInt(start);
  const endValue = BigInt(end);
  if (startValue > endValue || startValue < lower || endValue >= upper) {
    return failJson(400, "invalid_request", "Der Bereich liegt nicht im kanonischen Raum.");
  }

  if (kvRangeId) {
    if (!CLAIM_IDENTIFIER.test(kvRangeId)) {
      return failJson(400, "invalid_request", "kvRangeId ist ungueltig.");
    }
    const index = await c.env.TAG_CONFIG?.get<{ ranges?: Array<{ id?: unknown; start?: unknown; end?: unknown; length?: unknown }> }>(
      "tag-range-index",
      "json",
    );
    const kvRange = index?.ranges?.find((entry) => entry?.id === kvRangeId);
    if (!kvRange) return failJson(400, "invalid_request", "kvRangeId existiert nicht im Range-Index.");
    if (kvRange.length !== length) return failJson(400, "invalid_request", "length passt nicht zur KV-Range.");
    if (BigInt(String(kvRange.start)) > startValue || BigInt(String(kvRange.end)) < endValue) {
      return failJson(400, "invalid_request", "Der Bereich liegt nicht innerhalb der KV-Range.");
    }
  }

  const overlap = await c.env.APP_DB.prepare(
    "SELECT COUNT(*) AS count FROM tag_ranges WHERE range_id != ?1 AND length = ?2 AND NOT (end < ?3 OR start > ?4)",
  ).bind(rangeId, length, start, end).first<{ count: number }>();
  if ((overlap?.count ?? 0) > 0) {
    return failJson(409, "overlap", "Der Bereich ueberlappt mit einer bestehenden Range.");
  }

  const existing = await c.env.APP_DB.prepare(
    "SELECT range_id, kv_range_id, name, description, range_type, tag_type, length, start, end, pin_policy, claim_pin_hash, pin_version, status FROM tag_ranges WHERE range_id = ?1 LIMIT 1",
  ).bind(rangeId).first<TagRangeRow>();
  const now = new Date().toISOString();

  if (existing) {
    const same =
      (existing.kv_range_id ?? null) === kvRangeId &&
      existing.name === name &&
      existing.range_type === rangeType &&
      existing.length === length &&
      existing.start === start &&
      existing.end === end &&
      (existing.pin_policy ?? null) === pinPolicy;
    if (!same) {
      return failJson(409, "changed", "Range existiert mit anderen Werten; nutze rotatePin fuer eine PIN-Rotation.");
    }
    // Beschreibung und TAG-Typ sind Doku und duerfen sich ohne Rotation aendern.
    if ((existing.description ?? null) !== description || (existing.tag_type ?? "redirect") !== tagType) {
      await c.env.APP_DB.prepare(
        "UPDATE tag_ranges SET description = ?1, tag_type = ?2, updated_at = ?3 WHERE range_id = ?4",
      ).bind(description, tagType, now, rangeId).run();
      return json({ rangeId, updated: true });
    }
    if (rotatePin && rangeType === "claimable" && pinPolicy === "range_pin") {
      const hash = await hashPin(rangeId, pin, c.env.APP_PIN_PEPPER_S01);
      await c.env.APP_DB.prepare(
        "UPDATE tag_ranges SET claim_pin_hash = ?1, pin_version = pin_version + 1, updated_at = ?2 WHERE range_id = ?3",
      ).bind(hash, now, rangeId).run();
      return json({ rangeId, rotated: true });
    }
    return json({ rangeId, unchanged: true });
  }

  const hash = rangeType === "claimable" && pinPolicy === "range_pin"
    ? await hashPin(rangeId, pin, c.env.APP_PIN_PEPPER_S01)
    : null;
  await c.env.APP_DB.prepare(
    "INSERT INTO tag_ranges (range_id, kv_range_id, name, description, range_type, tag_type, length, start, end, pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, 'open', ?12, ?12)",
  ).bind(rangeId, kvRangeId, name, description, rangeType, tagType, length, start, end, pinPolicy, hash, now).run();

  return json({ rangeId, created: true }, 201);
});

export async function handleAppApiRequest(request: Request, env: AppApiEnv): Promise<Response> {
  return app.fetch(request, env);
}

export default { fetch: handleAppApiRequest } satisfies ExportedHandler<AppApiEnv>;