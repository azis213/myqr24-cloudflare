import type { PublicTagView } from "../features/vault/types";

export type BootstrapMode = "public" | "pin_required" | "login_required" | "closed";

export interface TagBootstrap {
  mode: BootstrapMode;
  accessVersion: number;
  revision: number;
  nonce: string;
  expiresAt: number;
  signature: string;
}

export class TagAccessError extends Error {
  constructor(
    message = "Die TAG-Berechtigung konnte nicht bestätigt werden.",
    readonly status?: number,
  ) {
    super(message);
    this.name = "TagAccessError";
  }
}

/** Auskunft über die ausgestellte Session (Anzeige und Scanlist, kein Token). */
export interface TagSessionInfo {
  tagId: string;
  scope: "public" | "pin" | "login";
  expiresAt: string;
  ttlSeconds: number;
}

const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;

function queryBootstrap(search: string): TagBootstrap | null {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  const accessVersion = Number(params.get("av"));
  const revision = Number(params.get("rv"));
  const nonce = params.get("nonce");
  const expiresAt = Number(params.get("exp"));
  const signature = params.get("sig");
  if (!(["public", "pin_required", "login_required", "closed"] as string[]).includes(mode ?? "") || !Number.isSafeInteger(accessVersion) || accessVersion < 1 || !Number.isSafeInteger(revision) || revision < 1 || !nonce || !signature || !Number.isSafeInteger(expiresAt)) return null;
  return { mode: mode as BootstrapMode, accessVersion, revision, nonce, expiresAt, signature };
}

export function bootstrapFromLocation(tagId: string, search = window.location.search): TagBootstrap | null {
  return TAG_ID.test(tagId) ? queryBootstrap(search) : null;
}

function requestBody(bootstrap: TagBootstrap) {
  return { mode: bootstrap.mode, accessVersion: bootstrap.accessVersion, revision: bootstrap.revision, nonce: bootstrap.nonce, exp: bootstrap.expiresAt, sig: bootstrap.signature };
}

async function fetchJson(path: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(path, { credentials: "include", headers: { "content-type": "application/json", ...(init.headers ?? {}) }, ...init });
  if (!response.ok) throw new TagAccessError(undefined, response.status);
  return response.json();
}

function sessionInfo(value: unknown, tagId: string, fallbackScope: TagSessionInfo["scope"]): TagSessionInfo {
  const session = value && typeof value === "object" && !Array.isArray(value)
    ? (value as { session?: unknown }).session
    : undefined;
  const record = session && typeof session === "object" && !Array.isArray(session)
    ? (session as Record<string, unknown>)
    : {};
  const expiresAt = typeof record.expiresAt === "string" ? record.expiresAt : "";
  const ttlSeconds = typeof record.ttlSeconds === "number" ? record.ttlSeconds : 0;
  const scope = record.scope === "public" || record.scope === "pin" || record.scope === "login"
    ? record.scope
    : fallbackScope;
  return { tagId, scope, expiresAt, ttlSeconds };
}

export async function authorizePublic(tagId: string, bootstrap: TagBootstrap): Promise<TagSessionInfo> {
  const value = await fetchJson(`/api/v1/tags/${encodeURIComponent(tagId)}/access/public`, {
    method: "POST",
    body: JSON.stringify(requestBody(bootstrap)),
  });
  return sessionInfo(value, tagId, "public");
}

export async function verifyPin(tagId: string, pin: string, bootstrap: TagBootstrap): Promise<TagSessionInfo> {
  const value = await fetchJson("/api/verify-pin", {
    method: "POST",
    body: JSON.stringify({ tagId, pin, ...requestBody(bootstrap) }),
  });
  return sessionInfo(value, tagId, "pin");
}

/**
 * PIN-Reentry aus der Scanlist: Die Scan-Quittung liegt als `HttpOnly`-Cookie
 * vor, deshalb genügt der PIN. Bei Erfolg stellt der Server ein **neues** Token
 * mit der vom Owner bestimmten Laufzeit aus – ohne neuen Scan.
 */
export async function reenterWithPin(tagId: string, pin: string): Promise<TagSessionInfo> {
  const value = await fetchJson(`/api/v1/tags/${encodeURIComponent(tagId)}/access/reauth`, {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
  return sessionInfo(value, tagId, "pin");
}

/** Meldet dieses Gerät ab: Session und Scan-Quittung werden serverseitig widerrufen. */
export async function revokeTagAccess(tagId: string): Promise<void> {
  await fetch(`/api/v1/tags/${encodeURIComponent(tagId)}/access/revoke`, {
    method: "POST",
    credentials: "include",
  });
}

/** Status der Geräte-Session (ohne Signatur); Grundlage für „Öffnen ohne PIN". */
export interface TagSessionStatus {
  tagId: string;
  authenticated: boolean;
  scope: "public" | "pin" | "login" | null;
  expiresAt: string | null;
  scanStored: boolean;
}

export type SessionStatusResult =
  | { kind: "ok"; status: TagSessionStatus }
  | { kind: "none" }
  | { kind: "error" };

export async function loadSessionStatus(tagId: string): Promise<SessionStatusResult> {
  const normalized = tagId.toLowerCase();
  if (!TAG_ID.test(normalized)) return { kind: "error" };
  try {
    const response = await fetch(`/api/v1/tags/${encodeURIComponent(normalized)}/access/session`, {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (response.status === 404) return { kind: "none" };
    if (!response.ok) return { kind: "error" };
    const value = (await response.json()) as Record<string, unknown>;
    return {
      kind: "ok",
      status: {
        tagId: normalized,
        authenticated: value.authenticated === true,
        scope: value.scope === "public" || value.scope === "pin" || value.scope === "login" ? value.scope : null,
        expiresAt: typeof value.expiresAt === "string" ? value.expiresAt : null,
        scanStored: value.scanStored === true,
      },
    };
  } catch {
    return { kind: "error" };
  }
}

export async function loadAuthorizedView(tagId: string): Promise<PublicTagView> {
  const value = await fetchJson(`/api/v1/tags/${encodeURIComponent(tagId)}/content`, { method: "GET" });
  if (!value || typeof value !== "object" || !("view" in value)) throw new TagAccessError("Der TAG-Inhaltsvertrag ist ungültig.");
  return (value as { view: PublicTagView }).view;
}

export async function getMediaUrl(tagId: string, contentId: string, variant: string): Promise<{ url: string; expiresAt: number; contentType: string }> {
  const value = await fetchJson("/api/get-image-url", { method: "POST", body: JSON.stringify({ tagId, contentId, variant }) });
  if (!value || typeof value !== "object" || !("url" in value) || typeof (value as { url: unknown }).url !== "string") throw new TagAccessError("Die Medienadresse konnte nicht erstellt werden.");
  return value as { url: string; expiresAt: number; contentType: string };
}

export function getContentItemUrl(tagId: string, contentId: string): string {
  if (!TAG_ID.test(tagId) || !/^[1-9][0-9]{0,15}$/.test(contentId)) throw new TagAccessError("Die Medienreferenz ist ungültig.");
  return `/api/v1/tags/${encodeURIComponent(tagId)}/items/${encodeURIComponent(contentId)}/media`;
}

export function clearBootstrapParameters(): void {
  const url = new URL(window.location.href);
  for (const parameter of ["mode", "av", "rv", "nonce", "exp", "sig"]) url.searchParams.delete(parameter);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}