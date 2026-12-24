import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { listTags } from "../workers/admin/tags";

const ACCOUNT_API = "https://account.example.test";

const rows = [
  {
    tag_id: "4f7k2m", art: "event", display_name: "Sylvester 2026", subtitle: null,
    status: "active", tier: "comfort", region: "eu",
    created_at: "2026-12-12T09:00:00Z", updated_at: "2026-12-12T10:00:00Z",
    valid_until: "2028-12-12T09:00:00Z",
    media_count: 25, storage_bytes: 9_437_184, storage_limit_bytes: 20_000_000_000,
  },
  {
    tag_id: "8b2k9p", art: "lost-found", display_name: "Koffer Felix", subtitle: null,
    status: "active", tier: "free", region: "eu",
    created_at: "2026-12-10T09:00:00Z", updated_at: "2026-12-11T10:00:00Z",
    valid_until: "2026-12-13T09:00:00Z",
    media_count: 1, storage_bytes: 204_800, storage_limit_bytes: 104_857_600,
  },
  {
    tag_id: "2c8x1r", art: "redirect", display_name: "Hundehalsband", subtitle: null,
    status: "draft", tier: "starter", region: "eu",
    created_at: "2026-12-12T11:00:00Z", updated_at: "2026-12-12T11:00:00Z",
    valid_until: null,
    media_count: 0, storage_bytes: 0, storage_limit_bytes: null,
  },
];

function fakeDb(data: unknown[] = rows) {
  const queries: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    queries,
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          queries.push({ sql, values });
          return {
            async all() {
              return { results: data };
            },
            async first() {
              return null;
            },
          };
        },
      };
    },
  };
  return db as unknown as D1Database & { queries: typeof queries };
}

function envWith(db: D1Database) {
  return { APP_DB: db, ACCOUNT_API, now: () => Date.parse("2026-12-12T12:00:00Z") };
}

function request(path = "/api/v1/tags", token?: string): Request {
  return new Request(`https://app.example.test${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

const sessionFetch = () =>
  vi.fn(async () =>
    new Response(JSON.stringify({ user: { id: "user-1", email: "anna@example.com", region: "eu" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

describe("GET /api/v1/tags", () => {
  beforeEach(() => {
    clearAccountSessionCache();
    vi.stubGlobal("fetch", sessionFetch());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccountSessionCache();
  });

  it("verlangt eine Benutzer-Session", async () => {
    const response = await listTags(request(), envWith(fakeDb()));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "unauthenticated", message: "Bitte melde dich an." },
    });
  });

  it("liefert Zeilen, Gruppenzähler und Cursor", async () => {
    const db = fakeDb();
    const response = await listTags(request("/api/v1/tags", "token"), envWith(db));
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      items: Array<{ tagId: string; group: string; action: string; daysToExpiry?: number }>;
      counts: Record<string, number>;
      nextCursor: string | null;
    };

    expect(body.items.map((item) => item.tagId)).toEqual(["4f7k2m", "8b2k9p", "2c8x1r"]);
    expect(body.items.map((item) => item.group)).toEqual(["active", "freeTest", "draft"]);
    expect(body.items[2]?.action).toBe("pay");
    expect(body.items[0]?.daysToExpiry).toBe(731);
    expect(body.counts).toEqual({ limit: 0, freeTest: 1, active: 1, draft: 1, expired: 0, suspended: 0 });
    expect(body.nextCursor).toBeNull();

    // Das Konto ist immer der erste Parameter, damit kein Aufruf fremde Zeilen sieht.
    expect(db.queries[0]?.values[0]).toBe("user-1");
    expect(db.queries[0]?.sql).toContain("o.account_sub = ?1");
  });

  it("paginiert mit Cursor und liefert nur die angeforderte Seite", async () => {
    const db = fakeDb();
    const response = await listTags(request("/api/v1/tags?limit=2", "token"), envWith(db));
    const body = (await response.json()) as { items: unknown[]; nextCursor: string | null };

    expect(body.items).toHaveLength(2);
    expect(body.nextCursor).toBeTruthy();
    // limit + 1 wird abgefragt, um „es gibt mehr" zu erkennen.
    expect(db.queries[0]?.values.at(-1)).toBe(3);
  });

  it("baut Filter als Platzhalter, nie als SQL-Text", async () => {
    const db = fakeDb([]);
    await listTags(
      request("/api/v1/tags?q=Kof&status=active,draft&art=event&region=eu&free=true", "token"),
      envWith(db),
    );
    const query = db.queries[0];
    expect(query?.sql).toContain("LOWER(COALESCE(r.display_name, '')) LIKE ?2");
    expect(query?.sql).toContain("r.status IN (?3, ?4)");
    expect(query?.sql).toContain("r.tag_type = ?5");
    expect(query?.sql).toContain("r.region = ?6");
    expect(query?.sql).toContain("r.tier = 'free'");
    expect(query?.values).toEqual(["user-1", "%kof%", "active", "draft", "event", "eu", 21]);
  });

  it("weist ungültige Cursor ab und ignoriert unbekannte Filter", async () => {
    const bad = await listTags(request("/api/v1/tags?cursor=kein-base64", "token"), envWith(fakeDb()));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({
      error: { code: "invalid_cursor", message: "Der Cursor ist ungültig." },
    });

    const db = fakeDb([]);
    const response = await listTags(request("/api/v1/tags?status=unbekannt&sort=quatsch", "token"), envWith(db));
    expect(response.status).toBe(200);
    expect(db.queries[0]?.sql).not.toContain("r.status IN");
    expect(db.queries[0]?.sql).toContain("ORDER BY r.updated_at DESC");
  });

  it("setzt no-store und nosniff auf die Antwort", async () => {
    const response = await listTags(request("/api/v1/tags", "token"), envWith(fakeDb()));
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("gruppiert Grenzfälle: Limit ab 80 %, Entwurf, Abgelaufen, Gesperrt", async () => {
    const db = fakeDb([
      { ...rows[0], tag_id: "aaaaaa", storage_bytes: 18_000_000_000, storage_limit_bytes: 20_000_000_000 },
      { ...rows[0], tag_id: "bbbbbb", status: "dormant", tier: "free" },
      { ...rows[0], tag_id: "cccccc", status: "limited", tier: "standard" },
      { ...rows[0], tag_id: "dddddd", status: "suspended", tier: "premium" },
    ]);
    const response = await listTags(request("/api/v1/tags", "token"), envWith(db));
    const body = (await response.json()) as {
      items: Array<{ tagId: string; group: string; action: string }>;
      counts: Record<string, number>;
    };

    expect(body.items.map((item) => `${item.tagId}:${item.group}`)).toEqual([
      "aaaaaa:limit",
      "bbbbbb:draft",
      "cccccc:expired",
      "dddddd:suspended",
    ]);
    expect(body.items[3]?.action).toBe("details");
    expect(body.counts).toEqual({ limit: 1, freeTest: 0, active: 0, draft: 1, expired: 1, suspended: 1 });
  });
});

