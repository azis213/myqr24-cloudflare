/**
 * Worker-Entry: löst Konfiguration, Region und Datenbank auf und verteilt die
 * Anfrage an die API-App (unter `API_BASE_PATH`) oder die UI-App (Wurzel).
 *
 * Der Präfix wird hier entfernt; die API-App registriert ihre Routen relativ.
 */
import apiApp from "./api/app";
import { DEFAULT_API_BASE_PATH, loadConfig } from "./config";
import { resolveRequestContext } from "./context";
import type { AccountEnv } from "./env";
import { NO_STORE_HEADERS, buildCookie, html, fail } from "./http";
import { REGION_COOKIE_NAME, type RegionSelection } from "./regions";
import uiApp from "./ui/app";

function isApiPath(pathname: string, apiBasePath: string): boolean {
  return pathname === apiBasePath || pathname.startsWith(`${apiBasePath}/`);
}

function fatalPage(title: string, message: string): Response {
  const document = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title></head>
<body style="margin:0;padding:40px 16px;background:#f5f6f8;color:#1d2330;font:16px/1.55 system-ui,sans-serif">
<main style="max-width:480px;margin:0 auto;background:#fff;border-radius:14px;padding:24px">
<h1 style="margin:0 0 8px;font-size:20px">${title}</h1>
<p style="margin:0;color:#5b6473">${message}</p>
</main></body></html>`;

  return html(document, 503);
}

function collectSetCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };

  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  const single = response.headers.get("set-cookie");

  return single === null ? [] : [single];
}

function withRegionCookie(
  response: Response,
  selection: RegionSelection,
  secure: boolean,
): Response {
  const needsStoreHeaders = !response.headers.has("cache-control");

  if (!selection.explicit && !needsStoreHeaders) {
    /* Nichts zu ergänzen: Antwort unverändert durchreichen (Set-Cookie bleibt erhalten). */
    return response;
  }

  const cookies = collectSetCookies(response);
  const headers = new Headers(response.headers);

  headers.delete("set-cookie");

  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }

  if (selection.explicit) {
    headers.append(
      "set-cookie",
      buildCookie(REGION_COOKIE_NAME, selection.code, {
        maxAgeSeconds: 365 * 24 * 60 * 60,
        httpOnly: false,
        sameSite: "Lax",
        secure,
      }),
    );
  }

  for (const cookie of cookies) {
    headers.append("set-cookie", cookie);
  }

  return new Response(response.body, { status: response.status, headers });
}

async function contextFailureAsHtml(response: Response): Promise<Response> {
  let message = "Der Dienst ist derzeit nicht verfügbar.";

  try {
    const payload = (await response.clone().json()) as { error?: { message?: string } };
    message = payload.error?.message ?? message;
  } catch {
    /* Fallback-Text bleibt. */
  }

  return fatalPage("Nicht verfügbar", message);
}

export default {
  async fetch(request: Request, env: AccountEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const configResult = loadConfig(env);
    const apiBasePath = configResult.ok ? configResult.config.apiBasePath : DEFAULT_API_BASE_PATH;
    const apiRequest = isApiPath(url.pathname, apiBasePath);

    if (!configResult.ok) {
      console.error(`account: invalid configuration (${configResult.reason})`);

      return apiRequest
        ? fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert.")
        : fatalPage("Nicht verfügbar", "Der Dienst ist nicht korrekt konfiguriert.");
    }

    const resolved = await resolveRequestContext(request, env);

    if (!resolved.ok) {
      return apiRequest ? resolved.response : contextFailureAsHtml(resolved.response);
    }

    const context = resolved.context;
    const bindings = { ...env, ACCOUNT_CONTEXT: context };

    if (apiRequest) {
      const stripped = url.pathname.slice(apiBasePath.length);
      const target = new URL(url.toString());
      target.pathname = stripped === "" ? "/" : stripped;

      const response = await apiApp.fetch(new Request(target.toString(), request), bindings, ctx);

      return withRegionCookie(response, context.region, context.config.sessionCookieSecure);
    }

    const response = await uiApp.fetch(request, bindings, ctx);

    return withRegionCookie(response, context.region, context.config.sessionCookieSecure);
  },
};
