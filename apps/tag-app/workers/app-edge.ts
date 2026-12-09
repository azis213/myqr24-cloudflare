/**
 * Fassade fuer app-staging.myqr24.com: **eine** Origin fuer App und API.
 *
 *   /api/*                    -> Service-Binding APP_API (D1, R2, Secrets)
 *   alles andere              -> statisches Pages-Projekt (SPA, `_redirects`)
 *
 * Warum eine Fassade?
 * - Die Application API setzt `Set-Cookie` mit `Path=/api`, `SameSite=Strict`.
 *   Das funktioniert nur same-origin; ohne Fassade braeuchte die App CORS und
 *   eine Cookie-Domain.
 * - `mediaUrl`-Pfade der API (`/api/v1/tags/.../media`) bleiben so same-origin.
 * - Der Host gehoert damit vollstaendig Cloudflare; es gibt keinen externen
 *   Ursprung mehr fuer app-staging.myqr24.com.
 *
 * Der Worker haelt keinen Zustand und keine Geheimnisse: er leitet nur weiter.
 */
export interface Env {
  /** Service-Binding auf die Application API (`myqr24-tag-app-api-staging`). */
  APP_API: Fetcher;
  /** Ursprung des Pages-Projekts, z. B. https://myqr24-staging-test-pwa.pages.dev */
  PAGES_ORIGIN: string;
}

const HOP_BY_HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

/** Kopiert die Anfrage auf ein neues Ziel, ohne Host- und Hop-by-Hop-Header. */
export function relocated(request: Request, target: string): Request {
  const headers = new Headers(request.headers);
  headers.delete("host");
  for (const header of HOP_BY_HOP_HEADERS) headers.delete(header);
  const init: RequestInit = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    // `duplex` ist in Workers optional, in Node-`Request` (Tests) aber Pflicht.
    Object.assign(init, { body: request.body, duplex: "half" });
  }
  return new Request(target, init);
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (isApiPath(url.pathname)) {
      // Unveraenderte URL: die API sieht denselben Pfad, dieselbe Origin und
      // `cf-connecting-ip` (PIN-Throttle). Cookies fliessen unveraendert zurueck.
      return env.APP_API.fetch(relocated(request, request.url));
    }

    if (url.pathname === "/healthz") {
      return new Response(JSON.stringify({ status: "ok", pages: new URL(env.PAGES_ORIGIN).hostname }), {
        headers: { "cache-control": "no-store", "content-type": "application/json" },
      });
    }

    const origin = env.PAGES_ORIGIN.replace(/\/+$/, "");
    return fetch(relocated(request, `${origin}${url.pathname}${url.search}`));
  },
};