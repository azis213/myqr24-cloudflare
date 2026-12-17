import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleAppApiRequest } from "../workers/app-api";
import { clearAccountSessionCache } from "../workers/account-session";
import { MAX_ACCOUNT_SCANS, canonicalScanUrl } from "../workers/scan-account";

/**
 * Merkliste „Meine Scans" (Spezifikation 1.6, §3.7).
 *
 * Der Account speichert nur Scan-URL + erstes Scan-Datum; die TAG-ID wird aus
 * dem Pfad abgeleitet. Geprüft werden Idempotenz, frühestes Datum, Isolation,
 * URL-Allowlist, Aufräumen verwaister Einträge und das Limit.
 */
const TAG_A = "ab12cd";
const TAG_B = "cd34ef";
const TOKEN_A = "token-a";
const TOKEN_B = "token-b";

type ScanRow = { account_sub: string; scan_url: string; added_at: string };

function environment(options: { environment?: string } = {}) {
  const state = {
    rows: [] as ScanRow[],
    routing: new Set([TAG_A, TAG_B]),
  };

  const db = {
    prepare(sql: string) {
      const text = sql.replace(/\s+/g, " ").trim();
      return {
        bind(...values: unknown[]) {
          const run = async () => {
            if (text.startsWith("INSERT INTO account_tag_scans")) {
              state.rows.push({
                account_sub: String(values[0]),
                scan_url: String(values[1]),
                added_at: String(values[2]),
              });
              return { meta: { changes: 1 } };
            }
            if (text.startsWith("UPDATE account_tag_scans SET added_at")) {
              for (const row of state.rows) {
                if (row.account_sub === values[1] && row.scan_url === values[2]) row.added_at = String(values[0]);
              }
              return { meta: { changes: 1 } };
            }
            if (text.startsWith("DELETE FROM account_tag_scans")) {
              const before = state.rows.length;
              state.rows = state.rows.filter(
                (row) => !(row.account_sub === values[0] && row.scan_url === values[1]),
              );
              return { meta: { changes: before - state.rows.length } };
            }
            return { meta: { changes: 0 } };
          };

          const first = async () => {
            if (text.includes("FROM tag_routing")) {
              const tagId = String(values[0]);
              return state.routing.has(tagId) ? { tag_id: tagId } : null;
            }
            return null;
          };

          const all = async () => {
            if (text.includes("FROM tag_routing WHERE tag_id IN")) {
              const results = values
                .map((value) => String(value))
                .filter((tagId) => state.routing.has(tagId))
                .map((tagId) => ({ tag_id: tagId }));
              return { results };
            }
            if (text.includes("FROM account_tag_scans")) {
              const results = state.rows
                .filter((row) => row.account_sub === values[0])
                .sort((left, right) => left.added_at.localeCompare(right.added_at) || left.scan_url.localeCompare(right.scan_url))
                .map((row) => ({ scan_url: row.scan_url, added_at: row.added_at }));
              return { results };
            }
            return { results: [] };
          };

          return { run, first, all };
        },
      };
    },
  };

  return {
    state,
    env: {
      APP_DB: db,
      ACCOUNT_API: "https://account.test",
      TAG_TEST_ADMIN_ENVIRONMENT: options.environment ?? "staging",
      PRIVATE_CONTENT: {},
      MEDIA_SIGNER: { fetch: async () => Response.json({}) },
    } as never,
  };
}

function stubSessions() {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.endsWith("/api/v1/session")) return new Response("Not Found", { status: 404 });
    const headers = init?.headers
      ? new Headers(init.headers)
      : input instanceof Request
        ? input.headers
        : new Headers();
    const authorization = headers.get("authorization");
    if (authorization === `Bearer ${TOKEN_A}`) return Response.json({ user: { id: "user-a" } });
    if (authorization === `Bearer ${TOKEN_B}`) return Response.json({ user: { id: "user-b" } });
    return new Response("Unauthorized", { status: 401 });
  });
}

