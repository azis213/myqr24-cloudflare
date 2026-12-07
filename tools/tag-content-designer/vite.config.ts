import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { createHmac, randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { migrateDocument } from "./src/domain/migrate";
import { TEMPLATE_SCHEMA } from "./src/domain/types";

const toolDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(toolDirectory, "../..");
const MAX_PROXY_BODY_BYTES = 140 * 1024;
/** Lese-Route für die Live-Ansicht (JSON). */
const READ_VIEW_PATH = "/__tag-content/view";
/** Medien-Proxy für die Live-Ansicht (Bytes, sessiongeschützt). */
const READ_MEDIA_PATH = "/__tag-content/media";
/** Upload in die Live-Ansicht (Rohkörper, API-Key serverseitig). */
const UPLOAD_PATH = "/__tag-content/upload";
/** Löschen eines Items aus der Live-Ansicht. */
const DELETE_ITEM_PATH = "/__tag-content/item";
/** Mitglieder-Session (PIN) für geschützte Medien. */
const SESSION_PATH = "/__tag-content/session";
const MAX_UPLOAD_BYTES = 26 * 1024 * 1024;
/** PIN-Anfrage der Live-Ansicht (nur `{ pin }`, deshalb sehr klein). */
const MAX_SESSION_BODY_BYTES = 2 * 1024;
/** Wie lange ein serverseitig erzeugtes Lese-Cookie wiederverwendet wird. */
const READ_SESSION_TTL_MS = 5 * 60 * 1000;
const BASE36_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/u;
const NUMERIC_ID = /^[1-9][0-9]{0,15}$/u;

/** Alle Routen, die dieser Dev-Server selbst beantwortet. */
const PROXY_PATHS = new Set([
  "/__tag-content/resolve",
  "/__tag-content/publish",
  "/__tag-content/admin",
  "/__tag-content/admin-status",
  "/__tag-content/source",
  READ_VIEW_PATH,
  READ_MEDIA_PATH,
  UPLOAD_PATH,
  DELETE_ITEM_PATH,
  SESSION_PATH,
]);

type SessionMode = "public" | "pin";

/** Session-Scope der Medien-Route (`public` = Scanner, `pin` = Mitglied). */
interface ReadSession {
  cookie: string;
  expiresAt: number;
  mode: SessionMode;
  /** `content_revision`, für die die Session signiert wurde (Publish entwertet sie). */
  revision: number;
}

/**
 * Warum es (noch) keine Medien gibt. Der Grund wandert in die `/view`-Antwort,
 * damit der Live-TAB den passenden Hinweis zeigen kann – ohne Secrets zu nennen.
 */
export type MediaProblem =
  | "bootstrap_secret_missing"
  | "admin_key_missing"
  | "routing_unreadable"
  | "pin_required"
  | "pin_rejected"
  | "pin_not_supported"
  | "login_required"
  | "closed";

export class MediaSessionError extends Error {
  readonly reason: MediaProblem;
  readonly status: number;

  constructor(message: string, reason: MediaProblem, status = 404) {
    super(message);
    this.name = "MediaSessionError";
    this.reason = reason;
    this.status = status;
  }
}

/** TAG-Sessions der Lese-Route; sie verlassen den Dev-Server nie. */
const readSessions = new Map<string, ReadSession>();

/** base64url wie im Worker (`app-api.ts`): Standard-Base64 ohne Padding. */
export function base64Url(buffer: Buffer): string {
  return buffer.toString("base64").replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

/**
 * Signatur des PWA-Bootstrap, zeichengleich zum Worker:
 * `myqr24/pwa-bootstrap/v1` + Felder, HMAC-SHA256, base64url.
 */
export function bootstrapSignature(
  secret: string,
  parts: { tagId: string; mode: string; accessVersion: number; revision: number; nonce: string; exp: number },
): string {
  const payload = [
    "myqr24/pwa-bootstrap/v1",
    `tag=${parts.tagId}`,
    `mode=${parts.mode}`,
    `accessVersion=${parts.accessVersion}`,
    `revision=${parts.revision}`,
    `nonce=${parts.nonce}`,
    `exp=${parts.exp}`,
  ].join("\n");
  return base64Url(createHmac("sha256", secret).update(payload).digest());
}

type LocalSecrets = Record<string, string>;

export function resolveStagingDesignerConfig(
  processEnvironment: Record<string, string | undefined>,
  tagSecrets: LocalSecrets,
  codecSecrets: LocalSecrets,
) {
  return {
    apiBaseUrl: processEnvironment.MYQR_STAGING_TAG_APP_API_BASE_URL || "https://internal.s.myqr24.com",
    codecBaseUrl: processEnvironment.MYQR_STAGING_CODEC_BASE_URL || "https://internal.s.myqr24.com",
    publishKey: processEnvironment.MYQR_STAGING_PUBLISH_KEY || tagSecrets.APP_CONTENT_PUBLISH_KEY_S01 || "",
    codecToken: processEnvironment.TAG_CODEC_API_KEY_S01 || codecSecrets.TAG_CODEC_API_KEY_S01 || "",
    testAdminKey: processEnvironment.MYQR_STAGING_TAG_TEST_ADMIN_KEY || tagSecrets.TAG_TEST_ADMIN_KEY_S01 || tagSecrets.APP_LOCAL_SEED_KEY || "",
  };
}

export interface ProxyConfig {
  apiBaseUrl: string;
  codecBaseUrl: string;
  codecToken: string;
  publishKey: string;
  testAdminKey: string;
  /** Server-zu-Server-Key der Lese-Route (`viewAs` frei wählbar). */
  contentReadKey: string;
  /** Secret für den signierten PWA-Bootstrap (nur damit gibt es Medien). */
  bootstrapSecret: string;
}

/**
 * Löst die serverseitigen Zugänge für eine Umgebung auf. Secrets kommen aus
 * `apps/tag-app/.dev.vars` bzw. `apps/edge-router/.dev.vars` und werden **nie**
 * an den Browser weitergereicht.
 */
export async function resolveProxyConfig(environment: "local" | "staging"): Promise<ProxyConfig> {
  const [tagSecrets, codecSecrets] = await Promise.all([
    readLocalSecrets(resolve(repositoryRoot, "apps/tag-app/.dev.vars")),
    readLocalSecrets(resolve(repositoryRoot, "apps/edge-router/.dev.vars")),
  ]);
  if (environment === "local") {
    return {
      apiBaseUrl: "http://127.0.0.1:8787",
      codecBaseUrl: "http://127.0.0.1:8788",
      codecToken: codecSecrets.TAG_CODEC_API_KEY_S01 ?? "",
      publishKey: tagSecrets.APP_CONTENT_PUBLISH_KEY_S01 ?? "",
      testAdminKey: tagSecrets.APP_LOCAL_SEED_KEY ?? "",
      contentReadKey: tagSecrets.TAG_CONTENT_API_KEY_S01 ?? "",
      bootstrapSecret: tagSecrets.APP_BOOTSTRAP_SECRET_S01 ?? "",
    };
  }
  const staging = resolveStagingDesignerConfig(process.env, tagSecrets, codecSecrets);
  return {
    ...staging,
    contentReadKey: process.env.MYQR_STAGING_TAG_CONTENT_API_KEY || tagSecrets.TAG_CONTENT_API_KEY_S01 || "",
    // Die lokalen `.dev.vars` enthalten synthetische Werte – Staging-Bootstrap
    // deshalb nur über eine explizit gesetzte Umgebungsvariable.
    bootstrapSecret: process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01 || "",
  };
}

function parseDevVars(text: string): LocalSecrets {
  const result: LocalSecrets = {};
  for (const line of text.split(/\r?\n/u)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
    if (!match || line.trimStart().startsWith("#")) continue;
    const value = match[2].replace(/^(?:"([\s\S]*)"|'([\s\S]*)')$/u, (_whole, doubleQuoted: string, singleQuoted: string) => doubleQuoted ?? singleQuoted);
    result[match[1]] = value;
  }
  return result;
}

async function readLocalSecrets(path: string): Promise<LocalSecrets> {
  try {
    return parseDevVars(await readFile(path, "utf8"));
  } catch {
    return {};
  }
}

function jsonResponse(response: ServerResponse<IncomingMessage>, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-length", Buffer.byteLength(payload));
  response.end(payload);
}

export function isLoopbackHost(host: string): boolean {
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  const normalized = hostname.toLowerCase();
  return normalized === "localhost" || isIP(normalized) !== 0 && (normalized.startsWith("127.") || normalized === "::1");
}

/**
 * Liest den Routing-Eintrag (`access_version`, `content_revision`, `protection_mode`).
 *
 * Bewusst **ohne** `numericId`: Für den Bootstrap zählen nur die Zähler, und der
 * Cross-Check würde bei historisch gewachsenen Testdaten (Base36 ↔ Numeric)
 * grundlos scheitern.
 */
async function readRoutingEntry(config: ProxyConfig, tagId: string): Promise<Record<string, unknown>> {
  if (!config.testAdminKey) throw new MediaSessionError("Ohne Verwaltungs-Key ist keine Lese-Session möglich.", "admin_key_missing", 503);
  const adminResponse = await fetch(new URL(`/api/test-admin/tags/${tagId}`, config.apiBaseUrl), {
    headers: { authorization: `Bearer ${config.testAdminKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const record = (await adminResponse.json().catch(() => null)) as Record<string, unknown> | null;
  if (!adminResponse.ok || !record || typeof record !== "object") {
    throw new MediaSessionError(`Routing-Eintrag ist nicht lesbar (HTTP ${adminResponse.status}).`, "routing_unreadable", 404);
  }
  return record;
}

function protectionModeOf(record: Record<string, unknown>): string {
  return typeof record.protection_mode === "string" ? record.protection_mode : "";
}

/**
 * Holt eine Lese-Session für die Medien-Route – öffentlich (`/access/public`)
 * oder als Mitglied über den PIN (`/api/verify-pin`).
 *
 * Die Route ist sessiongeschützt (`myqr24_tag_access`); der Designer hat keinen
 * QR-Bootstrap. Deshalb signiert der Dev-Server den Bootstrap selbst – mit den
 * Werten aus dem Routing-Eintrag und dem Modus, den die Session haben soll.
 * Das Cookie bleibt im Server-Prozess.
 *
 * `shared`-Elemente (Dokumente) sieht die Medien-Route nur mit `pin`-Scope; in
 * einem `public`-TAG ist `shared` für niemanden abrufbar. Darum der PIN-Weg.
 */
async function ensureReadSession(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  options: { pin?: string } = {},
): Promise<ReadSession> {
  const key = `${environment}|${tagId}`;
  const cached = readSessions.get(key);
  if (cached && cached.expiresAt > Date.now() && (!options.pin || cached.mode === "pin")) return cached;
  if (!config.bootstrapSecret) throw new MediaSessionError("Ohne Bootstrap-Secret sind keine Medien verfügbar.", "bootstrap_secret_missing", 503);

  const record = await readRoutingEntry(config, tagId);
  const protection = protectionModeOf(record);
  const mode: SessionMode | null = options.pin ? "pin" : protection === "public" ? "public" : null;
  if (mode === "pin" && protection !== "pin_required") {
    throw new MediaSessionError(
      protection === "public"
        ? "Dieser TAG ist öffentlich – ein PIN ist nicht nötig."
        : `Für diesen TAG gibt es keinen PIN-Schutz (${protection || "unbekannt"}).`,
      "pin_not_supported",
      409,
    );
  }
  if (!mode) {
    throw new MediaSessionError(
      `Medien gibt es nur für öffentliche TAGs oder mit PIN (${protection || "unbekannt"}).`,
      protection === "login_required" ? "login_required" : protection === "closed" ? "closed" : "pin_required",
    );
  }

  const accessVersion = Number(record.access_version);
  const revision = Number(record.content_revision);
  if (!Number.isSafeInteger(accessVersion) || accessVersion < 1 || !Number.isSafeInteger(revision) || revision < 1) {
    throw new MediaSessionError("Routing-Eintrag ist unvollständig.", "routing_unreadable", 404);
  }

  const exp = Math.floor(Date.now() / 1000) + 45;
  const nonce = randomUUID();
  // `verify-pin` prüft die Signatur mit `mode=pin_required` – so signiert auch der Edge-Router.
  const bootstrapMode = mode === "pin" ? "pin_required" : "public";
  const sig = bootstrapSignature(config.bootstrapSecret, { tagId, mode: bootstrapMode, accessVersion, revision, nonce, exp });
  const target = mode === "pin"
    ? new URL("/api/verify-pin", config.apiBaseUrl)
    : new URL(`/api/v1/tags/${tagId}/access/public`, config.apiBaseUrl);
  const authBody = mode === "pin"
    ? { tagId, pin: options.pin, mode: bootstrapMode, accessVersion, revision, nonce, exp, sig }
    : { mode: bootstrapMode, accessVersion, revision, nonce, exp, sig };
  const authResponse = await fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(authBody),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!authResponse.ok) {
    if (mode === "pin") throw new MediaSessionError("PIN wurde abgelehnt.", "pin_rejected", authResponse.status === 429 ? 429 : 401);
    throw new MediaSessionError(`Öffentliche Sitzung wurde abgelehnt (HTTP ${authResponse.status}).`, "routing_unreadable", 404);
  }
  const cookies = authResponse.headers.getSetCookie?.() ?? [authResponse.headers.get("set-cookie") ?? ""];
  const cookie = (cookies.find((entry) => entry.startsWith("myqr24_tag_access=")) ?? "").split(";")[0];
  if (!cookie.startsWith("myqr24_tag_access=")) throw new MediaSessionError("Antwort enthielt keine TAG-Session.", "routing_unreadable", 404);

  const session: ReadSession = { cookie, expiresAt: Date.now() + READ_SESSION_TTL_MS, mode, revision };
  readSessions.set(key, session);
  return session;
}

export interface MediaAvailability {
  /** Die Medien-Route liefert mit der aktuellen Sitzung Bytes. */
  available: boolean;
  /** Der TAG verlangt einen PIN und es gibt noch keine Mitglieder-Session. */
  requiresPin: boolean;
  mode: SessionMode | "pin_required" | "login_required" | "closed" | "unknown";
  reason?: MediaProblem;
}

/**
 * Medien-Lage für die Live-Ansicht – ohne Session zu erzeugen und ohne Fehler
 * zu werfen. `handleReadMedia` entscheidet danach selbst.
 */
async function mediaAvailability(environment: string, config: ProxyConfig, tagId: string): Promise<MediaAvailability> {
  const cached = readSessions.get(`${environment}|${tagId}`);
  if (cached && cached.expiresAt > Date.now()) return { available: true, requiresPin: false, mode: cached.mode };
  if (!config.bootstrapSecret) return { available: false, requiresPin: false, mode: "unknown", reason: "bootstrap_secret_missing" };
  try {
    const protection = protectionModeOf(await readRoutingEntry(config, tagId));
    if (protection === "public") return { available: true, requiresPin: false, mode: "public" };
    if (protection === "pin_required") return { available: false, requiresPin: true, mode: "pin_required" };
    if (protection === "login_required") return { available: false, requiresPin: false, mode: "login_required", reason: "login_required" };
    if (protection === "closed") return { available: false, requiresPin: false, mode: "closed", reason: "closed" };
    return { available: false, requiresPin: false, mode: "unknown", reason: "routing_unreadable" };
  } catch (caught) {
    return {
      available: false,
      requiresPin: false,
      mode: "unknown",
      reason: caught instanceof MediaSessionError ? caught.reason : "routing_unreadable",
    };
  }
}

/** Inhalte der Live-Ansicht: ein Aufruf liefert Blöcke **und** Items. */
async function handleReadView(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  viewAs: string,
  response: ServerResponse<IncomingMessage>,
): Promise<void> {
  if (!config.contentReadKey) {
    jsonResponse(response, 503, { error: `Lesezugriff für ${environment} ist nicht konfiguriert.` });
    return;
  }
  const url = new URL(`/api/v1/tags/${tagId}/content`, config.apiBaseUrl);
  url.searchParams.set("elements", "true");
  url.searchParams.set("items", "true");
  url.searchParams.set("viewAs", viewAs);
  const upstream = await fetch(url, {
    headers: { authorization: `Bearer ${config.contentReadKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  const body: unknown = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    jsonResponse(response, upstream.status, body ?? { error: "Lese-API lieferte keine JSON-Antwort." });
    return;
  }
  const etag = upstream.headers.get("etag");
  // Medien hängen am Session-Scope, nicht an `viewAs` – der Hinweis gehört zur Antwort.
  const media = await mediaAvailability(environment, config, tagId);
  jsonResponse(response, 200, { environment, ...(etag ? { etag } : {}), media, document: body });
}

/** Medien-Bytes durch den Dev-Server – die Session bleibt serverseitig. */
async function handleReadMedia(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  contentId: string,
  request: IncomingMessage,
  response: ServerResponse<IncomingMessage>,
): Promise<void> {
  const session = await ensureReadSession(environment, config, tagId);
  const range = typeof request.headers.range === "string" ? request.headers.range : "";
  const upstream = await fetch(new URL(`/api/v1/tags/${tagId}/items/${contentId}/media`, config.apiBaseUrl), {
    headers: { cookie: session.cookie, ...(range ? { range } : {}) },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  if (!upstream.ok && upstream.status !== 206) {
    jsonResponse(response, upstream.status === 404 ? 404 : 502, {
      error: `Medien nicht verfügbar (HTTP ${upstream.status}).`,
    });
    return;
  }
  const bytes = Buffer.from(await upstream.arrayBuffer());
  const disposition = upstream.headers.get("content-disposition");
  const fileName = fileNameFromDisposition(disposition);
  response.statusCode = upstream.status === 206 ? 206 : 200;
  response.setHeader("content-type", resolvedContentType(upstream.headers.get("content-type") ?? "", bytes, fileName));
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-length", String(bytes.byteLength));
  // Der Worker liefert Dokumente als `attachment`; im Designer sollen PDFs im
  // Tab aufgehen – sonst startet jeder Klick einen Download.
  response.setHeader("content-disposition", inlineDisposition(disposition));
  const acceptRanges = upstream.headers.get("accept-ranges");
  if (acceptRanges) response.setHeader("accept-ranges", acceptRanges);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) response.setHeader("content-range", contentRange);
  response.end(bytes);
}

/** Dateiname aus `content-disposition` – auch `filename*=UTF-8''…`. */
function fileNameFromDisposition(disposition: string | null): string | undefined {
  if (!disposition) return undefined;
  const plain = /filename="([^"]*)"/iu.exec(disposition)?.[1];
  if (plain) return plain;
  const encoded = /filename\*=UTF-8''([^;]+)/iu.exec(disposition)?.[1];
  if (!encoded) return undefined;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

/** Dokumente sollen sich öffnen lassen – deshalb nie `attachment`. */
function inlineDisposition(disposition: string | null): string {
  const name = (fileNameFromDisposition(disposition) ?? "").replace(/[^\x20-\x7e]|[\\";]/gu, "_");
  const encoded = /filename\*=UTF-8''([^;]+)/iu.exec(disposition ?? "")?.[1];
  const suffix = encoded ? `; filename*=UTF-8''${encoded}` : "";
  return name ? `inline; filename="${name}"${suffix}` : `inline${suffix}`;
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/**
 * Der Worker liefert SVG bewusst als `application/octet-stream` (Allowlist für
 * Rasterformate). Für die Vorschau braucht der Browser den echten Typ – sonst
 * bliebe das Bild leer oder das PDF lädt herunter. Nur der Dev-Proxy macht das.
 */
function resolvedContentType(upstreamType: string, bytes: Buffer, fileName: string | undefined): string {
  if (upstreamType && upstreamType !== "application/octet-stream") return upstreamType;
  const extension = fileName?.includes(".") ? fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase() : "";
  const byExtension = CONTENT_TYPE_BY_EXTENSION[extension];
  if (byExtension) return byExtension;
  const head = bytes.subarray(0, 512).toString("utf8").trimStart();
  return head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg")) ? "image/svg+xml" : "application/octet-stream";
}

/** Datei-Upload der Live-Ansicht: Rohkörper + `x-file-name` an die Item-Route. */
async function handleUpload(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  elementId: string,
  request: IncomingMessage,
  response: ServerResponse<IncomingMessage>,
): Promise<void> {
  if (!config.contentReadKey) {
    jsonResponse(response, 503, { error: `Upload für ${environment} ist nicht konfiguriert.` });
    return;
  }
  const fileName = String(request.headers["x-file-name"] ?? "");
  const contentType = String(request.headers["content-type"] ?? "");
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,120}\.[A-Za-z0-9]{1,5}$/u.test(fileName) || !contentType) {
    jsonResponse(response, 400, { error: "Dateiname (x-file-name) und Content-Type sind erforderlich." });
    return;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > MAX_UPLOAD_BYTES) {
      jsonResponse(response, 413, { error: "Datei überschreitet 26 MiB." });
      return;
    }
    chunks.push(buffer);
  }
  if (total === 0) {
    jsonResponse(response, 400, { error: "Leere Dateien sind nicht erlaubt." });
    return;
  }
  const upstream = await fetch(new URL(`/api/v1/tags/${tagId}/elements/${elementId}/items`, config.apiBaseUrl), {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.contentReadKey}`,
      "content-type": contentType,
      "x-file-name": fileName,
      "content-length": String(total),
    },
    body: Buffer.concat(chunks),
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  const body: unknown = await upstream.json().catch(() => null);
  jsonResponse(response, upstream.status, body ?? { error: "Item-API lieferte keine JSON-Antwort." });
}

/** Löschen eines Items (heute nur mit Owner-Rechten über den API-Key). */
async function handleDeleteItem(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  contentId: string,
  response: ServerResponse<IncomingMessage>,
): Promise<void> {
  if (!config.contentReadKey) {
    jsonResponse(response, 503, { error: `Löschen für ${environment} ist nicht konfiguriert.` });
    return;
  }
  const upstream = await fetch(new URL(`/api/v1/tags/${tagId}/items/${contentId}`, config.apiBaseUrl), {
    method: "DELETE",
    headers: { authorization: `Bearer ${config.contentReadKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  const body: unknown = await upstream.json().catch(() => null);
  jsonResponse(response, upstream.status, body ?? { error: "Item-API lieferte keine JSON-Antwort." });
}

function publishDevApi() {
  return {
    name: "tag-content-designer-publish-dev-api",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
        const pathname = requestUrl.pathname;
        if (!PROXY_PATHS.has(pathname)) {
          next();
          return;
        }

        const origin = request.headers.origin;
        const host = request.headers.host ?? "";
        let originHost: string | null = null;
        try {
          originHost = origin ? new URL(origin).host : null;
        } catch {
          originHost = "";
        }
        if (!isLoopbackHost(host) || originHost !== null && originHost !== host) {
          jsonResponse(response, 403, { error: "Designer-Publish ist nur vom lokalen Rechner erlaubt." });
          return;
        }
        if (pathname === READ_MEDIA_PATH) {
          if (request.method !== "GET") {
            jsonResponse(response, 405, { error: "Medien nur per GET." });
            return;
          }
          const environment = requestUrl.searchParams.get("environment") ?? "local";
          const tagId = (requestUrl.searchParams.get("tagId") ?? "").toLowerCase();
          const contentId = requestUrl.searchParams.get("contentId") ?? "";
          if (environment !== "local" && environment !== "staging") {
            jsonResponse(response, 400, { error: "Environment muss local oder staging sein." });
            return;
          }
          if (!BASE36_ID.test(tagId) || !NUMERIC_ID.test(contentId)) {
            jsonResponse(response, 400, { error: "TAG- oder Content-ID ist ungültig." });
            return;
          }
          try {
            const config = await resolveProxyConfig(environment);
            const mediaApi = new URL(config.apiBaseUrl);
            if (mediaApi.protocol !== "https:" && !(environment === "local" && mediaApi.hostname === "127.0.0.1")) {
              jsonResponse(response, 400, { error: "Medien-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
              return;
            }
            await handleReadMedia(environment, config, tagId, contentId, request, response);
          } catch (caught) {
            // Medien sind optional: 404 lässt den Renderer seinen Platzhalter zeigen.
            jsonResponse(response, 404, { error: caught instanceof Error ? caught.message : "Medien nicht verfügbar." });
          }
          return;
        }
        if (pathname === SESSION_PATH) {
          const environment = requestUrl.searchParams.get("environment") ?? "local";
          const tagId = (requestUrl.searchParams.get("tagId") ?? "").toLowerCase();
          if (environment !== "local" && environment !== "staging") {
            jsonResponse(response, 400, { error: "Environment muss local oder staging sein." });
            return;
          }
          if (!BASE36_ID.test(tagId)) {
            jsonResponse(response, 400, { error: "Base36-TAG-ID ist ungültig." });
            return;
          }
          try {
            const config = await resolveProxyConfig(environment);
            const sessionApi = new URL(config.apiBaseUrl);
            if (sessionApi.protocol !== "https:" && !(environment === "local" && sessionApi.hostname === "127.0.0.1")) {
              jsonResponse(response, 400, { error: "Medien-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
              return;
            }
            if (request.method === "DELETE") {
              // Nur die Sitzung vergessen – der nächste Medienabruf baut sie neu auf.
              readSessions.delete(`${environment}|${tagId}`);
              jsonResponse(response, 200, { ok: true, mode: "none" });
              return;
            }
            if (request.method !== "POST") {
              jsonResponse(response, 405, { error: "PIN-Sitzung nur per POST oder DELETE." });
              return;
            }
            const chunks: Buffer[] = [];
            let total = 0;
            for await (const chunk of request) {
              const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              total += buffer.byteLength;
              if (total > MAX_SESSION_BODY_BYTES) {
                jsonResponse(response, 413, { error: "PIN-Anfrage überschreitet 2 KiB." });
                return;
              }
              chunks.push(buffer);
            }
            let parsed: unknown = null;
            try {
              parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            } catch {
              parsed = null;
            }
            const pin = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { pin?: unknown }).pin : undefined;
            // Der PIN steht nur im Body (nie im Query) und wird nie protokolliert.
            if (typeof pin !== "string" || pin.length < 1 || pin.length > 20) {
              jsonResponse(response, 400, { error: "PIN muss 1 bis 20 Zeichen haben." });
              return;
            }
            const session = await ensureReadSession(environment, config, tagId, { pin });
            jsonResponse(response, 200, { ok: true, mode: session.mode, revision: session.revision });
          } catch (caught) {
            const sessionError = caught instanceof MediaSessionError ? caught : null;
            jsonResponse(response, sessionError?.status ?? 502, {
              error: caught instanceof Error ? caught.message : "PIN-Prüfung fehlgeschlagen.",
              ...(sessionError ? { reason: sessionError.reason } : {}),
            });
          }
          return;
        }

        if (pathname === UPLOAD_PATH || pathname === DELETE_ITEM_PATH) {
          const environment = requestUrl.searchParams.get("environment") ?? "local";
          const tagId = (requestUrl.searchParams.get("tagId") ?? "").toLowerCase();
          if (environment !== "local" && environment !== "staging") {
            jsonResponse(response, 400, { error: "Environment muss local oder staging sein." });
            return;
          }
          if (!BASE36_ID.test(tagId)) {
            jsonResponse(response, 400, { error: "Base36-TAG-ID ist ungültig." });
            return;
          }
          try {
            const config = await resolveProxyConfig(environment);
            const itemApi = new URL(config.apiBaseUrl);
            if (itemApi.protocol !== "https:" && !(environment === "local" && itemApi.hostname === "127.0.0.1")) {
              jsonResponse(response, 400, { error: "Item-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
              return;
            }
            if (pathname === UPLOAD_PATH) {
              if (request.method !== "POST") {
                jsonResponse(response, 405, { error: "Upload nur per POST." });
                return;
              }
              const elementId = requestUrl.searchParams.get("elementId") ?? "";
              if (!/^cel_[A-Za-z0-9_-]{1,120}$/u.test(elementId)) {
                jsonResponse(response, 400, { error: "Element-ID ist ungültig (erwartet cel_…)." });
                return;
              }
              await handleUpload(environment, config, tagId, elementId, request, response);
            } else {
              if (request.method !== "DELETE") {
                jsonResponse(response, 405, { error: "Löschen nur per DELETE." });
                return;
              }
              const contentId = requestUrl.searchParams.get("contentId") ?? "";
              if (!NUMERIC_ID.test(contentId)) {
                jsonResponse(response, 400, { error: "Content-ID ist ungültig." });
                return;
              }
              await handleDeleteItem(environment, config, tagId, contentId, response);
            }
          } catch (caught) {
            jsonResponse(response, 502, { error: caught instanceof Error ? caught.message : "Item-API nicht erreichbar." });
          }
          return;
        }
        if (request.method !== "POST") {
          jsonResponse(response, 405, { error: "Nur POST ist erlaubt." });
          return;
        }

        try {
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          for await (const chunk of request) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buffer.byteLength;
            if (totalBytes > MAX_PROXY_BODY_BYTES) {
              jsonResponse(response, 413, { error: "Anfrage überschreitet 140 KiB." });
              return;
            }
            chunks.push(buffer);
          }
          const rawBody = Buffer.concat(chunks).toString("utf8");
          const body: unknown = JSON.parse(rawBody);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            jsonResponse(response, 400, { error: "Anfrage muss ein JSON-Objekt sein." });
            return;
          }
          const input = body as Record<string, unknown>;
          const environment = input.environment;
          const tagId = input.tagId;
          if (environment !== "local" && environment !== "staging") {
            jsonResponse(response, 400, { error: "Environment muss local oder staging sein." });
            return;
          }
          if (pathname !== "/__tag-content/admin-status" && (typeof tagId !== "string" || !/^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/u.test(tagId))) {
            jsonResponse(response, 400, { error: "Base36-TAG-ID ist ungültig." });
            return;
          }

          const proxyConfig = await resolveProxyConfig(environment);
          const { apiBaseUrl, codecBaseUrl, publishKey, codecToken, testAdminKey } = proxyConfig;

          if (pathname === READ_VIEW_PATH) {
            const viewAs = input.viewAs === undefined ? "scanner" : input.viewAs;
            if (viewAs !== "scanner" && viewAs !== "guest" && viewAs !== "owner") {
              jsonResponse(response, 400, { error: "viewAs muss scanner, guest oder owner sein." });
              return;
            }
            if (typeof tagId !== "string" || !BASE36_ID.test(tagId)) {
              jsonResponse(response, 400, { error: "Base36-TAG-ID ist ungültig." });
              return;
            }
            const readApi = new URL(apiBaseUrl);
            if (readApi.protocol !== "https:" && !(environment === "local" && readApi.hostname === "127.0.0.1")) {
              jsonResponse(response, 400, { error: "Lese-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
              return;
            }
            await handleReadView(environment, proxyConfig, tagId, viewAs, response);
            return;
          }

          if (pathname === "/__tag-content/admin") {
            if (!apiBaseUrl || !testAdminKey) {
              jsonResponse(response, 503, { error: `Test-TAG-Verwaltung für ${environment} ist nicht serverseitig konfiguriert.` });
              return;
            }
            const apiUrl = new URL(apiBaseUrl);
            if (apiUrl.protocol !== "https:" && !(environment === "local" && apiUrl.hostname === "127.0.0.1")) {
              jsonResponse(response, 400, { error: "Verwaltungs-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
              return;
            }
            const operation = input.operation;
            if (operation !== "get" && operation !== "save" && operation !== "delete") {
              jsonResponse(response, 400, { error: "Unbekannte Test-TAG-Operation." });
              return;
            }
            const numericId = input.tagNumericId;
            if (typeof numericId !== "string" || !/^[1-9][0-9]{0,15}$/u.test(numericId)) {
              jsonResponse(response, 400, { error: "Numeric-ID fehlt oder ist ungültig." });
              return;
            }
            if (!codecBaseUrl || !codecToken) {
              jsonResponse(response, 503, { error: "Codec-Credentials sind serverseitig nicht konfiguriert." });
              return;
            }
            const decoded = await fetch(new URL("/api/v1/codec/decode", codecBaseUrl), {
              method: "POST",
              headers: { authorization: `Bearer ${codecToken}`, "content-type": "application/json" },
              body: JSON.stringify({ tagId }),
              redirect: "error",
              signal: AbortSignal.timeout(30_000),
            });
            const decodedBody: unknown = await decoded.json().catch(() => null);
            const decodedId = (decodedBody as { tag?: { value?: unknown } } | null)?.tag?.value;
            if (!decoded.ok || decodedId !== numericId) {
              jsonResponse(response, 400, { error: "Base36- und Numeric-ID stimmen laut Codec nicht überein." });
              return;
            }
            const method = operation === "get" ? "GET" : operation === "save" ? "PUT" : "DELETE";
            const adminUrl = new URL(`/api/test-admin/tags/${tagId}`, apiBaseUrl);
            if (method === "GET") adminUrl.searchParams.set("numericId", numericId);
            const adminResponse = await fetch(adminUrl, {
              method,
              headers: {
                authorization: `Bearer ${testAdminKey}`,
                ...(method === "GET" ? {} : { "content-type": "application/json" }),
              },
              ...(method === "GET" ? {} : { body: JSON.stringify({ ...input, tagNumericId: numericId }) }),
              redirect: "error",
              signal: AbortSignal.timeout(30_000),
            });
            const adminBody: unknown = await adminResponse.json().catch(() => null);
            jsonResponse(response, adminResponse.status, adminBody ?? { error: "Test-TAG-API lieferte keine JSON-Antwort." });
            return;
          }

          if (pathname === "/__tag-content/admin-status") {
            if (!apiBaseUrl || !testAdminKey) {
              jsonResponse(response, 200, { enabled: false, environment });
              return;
            }
            const apiUrl = new URL(apiBaseUrl);
            if (apiUrl.protocol !== "https:" && !(environment === "local" && apiUrl.hostname === "127.0.0.1")) {
              jsonResponse(response, 200, { enabled: false, environment });
              return;
            }
            const statusResponse = await fetch(new URL("/api/test-admin/status", apiBaseUrl), {
              headers: { authorization: `Bearer ${testAdminKey}` },
              redirect: "error",
              signal: AbortSignal.timeout(10_000),
            });
            const statusBody: unknown = await statusResponse.json().catch(() => null);
            if (!statusResponse.ok) {
              jsonResponse(response, 200, {
                enabled: false,
                environment,
                error: statusResponse.status === 404 || statusResponse.status === 401
                  ? "Staging-Worker hat die Admin-Prüfung abgelehnt. Prüfe TAG_TEST_ADMIN_KEY_S01 und starte den Designer-Dev-Server neu."
                  : `Staging-Worker antwortete mit HTTP ${statusResponse.status}; die Admin-API bleibt deaktiviert.`,
              });
              return;
            }
            if (statusBody && typeof statusBody === "object" && !Array.isArray(statusBody)) {
              jsonResponse(response, 200, statusBody);
              return;
            }
            jsonResponse(response, 200, { enabled: false, environment, error: "Staging-Worker lieferte keine gültige Statusantwort." });
            return;
          }

          if (!codecBaseUrl || !codecToken) {
            jsonResponse(response, 503, { error: `Codec-Credentials für ${environment} sind serverseitig nicht konfiguriert.` });
            return;
          }
          if (environment === "staging" && new URL(codecBaseUrl).protocol !== "https:") {
            jsonResponse(response, 400, { error: "Staging-Codec muss über HTTPS erreichbar sein." });
            return;
          }

          if (pathname === "/__tag-content/resolve") {
            if (typeof tagId !== "string" || !/^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/u.test(tagId)) {
              jsonResponse(response, 400, { error: "Base36-TAG-ID ist ungültig." });
              return;
            }
            const decoded = await fetch(new URL("/api/v1/codec/decode", codecBaseUrl), {
              method: "POST",
              headers: { authorization: `Bearer ${codecToken}`, "content-type": "application/json" },
              body: JSON.stringify({ tagId }),
              redirect: "error",
              signal: AbortSignal.timeout(30_000),
            });
            const decodedBody: unknown = await decoded.json().catch(() => null);
            if (!decoded.ok) {
              jsonResponse(response, decoded.status, { error: "TAG-ID konnte nicht dekodiert werden.", details: decodedBody });
              return;
            }
            const numericId = (decodedBody as { tag?: { value?: unknown } } | null)?.tag?.value;
            if (typeof numericId !== "string" || !/^[1-9][0-9]{0,15}$/u.test(numericId)) {
              jsonResponse(response, 502, { error: "Codec lieferte keine gültige numerische TAG-ID." });
              return;
            }
            jsonResponse(response, 200, { tagId: tagId.toLowerCase(), tagNumericId: numericId });
            return;
          }

          if (!apiBaseUrl || !publishKey) {
            jsonResponse(response, 503, { error: `Publisher-Credentials für ${environment} sind serverseitig nicht konfiguriert.` });
            return;
          }
          const apiUrl = new URL(apiBaseUrl);
          if (apiUrl.protocol !== "https:" && !(environment === "local" && apiUrl.hostname === "127.0.0.1")) {
            jsonResponse(response, 400, { error: "Publish-API muss HTTPS verwenden (lokal ausschließlich 127.0.0.1)." });
            return;
          }

          if (pathname === "/__tag-content/source") {
            const revision = input.revision;
            let query = "";
            if (revision !== undefined && revision !== null && revision !== "") {
              if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
                jsonResponse(response, 400, { error: "Revision muss eine positive Ganzzahl sein." });
                return;
              }
              query = `?revision=${revision}`;
            }
            const sourceResponse = await fetch(new URL(`/api/v1/tags/${tagId}/content/template${query}`, apiBaseUrl), {
              method: "GET",
              headers: { authorization: `Bearer ${publishKey}` },
              redirect: "error",
              signal: AbortSignal.timeout(20_000),
            });
            const sourceText = await sourceResponse.text();
            if (!sourceResponse.ok) {
              let parsed: unknown = null;
              try { parsed = JSON.parse(sourceText); } catch { parsed = null; }
              jsonResponse(response, sourceResponse.status, parsed ?? { error: "Original-Quelle konnte nicht geladen werden." });
              return;
            }
            let sourceTemplate: unknown;
            try {
              sourceTemplate = JSON.parse(sourceText);
            } catch {
              jsonResponse(response, 502, { error: "Original-Quelle ist kein gültiges JSON." });
              return;
            }
            const headerRevision = Number(sourceResponse.headers.get("x-content-revision") ?? "");
            jsonResponse(response, 200, {
              tagId,
              revision: Number.isSafeInteger(headerRevision) && headerRevision > 0 ? headerRevision : null,
              template: sourceTemplate,
            });
            return;
          }

          const numericId = input.tagNumericId;
          const template = input.template;
          if (typeof numericId !== "string" || !/^[1-9][0-9]{0,15}$/u.test(numericId)) {
            jsonResponse(response, 400, { error: "Numerische TAG-ID fehlt oder ist ungültig." });
            return;
          }
          if (!template || typeof template !== "object" || Array.isArray(template)) {
            jsonResponse(response, 400, { error: "Template muss ein JSON-Objekt sein." });
            return;
          }
          const document = template as Record<string, unknown>;
          if (document.schema !== TEMPLATE_SCHEMA) {
            jsonResponse(response, 400, { error: `Erwartet wird ein TAG-Content-Template (${TEMPLATE_SCHEMA}).` });
            return;
          }
          // Ältere Dateien werden migriert; das Original bleibt inhaltlich erhalten.
          let publishTemplate: Record<string, unknown>;
          try {
            publishTemplate = migrateDocument(template).document;
          } catch (caught) {
            jsonResponse(response, 400, {
              error: caught instanceof Error ? caught.message : "Template-Version wird nicht unterstützt.",
            });
            return;
          }
          if (input.confirm !== `PUBLISH ${tagId}`) {
            jsonResponse(response, 400, { error: "Publish-Bestätigung stimmt nicht mit der TAG-ID überein." });
            return;
          }

          const expectedRevision = input.expectedRevision;
          if (expectedRevision !== undefined && (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1)) {
            jsonResponse(response, 400, { error: "Revision muss eine positive Ganzzahl sein." });
            return;
          }
          const tagName = typeof input.tagName === "string" && input.tagName.trim()
            ? input.tagName.trim()
            : (document.template as { name?: string } | undefined)?.name;
          const publishResponse = await fetch(new URL(`/api/v1/tags/${tagId}/content`, apiBaseUrl), {
            method: "PUT",
            headers: { authorization: `Bearer ${publishKey}`, "content-type": "application/json" },
            body: JSON.stringify({ tagId, tagNumericId: numericId, tagName, ...(expectedRevision === undefined ? {} : { expectedRevision }), template: publishTemplate }),
            redirect: "error",
            signal: AbortSignal.timeout(20_000),
          });
          const publishBody: unknown = await publishResponse.json().catch(() => null);
          jsonResponse(response, publishResponse.status, publishBody ?? { error: "Publisher lieferte keine JSON-Antwort." });
        } catch (caught) {
          const message = caught instanceof Error ? caught.message : "Unbekannter Proxy-Fehler.";
          jsonResponse(response, 502, { error: message });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), publishDevApi()],
  server: {
    host: "127.0.0.1",
    port: 5180,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4180,
    strictPort: true,
  },
  build: {
    // Der RTF-Editor (ProseMirror/Tiptap) ist bewusst enthalten; das Tool läuft offline
    // ohne CDN. Tabellen/Drop-/Gapcursor werden nicht gebündelt (siehe SPECIFICATION §12).
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "dev-proxy.test.ts", "projection-parity.test.ts"],
    environment: "node",
    setupFiles: ["./src/test/setup.ts"],
  },
});

