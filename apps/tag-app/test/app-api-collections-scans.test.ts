import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleAppApiRequest } from "../workers/app-api";
import { clearAccountSessionCache } from "../workers/account-session";
import { ENTRY_LIMIT, ENTRY_MAX_LENGTH, normalizeEntryText, platformTagId } from "../workers/collection-scans";

/**
 * Sammlung im Konto (Spezifikation 1.8, §3.7): Favoritenliste ohne URL-Prüfung,
 * max. 255 Zeichen, max. 500 Einträge. TAG-Löschung entfernt nichts – der
 * Eintrag wird nur als „nicht erreichbar" ausgeliefert.
 */
const TAG_A = "ab12cd";
const TOKEN_A = "token-a";
const TOKEN_B = "token-b";

type EntryRow = { id: string; account_sub: string; url: string; added_at: string };

function environment(options: { routing?: Record<string, string> } = {}) {
  const state = {
    rows: [] as EntryRow[],
    routing: new Map<string, string>(Object.entries(options.routing ?? { [TAG_A]: "active" })),
  };

  const db = {
    prepare(sql: string) {
      const text = sql.replace(/\s+/g, " ").trim();
      return {
        bind(...values: unknown[]) {
          const run = async () => {
            if (text.startsWith("INSERT INTO account_collection_entries")) {
              state.rows.push({
                id: String(values[0]),
                account_sub: String(values[1]),
                url: String(values[2]),
                added_at: String(values[3]),
              });
              return { meta: { changes: 1 } };
            }
            if (text.startsWith("DELETE FROM account_collection_entries")) {
              const before = state.rows.length;
              state.rows = state.rows.filter(
                (row) => !(row.account_sub === values[0] && row.id === values[1]),
              );
              return { meta: { changes: before - state.rows.length } };
            }
            return { meta: { changes: 0 } };
          };

          const first = async () => {
            if (text.includes("COUNT(*)")) {
              return { count: state.rows.filter((row) => row.account_sub === values[0]).length };
            }
            if (text.includes("FROM account_collection_entries") && text.includes("url = ?2")) {
              const found = state.rows.find((row) => row.account_sub === values[0] && row.url === values[1]);
              return found ? { id: found.id, url: found.url, added_at: found.added_at } : null;
            }
            return null;
          };

          const all = async () => {
            if (text.includes("FROM tag_routing WHERE tag_id IN")) {
              const results = values
                .map((value) => String(value))
                .filter((tagId) => state.routing.has(tagId))
                .map((tagId) => ({ tag_id: tagId, status: state.routing.get(tagId) }));
              return { results };
            }
            if (text.includes("FROM account_collection_entries")) {
              const results = state.rows
                .filter((row) => row.account_sub === values[0])
                .sort((left, right) => right.added_at.localeCompare(left.added_at) || left.id.localeCompare(right.id))
                .map((row) => ({ id: row.id, url: row.url, added_at: row.added_at }));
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
      TAG_TEST_ADMIN_ENVIRONMENT: "staging",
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

function request(options: { path?: string; method?: string; body?: unknown; token?: string } = {}): Request {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`https://app.test${options.path ?? "/api/v1/me/collections/scans"}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function list(env: unknown, token = TOKEN_A) {
  const response = await handleAppApiRequest(request({ token }), env as never);
  return {
    response,
    body: (await response.json()) as {
      items: { id: string; url: string; addedAt: string; tagId?: string; reachable?: boolean }[];
      used: number;
      limit: number;
    },
  };
}

function add(env: unknown, url: unknown, token = TOKEN_A) {
  return handleAppApiRequest(
    request({ method: "POST", body: { url }, token }),
    env as never,
  );
}

function remove(env: unknown, id: string, token = TOKEN_A) {
  return handleAppApiRequest(
    request({ method: "DELETE", path: `/api/v1/me/collections/scans/${id}`, token }),
    env as never,
  );
}

describe("Sammlung im Konto – /api/v1/me/collections/scans", () => {
  beforeEach(() => {
    clearAccountSessionCache();
    stubSessions();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccountSessionCache();
  });

  it("verlangt für alle Methoden eine Sitzung", async () => {
    const { env } = environment();
    const cases = [
      request(),
      request({ method: "POST", body: { url: "https://example.com" } }),
      request({ method: "DELETE", path: "/api/v1/me/collections/scans/12345678" }),
    ];
    for (const call of cases) {
      const response = await handleAppApiRequest(call, env);
      expect(response.status, call.method).toBe(401);
    }
  });

  it("speichert jede URL ohne Prüfung und liefert used/limit", async () => {
    const { env } = environment();
    const response = await add(env, "https://example.com/lieblingsseite?x=1");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { id: string; url: string; created: boolean };
    expect(body).toMatchObject({ url: "https://example.com/lieblingsseite?x=1", created: true });
    expect(body.id).toMatch(/^[0-9a-f-]{8,64}$/i);

    const { body: listed } = await list(env);
    expect(listed.used).toBe(1);
    expect(listed.limit).toBe(ENTRY_LIMIT);
    expect(listed.items).toEqual([
      { id: body.id, url: "https://example.com/lieblingsseite?x=1", addedAt: expect.any(String) },
    ]);
  });

  it("speichert auch Nicht-URLs und entfernt Steuerzeichen", async () => {
    const { env } = environment();
    await add(env, "  javascript:alert(1)\n ");
    const { body } = await list(env);
    expect(body.items[0]?.url).toBe("javascript:alert(1)");
    expect(body.items[0]?.tagId).toBeUndefined();
    expect(body.items[0]?.reachable).toBeUndefined();
  });

  it("begrenzt die Länge auf 255 Zeichen", async () => {
    const { env } = environment();
    const tooLong = await add(env, "a".repeat(ENTRY_MAX_LENGTH + 1));
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toMatchObject({ error: { code: "invalid_entry" } });

    expect((await add(env, "")).status).toBe(400);
    expect((await add(env, "   ")).status).toBe(400);
    expect((await add(env, "a".repeat(ENTRY_MAX_LENGTH))).status).toBe(200);
  });

  it("bleibt idempotent je Konto und URL", async () => {
    const { env } = environment();
    const first = (await (await add(env, "https://example.com/x", TOKEN_A)).json()) as { id: string };
    const second = (await (await add(env, "https://example.com/x", TOKEN_A)).json()) as { id: string; created: boolean };
    expect(second.id).toBe(first.id);
    expect(second.created).toBe(false);
    expect((await list(env)).body.items).toHaveLength(1);
  });

  it("leitet TAG-ID und Erreichbarkeit nur aus Plattform-URLs ab", async () => {
    const { env, state } = environment({ routing: { [TAG_A]: "suspended" } });
    await add(env, `https://s.myqr24.com/t/${TAG_A}?src=qr`);
    await add(env, "https://example.com/fremd");

    const { body } = await list(env);
    expect(body.items.find((item) => item.tagId === TAG_A)).toMatchObject({ tagId: TAG_A, reachable: true });
    expect(body.items.find((item) => item.url.includes("example.com"))?.tagId).toBeUndefined();

    // TAG gelöscht: Eintrag bleibt, wird aber als nicht erreichbar markiert.
    state.routing.delete(TAG_A);
    expect((await list(env)).body.items.find((item) => item.tagId === TAG_A)?.reachable).toBe(false);
    expect(state.rows).toHaveLength(2);

    // Deaktiviert ebenso.
    state.routing.set(TAG_A, "deactivated");
    expect((await list(env)).body.items.find((item) => item.tagId === TAG_A)?.reachable).toBe(false);
  });

  it("löscht nie etwas beim Lesen", async () => {
    const { env, state } = environment({ routing: {} });
    await add(env, `https://p.myqr24.com/t/${TAG_A}`);
    await list(env);
    await list(env);
    expect(state.rows).toHaveLength(1);
  });

  it("begrenzt die Sammlung pro Konto", async () => {
    const { env, state } = environment({ routing: {} });
    for (let index = 0; index < ENTRY_LIMIT; index += 1) {
      state.rows.push({
        id: `id-${String(index).padStart(8, "0")}`,
        account_sub: "user-a",
        url: `https://example.com/${index}`,
        added_at: "2026-12-01T10:00:00.000Z",
      });
    }
    const response = await add(env, "https://example.com/neu");
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "limit_reached" } });
  });

  it("trennt Konten und erlaubt Löschen nur am eigenen Eintrag", async () => {
    const { env } = environment({ routing: {} });
    const created = (await (await add(env, "https://example.com/a", TOKEN_A)).json()) as { id: string };

    expect((await list(env, TOKEN_B)).body.items).toEqual([]);
    expect(await (await remove(env, created.id, TOKEN_B)).json()).toEqual({ id: created.id, removed: false });

    expect(await (await remove(env, created.id, TOKEN_A)).json()).toEqual({ id: created.id, removed: true });
    expect(await (await remove(env, created.id, TOKEN_A)).json()).toEqual({ id: created.id, removed: false });
    expect((await list(env)).body.items).toEqual([]);
  });

  it("weist ungültige IDs neutral ab", async () => {
    const { env } = environment();
    expect((await remove(env, "kurz")).status).toBe(404);
  });

  it("erlaubt Loopback nur außerhalb von Production", () => {
    expect(platformTagId(`http://127.0.0.1:8786/t/${TAG_A}`, { TAG_TEST_ADMIN_ENVIRONMENT: "staging" })).toBe(TAG_A);
    expect(platformTagId(`http://127.0.0.1:8786/t/${TAG_A}`, { TAG_TEST_ADMIN_ENVIRONMENT: "production" })).toBeNull();
    expect(platformTagId(`https://s.myqr24.com/t/${TAG_A}`, { TAG_TEST_ADMIN_ENVIRONMENT: "production" })).toBe(TAG_A);
    expect(platformTagId(`https://example.com/t/${TAG_A}`, {})).toBeNull();
  });

  it("normalisiert Eingaben ohne inhaltliche Prüfung", () => {
    expect(normalizeEntryText("  https://example.com  ")).toBe("https://example.com");
    expect(normalizeEntryText("a\u0000b")).toBe("ab");
    expect(normalizeEntryText("x".repeat(ENTRY_MAX_LENGTH + 1))).toBeNull();
    expect(normalizeEntryText(42)).toBeNull();
  });
});