function request(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Request {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`https://app.test${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function list(env: unknown, token = TOKEN_A) {
  const response = await handleAppApiRequest(request("/api/v1/me/tag-scans", { token }), env as never);
  return { response, body: (await response.json()) as { items: { tagId: string; scanUrl: string; addedAt: string }[] } };
}

async function save(
  env: unknown,
  input: { tagId?: string; scanUrl?: unknown; addedAt?: unknown; token?: string } = {},
) {
  const tagId = input.tagId ?? TAG_A;
  const body: Record<string, unknown> = { scanUrl: input.scanUrl ?? `https://s.myqr24.com/t/${tagId}` };
  if (input.addedAt !== undefined) body.addedAt = input.addedAt;
  return handleAppApiRequest(
    request(`/api/v1/me/tag-scans/${tagId}`, { method: "PUT", body, token: input.token ?? TOKEN_A }),
    env as never,
  );
}

describe("Merkliste im Konto – /api/v1/me/tag-scans", () => {
  beforeEach(() => {
    clearAccountSessionCache();
    stubSessions();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccountSessionCache();
  });

  it("verlangt für alle drei Methoden eine Sitzung", async () => {
    const { env } = environment();
    const cases: { method: string; body?: unknown }[] = [
      { method: "GET" },
      { method: "PUT", body: { scanUrl: `https://s.myqr24.com/t/${TAG_A}` } },
      { method: "DELETE" },
    ];
    for (const entry of cases) {
      const path = entry.method === "GET" ? "/api/v1/me/tag-scans" : `/api/v1/me/tag-scans/${TAG_A}`;
      const response = await handleAppApiRequest(request(path, entry), env);
      expect(response.status, entry.method).toBe(401);
    }
  });

  it("speichert Scan-URL und erstes Scan-Datum und listet den Eintrag", async () => {
    const { env } = environment();
    const saved = await save(env, { addedAt: "2026-12-01T10:00:00.000Z" });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      tagId: TAG_A,
      scanUrl: `https://s.myqr24.com/t/${TAG_A}`,
      addedAt: "2026-12-01T10:00:00.000Z",
      created: true,
    });

    const { body } = await list(env);
    expect(body.items).toEqual([
      { tagId: TAG_A, scanUrl: `https://s.myqr24.com/t/${TAG_A}`, addedAt: "2026-12-01T10:00:00.000Z" },
    ]);
  });

  it("bleibt idempotent und übernimmt das frühere Scan-Datum", async () => {
    const { env } = environment();
    await save(env, { addedAt: "2026-12-02T10:00:00.000Z" });
    const second = await save(env, { addedAt: "2026-12-01T10:00:00.000Z" });
    expect(await second.json()).toMatchObject({ addedAt: "2026-12-01T10:00:00.000Z", created: false });

    const { body } = await list(env);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.addedAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("erzeugt für eine andere Scan-Origin desselben TAGs keinen zweiten Eintrag", async () => {
    const { env } = environment();
    await save(env, { scanUrl: `https://s.myqr24.com/t/${TAG_A}`, addedAt: "2026-12-01T10:00:00.000Z" });
    const second = await save(env, { scanUrl: `https://p.myqr24.com/t/${TAG_A}`, addedAt: "2026-12-05T10:00:00.000Z" });
    expect(await second.json()).toMatchObject({ created: false, scanUrl: `https://s.myqr24.com/t/${TAG_A}` });

    const { body } = await list(env);
    expect(body.items).toHaveLength(1);
  });

  it("entfernt idempotent", async () => {
    const { env } = environment();
    await save(env);
    const first = await handleAppApiRequest(
      request(`/api/v1/me/tag-scans/${TAG_A}`, { method: "DELETE", token: TOKEN_A }),
      env,
    );
    expect(await first.json()).toEqual({ tagId: TAG_A, removed: true });

    const second = await handleAppApiRequest(
      request(`/api/v1/me/tag-scans/${TAG_A}`, { method: "DELETE", token: TOKEN_A }),
      env,
    );
    expect(await second.json()).toEqual({ tagId: TAG_A, removed: false });
    expect((await list(env)).body.items).toEqual([]);
  });

  it("weist fremde Origins, falsche Pfade und TAG-Mismatch ab", async () => {
    const { env } = environment();
    const invalid = [
      `https://evil.example/t/${TAG_A}`,
      `http://s.myqr24.com/t/${TAG_A}`,
      `https://s.myqr24.com/scan/${TAG_A}`,
      `https://s.myqr24.com/t/${TAG_B}`,
      `https://user:pass@s.myqr24.com/t/${TAG_A}`,
      "javascript:alert(1)",
    ];
    for (const scanUrl of invalid) {
      const response = await save(env, { scanUrl });
      expect(response.status, scanUrl).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "invalid_scan_url" } });
    }

    // Loopback ist in Staging erlaubt, Query/Fragment werden verworfen.
    const loopback = await save(env, { scanUrl: `http://127.0.0.1:8786/t/${TAG_A}?src=qr#oben` });
    expect(loopback.status).toBe(200);
    expect(await loopback.json()).toMatchObject({ scanUrl: `http://127.0.0.1:8786/t/${TAG_A}` });
  });

  it("antwortet für unbekannte TAGs neutral mit 404", async () => {
    const { env } = environment();
    const response = await save(env, { tagId: "zz99zz", scanUrl: "https://s.myqr24.com/t/zz99zz" });
    expect(response.status).toBe(404);
  });

  it("trennt Konten", async () => {
    const { env } = environment();
    await save(env, { token: TOKEN_A });
    expect((await list(env, TOKEN_B)).body.items).toEqual([]);
    expect((await list(env, TOKEN_A)).body.items).toHaveLength(1);
  });

  it("räumt Einträge gelöschter TAGs beim Lesen auf", async () => {
    const { env, state } = environment();
    state.rows.push({
      account_sub: "user-a",
      scan_url: "https://s.myqr24.com/t/zz88yy",
      added_at: "2026-12-01T10:00:00.000Z",
    });
    const { body } = await list(env);
    expect(body.items).toEqual([]);
    expect(state.rows).toEqual([]);
  });

  it("begrenzt die Merkliste pro Konto", async () => {
    const { env, state } = environment();
    for (let index = 0; index < MAX_ACCOUNT_SCANS; index += 1) {
      const tagId = `a${String(index).padStart(5, "0")}`;
      state.rows.push({
        account_sub: "user-a",
        scan_url: `https://s.myqr24.com/t/${tagId}`,
        added_at: "2026-12-01T10:00:00.000Z",
      });
    }
    const response = await save(env, { addedAt: "2026-12-02T10:00:00.000Z" });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "limit_reached" } });
  });

  it("ersetzt fehlende oder zukünftige Zeitpunkte durch jetzt", async () => {
    const { env } = environment();
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const response = await save(env, { addedAt: future });
    const body = (await response.json()) as { addedAt: string };
    expect(Date.parse(body.addedAt)).toBeLessThanOrEqual(Date.now() + 5_000);
  });

  it("erlaubt Loopback nur außerhalb von Production", () => {
    const staging = { TAG_TEST_ADMIN_ENVIRONMENT: "staging" };
    const production = { TAG_TEST_ADMIN_ENVIRONMENT: "production" };
    expect(canonicalScanUrl(`http://127.0.0.1:8786/t/${TAG_A}`, staging)).not.toBeNull();
    expect(canonicalScanUrl(`http://127.0.0.1:8786/t/${TAG_A}`, production)).toBeNull();
    expect(canonicalScanUrl(`https://s.myqr24.com/t/${TAG_A}`, production)).toEqual({
      tagId: TAG_A,
      scanUrl: `https://s.myqr24.com/t/${TAG_A}`,
    });
  });
});
