/**
 * Client-JavaScript der Startseite (Authorization Code + PKCE, RFC 7636).
 *
 * Die Startseite ist statisch; sie hält keine eigenen Cookies und braucht keinen
 * API-Key. Ablauf:
 *   1. Klick auf „Anmelden": Verifier + state erzeugen, `code_challenge` (S256)
 *      an das Login-Ziel hängen, Verifier im sessionStorage merken.
 *   2. Rücksprung auf /auth/callback?code=…&state=…: state prüfen, Code zusammen
 *      mit dem Verifier gegen ein Token tauschen (`POST /api/v1/token`).
 *   3. Token im sessionStorage; die Kopfzeile fragt `GET /api/v1/session` mit
 *      `Authorization: Bearer`.
 *
 * Ohne JavaScript bleibt die Seite vollständig nutzbar (nur ohne Konto-Chip).
 *
 * Die Datei importiert das Stylesheet, damit Vite CSS und JavaScript in einem
 * Lauf bündelt und beide mit Inhalts-Hash ausliefert.
 */
import "../styles/site.css";

const STATE_KEY = "myqr24_pkce_state";
const VERIFIER_KEY = "myqr24_pkce_verifier";
const TOKEN_KEY = "myqr24_session";

interface StoredSession {
  token: string;
  expiresAt?: string;
  email?: string;
}

interface TokenPayload {
  token: string;
  expiresAt?: string;
  user?: { email?: string };
}

interface SessionPayload {
  authenticated?: boolean;
  user?: { email?: string };
}

interface CsrfPayload {
  csrf_token?: string;
}

function base64url(bytes: Uint8Array): string {
  const binary = Array.prototype.map
    .call(bytes, (byte: number) => String.fromCharCode(byte))
    .join("");

  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);

  return bytes;
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await window.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );

  return base64url(new Uint8Array(digest));
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  if (text) {
    node.textContent = text;
  }

  return node;
}

function slot(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-auth-slot]");
}

function accountBase(target: HTMLElement): string {
  return new URL(target.dataset.accountUrl ?? "").origin;
}

/* ---------- Anmeldung starten (PKCE) ---------- */

async function startLogin(link: HTMLAnchorElement): Promise<void> {
  const verifier = base64url(randomBytes(32));
  const state = base64url(randomBytes(16));
  const challenge = await challengeFor(verifier);

  try {
    window.sessionStorage.setItem(VERIFIER_KEY, verifier);
    window.sessionStorage.setItem(STATE_KEY, state);
  } catch {
    return;
  }

  const url = new URL(link.href, window.location.origin);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  window.location.assign(url.toString());
}

/* ---------- Rücksprung: Code gegen Token tauschen ---------- */

function setCallbackMessage(text: string): void {
  const target = document.querySelector<HTMLElement>("[data-auth-message]");

  if (target) {
    target.textContent = text;
  }
}

async function completeLogin(): Promise<void> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const target = slot();

  if (!target || !code) {
    setCallbackMessage("Es kam kein Anmelde-Code an. Bitte erneut anmelden.");
    return;
  }

  let storedState: string | null = null;
  let verifier: string | null = null;

  try {
    storedState = window.sessionStorage.getItem(STATE_KEY);
    verifier = window.sessionStorage.getItem(VERIFIER_KEY);
  } catch {
    setCallbackMessage("Der Browser erlaubt keinen Sitzungsspeicher. Bitte Speicher zulassen.");
    return;
  }

  if (!verifier || !state || state !== storedState) {
    setCallbackMessage("Die Anmeldung konnte nicht zugeordnet werden. Bitte erneut anmelden.");
    return;
  }

  let payload: TokenPayload;

  try {
    const response = await fetch(target.dataset.tokenUrl ?? "", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        code,
        redirect_uri: target.dataset.redirectUri,
        code_verifier: verifier,
      }),
    });

    if (!response.ok) {
      throw new Error(String(response.status));
    }

    payload = (await response.json()) as TokenPayload;
  } catch {
    setCallbackMessage("Der Anmelde-Code konnte nicht eingelöst werden. Bitte erneut anmelden.");
    return;
  }

  try {
    window.sessionStorage.setItem(
      TOKEN_KEY,
      JSON.stringify({
        token: payload.token,
        expiresAt: payload.expiresAt,
        email: payload.user?.email,
      } satisfies StoredSession),
    );
    window.sessionStorage.removeItem(VERIFIER_KEY);
    window.sessionStorage.removeItem(STATE_KEY);
  } catch {
    /* Token nicht speicherbar: Anmeldung gilt nur für diese Seite. */
  }

  window.location.replace("/de/");
}

/* ---------- Kopfzeile ---------- */

function readSession(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(TOKEN_KEY);

    if (!raw) {
      return null;
    }

    const session = JSON.parse(raw) as StoredSession | null;

    if (!session || !session.token) {
      return null;
    }

    if (session.expiresAt && Date.parse(session.expiresAt) <= Date.now()) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

function renderSignedIn(target: HTMLElement, user?: { email?: string }): void {
  const chip = element("a", "account-chip", user?.email ? user.email : "Mein Konto");
  chip.href = target.dataset.accountUrl ?? "/";
  chip.title = "Konto öffnen";

  const tags = element("a", "btn-primary btn-sm", "Meine Tags");
  tags.href = target.dataset.tagsUrl ?? "/";

  const button = element("button", "btn-link", "Abmelden");
  button.type = "button";
  button.setAttribute("data-logout", "");

  target.replaceChildren(chip, tags, button);
}

async function loadSession(target: HTMLElement): Promise<void> {
  const session = readSession();

  if (session === null) {
    return;
  }

  try {
    const response = await fetch(accountBase(target) + "/api/v1/session", {
      headers: { authorization: "Bearer " + session.token, accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 401) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      return;
    }

    if (!response.ok) {
      return;
    }

    const payload = (await response.json()) as SessionPayload;

    if (payload.authenticated === true) {
      renderSignedIn(target, payload.user);
    }
  } catch {
    /* Abgemeldet bleiben und nichts weiter tun. */
  }
}

async function logout(target: HTMLElement): Promise<void> {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* nichts zu löschen */
  }

  try {
    const csrfResponse = await fetch(target.dataset.csrfUrl ?? "", {
      credentials: "include",
      headers: { accept: "application/json" },
    });
    const payload = (await csrfResponse.json()) as CsrfPayload;

    await fetch(target.dataset.logoutUrl ?? "", {
      method: "POST",
      credentials: "include",
      headers: { "x-csrf-token": payload.csrf_token ?? "" },
    });
  } catch {
    /* Ohne CSRF-Token bleibt der Weg über die Konto-Seite. */
  }

  window.location.reload();
}

document.addEventListener(
  "click",
  (event) => {
    const target = event.target instanceof Element ? event.target : null;

    if (!target) {
      return;
    }

    const logoutButton = target.closest<HTMLElement>("[data-logout]");

    if (logoutButton) {
      event.preventDefault();

      const container = logoutButton.closest<HTMLElement>("[data-auth-slot]");

      if (container) {
        void logout(container);
      }

      return;
    }

    const link = target.closest<HTMLAnchorElement>("a[data-auth]");

    if (!link) {
      return;
    }

    event.preventDefault();
    void startLogin(link);
  },
  true,
);

function start(): void {
  if (document.body && document.body.classList.contains("page-auth-callback")) {
    void completeLogin();
    return;
  }

  const target = slot();

  if (target) {
    void loadSession(target);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start);
} else {
  start();
}
