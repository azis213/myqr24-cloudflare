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
const MAX_UPLOAD_BYTES = 26 * 1024 * 1024;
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
]);

interface ReadSession {
  cookie: string;
  expiresAt: number;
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
 * Holt eine öffentliche Lese-Session für die Medien-Route.
 *
 * Die Route ist sessiongeschützt (`myqr24_tag_access`); der Designer hat keinen
 * QR-Bootstrap. Deshalb signiert der Dev-Server den Bootstrap selbst – mit den
 * Werten aus dem Routing-Eintrag. Das Cookie bleibt im Server-Prozess.
 *
 * Der Routing-Eintrag wird **ohne** `numericId` gelesen: Für den Bootstrap
 * zählen nur `access_version`/`content_revision`, und der Cross-Check würde bei
 * historisch gewachsenen Testdaten (Base36 ↔ Numeric) grundlos scheitern.
 */
async function ensureReadSession(environment: string, config: ProxyConfig, tagId: string): Promise<ReadSession> {
  const key = `${environment}|${tagId}`;
  const cached = readSessions.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;
  if (!config.bootstrapSecret) throw new Error("Ohne Bootstrap-Secret sind keine Medien verfügbar.");
  if (!config.testAdminKey) throw new Error("Ohne Verwaltungs-Key ist keine Lese-Session möglich.");

  const adminResponse = await fetch(new URL(`/api/test-admin/tags/${tagId}`, config.apiBaseUrl), {
    headers: { authorization: `Bearer ${config.testAdminKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const record = (await adminResponse.json().catch(() => null)) as Record<string, unknown> | null;
  if (!adminResponse.ok || !record) {
    throw new Error(`Routing-Eintrag ist nicht lesbar (HTTP ${adminResponse.status}).`);
  }
  if (record.protection_mode !== "public") {
    throw new Error(`Medien gibt es nur für öffentliche TAGs (${String(record.protection_mode)}).`);
  }
  const accessVersion = Number(record.access_version);
  const revision = Number(record.content_revision);
  if (!Number.isSafeInteger(accessVersion) || accessVersion < 1 || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Routing-Eintrag ist unvollständig.");
  }

  const exp = Math.floor(Date.now() / 1000) + 45;
  const nonce = randomUUID();
  const sig = bootstrapSignature(config.bootstrapSecret, {
    tagId,
    mode: "public",
    accessVersion,
    revision,
    nonce,
    exp,
  });
  const authResponse = await fetch(new URL(`/api/v1/tags/${tagId}/access/public`, config.apiBaseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "public", accessVersion, revision, nonce, exp, sig }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!authResponse.ok) throw new Error(`Öffentliche Sitzung wurde abgelehnt (HTTP ${authResponse.status}).`);
  const cookies = authResponse.headers.getSetCookie?.() ?? [authResponse.headers.get("set-cookie") ?? ""];
  const cookie = (cookies.find((entry) => entry.startsWith("myqr24_tag_access=")) ?? "").split(";")[0];
  if (!cookie.startsWith("myqr24_tag_access=")) throw new Error("Antwort enthielt keine TAG-Session.");

  const session: ReadSession = { cookie, expiresAt: Date.now() + READ_SESSION_TTL_MS };
  readSessions.set(key, session);
  return session;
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
  jsonResponse(response, 200, { environment, ...(etag ? { etag } : {}), document: body });
}

/** Medien-Bytes durch den Dev-Server – die Session bleibt serverseitig. */
async function handleReadMedia(
  environment: string,
  config: ProxyConfig,
  tagId: string,
  contentId: string,
  response: ServerResponse<IncomingMessage>,
): Promise<void> {
  const session = await ensureReadSession(environment, config, tagId);
  const upstream = await fetch(new URL(`/api/v1/tags/${tagId}/items/${contentId}/media`, config.apiBaseUrl), {
    headers: { cookie: session.cookie },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  if (!upstream.ok) {
    jsonResponse(response, upstream.status === 404 ? 404 : 502, {
      error: `Medien nicht verfügbar (HTTP ${upstream.status}).`,
    });
    return;
  }
  const bytes = Buffer.from(await upstream.arrayBuffer());
  const upstreamType = upstream.headers.get("content-type") ?? "application/octet-stream";
  response.statusCode = 200;
  response.setHeader("content-type", upstreamType === "application/octet-stream" && looksLikeSvg(bytes) ? "image/svg+xml" : upstreamType);
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-length", String(bytes.byteLength));
  response.end(bytes);
}

/**
 * Der Worker liefert SVG bewusst als `application/octet-stream` (Allowlist für
 * Rasterformate). Für die lokale Vorschau braucht der Browser den echten Typ –
 * sonst bliebe das Testbild leer. Nur der Dev-Proxy macht das.
 */
function looksLikeSvg(bytes: Buffer): boolean {
  const head = bytes.subarray(0, 512).toString("utf8").trimStart();
  return head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"));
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
            await handleReadMedia(environment, config, tagId, contentId, response);
          } catch (caught) {
            // Medien sind optional: 404 lässt den Renderer seinen Platzhalter zeigen.
            jsonResponse(response, 404, { error: caught instanceof Error ? caught.message : "Medien nicht verfügbar." });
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

