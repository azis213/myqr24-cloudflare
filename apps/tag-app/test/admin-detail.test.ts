import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { deleteTag, getTagDashboard, getTagDetail, patchTag } from "../workers/admin/detail";

const ACCOUNT_API = "https://account.example.test";

interface Row {
  tag_id: string;
  tag_type: string | null;
  display_name: string | null;
  subtitle: string | null;
  status: string;
  tier: string | null;
  region: string | null;
  created_at: string;
  updated_at: string;
  external_url: string | null;
  valid_until: string | null;
  tag_text: string | null;
}

function routingRow(overrides: Partial<Row> = {}): Row {
  return {
    tag_id: "4f7k2m",
    tag_type: "event",
    display_name: "Sylvester 2026",
    subtitle: null,
    status: "active",
    tier: "comfort",
    region: "eu",
    created_at: "2026-12-12T09:00:00Z",
    updated_at: "2026-12-12T10:00:00Z",
    external_url: null,
    valid_until: "2028-12-12T09:00:00Z",
    tag_text: "/info/4f7k2m",
    ...overrides,
  };
}

function fakeEnv(options: { owned?: boolean; row?: Row | null; stats?: unknown; quota?: unknown } = {}) {
  const executions: Array<{ sql: string; values: unknown[] }> = [];
  const owned = options.owned ?? true;
  const row = options.row === undefined ? routingRow() : options.row;

  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const normalized = sql.replace(/\s+/g, " ");
          const entry = { sql: normalized, values };
          return {
            async first() {
              if (normalized.includes("FROM tag_ownership")) {
                return owned ? { tag_id: values[0], account_sub: values[1] } : null;
              }
              if (normalized.includes("FROM tag_routing")) return row;
              if (normalized.includes("FROM tag_stats")) return options.stats ?? null;
              if (normalized.includes("FROM tag_quota_usage")) return options.quota ?? null;
              return null;
            },
            async all() {
              return { results: [] };
            },
            async run() {
              executions.push(entry);
              return { success: true };
            },
          };
        },
      };
    },
  };

  return { APP_DB: db as unknown as D1Database, ACCOUNT_API, executions };
}

function request(method = "GET", token = "token", body?: unknown): Request {
  return new Request("https://app.example.test/api/v1/tags/4f7k2m", {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

const sessionFetch = () =>
  vi.fn(async () =>
    new Response(JSON.stringify({ user: { id: "user-1", email: "anna@example.com", region: "eu" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", sessionFetch());
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-12T12:00:00Z"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearAccountSessionCache();
});

describe("GET /api/v1/tags/{tagId}", () => {
  it("liefert Kopf und Eckdaten des eigenen TAGs", async () => {
    const response = await getTagDetail(request(), fakeEnv(), "4f7k2m");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      tagId: "4f7k2m",
      tagType: "event",
      tagText: "/info/4f7k2m",
      displayName: "Sylvester 2026",
      status: "active",
      tier: "comfort",
      region: "eu",
      createdAt: "2026-12-12T09:00:00Z",
      validUntil: "2028-12-12T09:00:00Z",
      daysToExpiry: 731,
    });
  });

  it("antwortet für fremde TAGs neutral mit 404", async () => {
    const response = await getTagDetail(request(), fakeEnv({ owned: false }), "4f7k2m");
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not Found");
  });

  it("verlangt eine Sitzung", async () => {
    const response = await getTagDetail(request("GET", ""), fakeEnv(), "4f7k2m");
    expect(response.status).toBe(401);
  });
});

describe("GET /api/v1/tags/{tagId}/dashboard", () => {
  it("liefert Nullen, wenn noch keine Kennzahlen existieren", async () => {
    const response = await getTagDashboard(request(), fakeEnv(), "4f7k2m");
    expect(await response.json()).toEqual({
      mediaCount: 0,
      photos: 0,
      itemCount: 0,
      openReports: 0,
      participants: 0,
      storageBytes: 0,
    });
  });

  it("liefert Kennzahlen und Speichergrenze", async () => {
    const response = await getTagDashboard(
      request(),
      fakeEnv({
        stats: { media_count: 25, item_count: 30, open_reports: 2, participants: 9, days_to_event: 19 },
        quota: { bytes: 9_437_184, limit_value: 20_000_000_000 },
      }),
      "4f7k2m",
    );

    expect(await response.json()).toMatchObject({
      photos: 25,
      openReports: 2,
      participants: 9,
      daysToEvent: 19,
      storageBytes: 9_437_184,
      storageLimitBytes: 20_000_000_000,
    });
  });
});

describe("PATCH /api/v1/tags/{tagId}", () => {
  it("ändert den Namen und antwortet mit dem neuen Kopf", async () => {
    const env = fakeEnv({ row: routingRow({ display_name: "Neuer Name" }) });
    const response = await patchTag(request("PATCH", "token", { displayName: "Neuer Name" }), env, "4f7k2m");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ displayName: "Neuer Name" });
    expect(env.executions.some((entry) => entry.sql.startsWith("UPDATE tag_routing"))).toBe(true);
  });

  it("weist ungültige Eingaben ab", async () => {
    const tooShort = await patchTag(request("PATCH", "token", { displayName: "ab" }), fakeEnv(), "4f7k2m");
    expect(tooShort.status).toBe(400);

    const badUrl = await patchTag(
      request("PATCH", "token", { details: { targetUrl: "http://example.com" } }),
      fakeEnv(),
      "4f7k2m",
    );
    expect(badUrl.status).toBe(400);

    const empty = await patchTag(request("PATCH", "token", {}), fakeEnv(), "4f7k2m");
    expect(empty.status).toBe(400);
  });
});

describe("DELETE /api/v1/tags/{tagId}", () => {
  it("löscht einen Entwurf", async () => {
    const env = fakeEnv({ row: routingRow({ status: "draft" }) });
    const response = await deleteTag(request("DELETE"), env, "4f7k2m");

    expect(response.status).toBe(204);
    expect(env.executions.some((entry) => entry.sql.startsWith("DELETE FROM tag_routing"))).toBe(true);
  });

  it("verweigert das Löschen eines aktiven TAGs", async () => {
    const env = fakeEnv({ row: routingRow({ status: "active" }) });
    const response = await deleteTag(request("DELETE"), env, "4f7k2m");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: { code: "tag_not_deletable", message: "Nur ein TAG mit offener Zahlung lässt sich sofort löschen." },
    });
    expect(env.executions.some((entry) => entry.sql.startsWith("DELETE"))).toBe(false);
  });
});

