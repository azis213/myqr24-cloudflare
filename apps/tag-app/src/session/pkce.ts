/**
 * Authorization Code + PKCE (RFC 7636, S256) für die TAG-App.
 *
 * Die App hält kein Secret; der Verifier entsteht im Browser, wird nur im
 * `sessionStorage` abgelegt und nach dem Tausch gelöscht (ADR-004).
 *
 * Alle Funktionen hier sind **rein** (kein DOM, keine Navigation), damit sie
 * ohne Browser testbar sind. Was den Browser braucht (`window.location`),
 * steht in `accountApi.ts` und in den Auth-Seiten.
 */

/** Erlaubte Rücksprungziele (Spezifikation §3.4). */
export const RETURN_TO_PREFIXES = [
  "/tags",
  "/tarife",
  "/zahlungen",
  "/einstellungen",
  "/benachrichtigungen",
  "/scanlist",
  "/accounts",
  "/scanner",
] as const;

export const DEFAULT_RETURN_TO = "/tags";

/** Ablage des laufenden Anmeldevorgangs. */
export const PENDING_KEY = "myqr24.pkce";

const MAX_RETURN_TO_LENGTH = 512;

export interface PendingAuthorization {
  verifier: string;
  state: string;
  returnTo: string;
  /** Epoch-Millisekunden; ältere Vorgänge gelten als abgelaufen. */
  createdAt: number;
}

export interface CallbackParams {
  code?: string;
  state?: string;
  error?: string;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/** Base64url ohne Padding (RFC 4648 §5). */
export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** 32 Zufallsbytes → 43 Zeichen Verifier (`[A-Za-z0-9-._~]`, 43–128). */
export function createVerifier(bytes: Uint8Array = randomBytes(32)): string {
  return base64Url(bytes);
}

/** 16 Zufallsbytes → `state` (Nonce gegen CSRF im Rückweg). */
export function createState(bytes: Uint8Array = randomBytes(16)): string {
  return base64Url(bytes);
}

/** `code_challenge` = BASE64URL(SHA-256(verifier)). */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/**
 * Prüft ein Rücksprungziel und gibt es normalisiert zurück.
 *
 * Erlaubt sind ausschließlich relative Pfade der eigenen Origin, die mit einem
 * Eintrag aus `RETURN_TO_PREFIXES` beginnen. Alles andere (`https://…`,
 * `//host`, `javascript:`, Steuerzeichen, Backslashes) fällt auf
 * `DEFAULT_RETURN_TO` zurück – eine offene Weiterleitung ist damit
 * ausgeschlossen.
 */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_RETURN_TO;
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_RETURN_TO_LENGTH) return DEFAULT_RETURN_TO;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return DEFAULT_RETURN_TO;
  if (candidate.includes("\\") || /[\u0000-\u001f\u007f]/.test(candidate)) return DEFAULT_RETURN_TO;
  if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) return DEFAULT_RETURN_TO;

  const path = candidate.split(/[?#]/)[0] ?? "";
  const allowed = RETURN_TO_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
  return allowed ? candidate : DEFAULT_RETURN_TO;
}

export interface AuthorizeInput {
  accountUrl: string;
  callbackUrl: string;
  state: string;
  codeChallenge: string;
  lang?: string;
}

/** Login-URL der account-app mit PKCE-Parametern. */
export function buildAuthorizeUrl(input: AuthorizeInput): string {
  const base = input.accountUrl.replace(/\/+$/, "");
  const url = new URL(`${base}/login`);
  url.searchParams.set("redirect_uri", input.callbackUrl);
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (input.lang) url.searchParams.set("lang", input.lang);
  return url.toString();
}

/** Parameter des Rückwegs (`?code=&state=` oder `?error=`). */
export function parseCallback(search: string): CallbackParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const code = params.get("code") ?? undefined;
  const state = params.get("state") ?? undefined;
  const error = params.get("error") ?? undefined;
  if (error) return { error };
  if (!code || !state) return {};
  return { code, state };
}

/** Laufender Vorgang ist nach 10 Minuten ungültig. */
export const PENDING_TTL_MS = 10 * 60 * 1000;

export function isPendingFresh(pending: PendingAuthorization, now = Date.now()): boolean {
  return Number.isFinite(pending.createdAt) && now - pending.createdAt <= PENDING_TTL_MS;
}

/**
 * Ordnet den Rückweg dem gespeicherten Vorgang zu.
 *
 * Prüft beides: gültigen `state` und frischen Vorgang. Ein fremder oder alter
 * `state` darf niemals ein Token erzeugen.
 */
export function matchPending(
  pending: PendingAuthorization | null,
  callback: CallbackParams,
  now = Date.now(),
): { ok: true; pending: PendingAuthorization } | { ok: false; reason: "missing" | "state" | "expired" } {
  if (!pending) return { ok: false, reason: "missing" };
  if (!callback.state || callback.state !== pending.state) return { ok: false, reason: "state" };
  if (!isPendingFresh(pending, now)) return { ok: false, reason: "expired" };
  return { ok: true, pending };
}
