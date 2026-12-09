/**
 * Lokaler Einstiegspunkt der TAG Application API.
 *
 * Ergänzt die produktiven Routen (`app-api.ts`) um ausschließlich lokal
 * verfügbare Endpunkte. Alle `/api/local/*`-Pfade verlangen den Header
 * `x-myqr24-local-seed` mit `APP_LOCAL_SEED_KEY`; ohne den Schlüssel antworten
 * sie neutral mit 404. In Staging/Produktion existiert dieser Worker nicht.
 *
 *   POST /api/local/seed     Fixtures neu schreiben (idempotent)
 *   POST /api/local/import   veröffentlichten TAG spiegeln (überschreibt nicht)
 *   GET  /api/local/routing  Routing-Projektion für den Edge-Router (D1-Sync)
 */
import { handleAppApiRequest, type AppApiEnv } from "./app-api";
import { LocalSeedError, importTagContent, listLocalRouting, seedLocalContent } from "./local-seed";
import { handleTagTestAdminRequest } from "./tag-test-admin";

export interface LocalAppApiEnv extends AppApiEnv {
  APP_LOCAL_SEED_KEY: string;
  TAG_TEST_ADMIN_KEY_S01?: string;
}

const LOCAL_SEED_PATH = "/api/local/seed";
const LOCAL_IMPORT_PATH = "/api/local/import";
const LOCAL_ROUTING_PATH = "/api/local/routing";

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" } as const;

function localJson(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

function seedAuthorized(request: Request, env: LocalAppApiEnv): boolean {
  const key = env.APP_LOCAL_SEED_KEY;
  return !!key && request.headers.get("x-myqr24-local-seed") === key;
}

async function handleLocalSeedApi(request: Request, env: LocalAppApiEnv, pathname: string): Promise<Response> {
  if (!seedAuthorized(request, env)) return new Response("Not Found", { status: 404, headers: NO_STORE });

  try {
    if (request.method === "POST" && pathname === LOCAL_SEED_PATH) {
      const result = await seedLocalContent(env);
      return localJson({ ok: true, seeded: true, tags: result.seeded, routing: result.routing });
    }

    if (request.method === "GET" && pathname === LOCAL_ROUTING_PATH) {
      return localJson({ ok: true, routing: await listLocalRouting(env) });
    }

    if (request.method === "POST" && pathname === LOCAL_IMPORT_PATH) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return localJson({ error: "JSON-Body fehlt oder ist ungültig." }, 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return localJson({ error: "JSON-Objekt erwartet." }, 400);
      }
      const result = await importTagContent(env, body as Record<string, unknown>);
      return localJson({ ok: true, ...result });
    }
  } catch (error) {
    if (error instanceof LocalSeedError) return localJson({ error: error.message }, error.status);
    return localJson({ error: error instanceof Error ? error.message : "Unbekannter Fehler" }, 500);
  }

  return new Response("Not Found", { status: 404, headers: NO_STORE });
}

async function handleLocalRequest(request: Request, env: LocalAppApiEnv): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === "/api/test-admin/status" || url.pathname.startsWith("/api/test-admin/tags/")) {
    const localEnv = { ...env, TAG_TEST_ADMIN_KEY_S01: env.APP_LOCAL_SEED_KEY, TAG_TEST_ADMIN_ENVIRONMENT: "local" };
    return handleTagTestAdminRequest(request, localEnv, "local");
  }

  if (url.pathname.startsWith("/api/local/")) {
    return handleLocalSeedApi(request, env, url.pathname);
  }

  return handleAppApiRequest(request, env);
}

export default {
  fetch: handleLocalRequest,
} satisfies ExportedHandler<LocalAppApiEnv>;
