import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { planCreation, createTag, getIssuanceInfo } from "../workers/admin/create";
import type { AppApiEnv } from "../workers/app-api";

/**
 * Anlegen in **einem** Schritt (T22): Ausgabe-Range, atomarer Zähler,
 * Codec-Verschlüsselung, Starttyp aus der Range, Tarif aus dem Konto.
 */

const schema = readFileSync(new URL("../database/main.sql", import.meta.url), "utf8");
const db = new DatabaseSync(":memory:");
db.exec(schema);

const RANGE_ID = "staging-free-10";
const RANGE_START = "2821120000000";
const RANGE_END = "2821120000004"; // 5 Werte

function toD1(database: DatabaseSync): D1Database {
  return {
    prepare(sql: string) {
      const make = (values: unknown[]) => ({
        run: async () => {
          const result = database.prepare(sql).run(...(values as never[]));
          return { success: true, meta: { changes: Number(result.changes) } };
        },
        first: async () => database.prepare(sql).get(...(values as never[])) ?? null,
      });
      // D1 erlaubt `prepare(...).first()` auch ohne `bind`; der Test-Adapter muss das können.
      return { ...make([]), bind: (...values: unknown[]) => make(values) };
    },
    batch: async (statements: Array<{ run(): Promise<unknown> }>) => {
      database.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
}

const featureConfig = {
  features: {
    "dynamic-link": { runtime: { free: { value: 30 } } },
    "content-vault": { runtime: { free: { value: 30 } } },
    "lost-found": { runtime: { free: { value: 30 } } },
    event: { runtime: { free: { value: 30 } } },
  },
};

/** Tarif-Fallback für das Kontingent (`price-tiers.tagsPerAccount`). */
const priceTiers = {
  tiers: [
    { id: "free", tagsPerAccount: 3 },
    { id: "premium", tagsPerAccount: 100 },
  ],
};

const kv = {
  async get(key: string) {
    if (key === "feature-config") return featureConfig;
    if (key === "price-tiers") return priceTiers;
    return null;
  },
} as unknown as KVNamespace;

/** Codec-Attrappe: liefert eine ID mit der geforderten Länge und protokolliert Aufrufe. */
const codecCalls: Array<{ value: string; length: number }> = [];
let codecIndex = 0;

const codec = {
  async fetch(_url: string, init: { body?: string }) {
    const body = JSON.parse(init.body ?? "{}") as { value: string; length: number };
    codecCalls.push(body);
    codecIndex += 1;
    const id = `test${codecIndex}`.padStart(body.length, "0");
    return Response.json({ tag: { id, length: body.length, value: body.value }, codecVersion: "S01" });
  },
} as unknown as Fetcher;

function makeEnv(overrides: Record<string, unknown> = {}): AppApiEnv {
  return {
    APP_DB: toD1(db),
    TAG_CONFIG: kv,
    CODEC: codec,
    TAG_CODEC_API_KEY_S01: "codec-key",
    TAG_APP_ORIGIN: "https://app.test",
    TAG_ENTITLEMENTS_MODE: "staging",
    ACCOUNT_API: "https://account.test",
    now: () => new Date("2026-12-29T12:00:00Z"),
    ...overrides,
  } as unknown as AppApiEnv;
}

function apiRequest(body: unknown): Request {
  return new Request("https://app.test/api/v1/tags", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer session-token" },
    body: JSON.stringify(body),
  });
}

function seedRange(counter = 0, tagType = "redirect"): void {
  db.prepare(
    `INSERT INTO tag_ranges (range_id, name, range_type, length, start, end, status, created_at, updated_at, tag_type, counter)
     VALUES (?1, 'Free', 'free', 10, ?2, ?3, 'open', 'now', 'now', ?4, ?5)`,
  ).run(RANGE_ID, RANGE_START, RANGE_END, tagType, counter);
}

function counterOf(): number {
  const row = db.prepare("SELECT counter FROM tag_ranges WHERE range_id = ?").get(RANGE_ID) as { counter: number };
  return row.counter;
}

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", async () => Response.json({ user: { id: "user-1" } }));
  codecCalls.length = 0;
  codecIndex = 0;
  for (const table of ["tag_issuance", "tag_ownership", "tag_stats", "tag_entitlements", "tag_test_slots", "tag_routing", "tag_ranges", "tag_features", "tag_accounts"]) {
    db.exec(`DELETE FROM ${table}`);
  }
});

describe("planCreation", () => {
  it("gibt Free-TAGs eine Laufzeit und bezahlte TAGs den Entwurf", () => {
    const now = new Date("2026-12-29T12:00:00Z");
    expect(planCreation({ tier: "free", freeDays: 30, slotBusy: false, now })).toEqual({
      status: "active",
      validUntil: "2027-01-28T12:00:00.000Z",
    });
    expect(planCreation({ tier: "free", freeDays: 30, slotBusy: true, now })).toEqual({ status: "dormant" });
    expect(planCreation({ tier: "comfort", freeDays: 30, slotBusy: false, now })).toEqual({ status: "draft" });
  });
});

describe("createTag", () => {
  it("legt aus der Range an: Zähler, Codec, Starttyp, Tarif", async () => {
    seedRange(0, "redirect");

    const response = await createTag(apiRequest({ name: "Sylvester 2026" }), makeEnv());
    const body = (await response.json()) as {
      tagId: string;
      status: string;
      tier: string;
      tagType: string;
      rangeId: string;
    };

    expect(response.status).toBe(201);
    expect(counterOf()).toBe(1);
    expect(codecCalls).toEqual([{ value: RANGE_START, length: 10 }]);
    expect(body).toMatchObject({ tagType: "redirect", tier: "free", rangeId: RANGE_ID });
    expect(body.tagId).toHaveLength(10);

    expect(db.prepare("SELECT tag_type, tag_text, display_name, tier FROM tag_routing WHERE tag_id = ?").get(body.tagId)).toEqual({
      tag_type: "redirect",
      tag_text: `https://app.test/info/${body.tagId}`,
      display_name: "Sylvester 2026",
      tier: "free",
    });
    expect(db.prepare("SELECT block_id, source FROM tag_issuance WHERE tag_id = ?").get(body.tagId)).toEqual({
      block_id: RANGE_ID,
      source: "free",
    });
  });

  it("nutzt den nächsten Offset der Range", async () => {
    seedRange(1, "text");

    await createTag(apiRequest({}), makeEnv());

    expect(codecCalls).toEqual([{ value: "2821120000001", length: 10 }]);
    expect(counterOf()).toBe(2);
  });

  it("ohne tagType gilt der Starttyp der Range", async () => {
    seedRange(0, "event");

    const response = await createTag(apiRequest({}), makeEnv());
    const body = (await response.json()) as { tagId: string; tagType: string };

    expect(body.tagType).toBe("event");
    expect(db.prepare("SELECT tag_type, tag_text FROM tag_routing WHERE tag_id = ?").get(body.tagId)).toEqual({
      tag_type: "event",
      tag_text: `https://app.test/info/${body.tagId}`,
    });
  });

  it("wählt den Typ aus dem Request, nicht aus der Range", async () => {
    seedRange(0, "redirect");

    const response = await createTag(apiRequest({ tagType: "lost-found" }), makeEnv());
    const body = (await response.json()) as { tagId: string; tagType: string };

    expect(response.status).toBe(201);
    expect(body.tagType).toBe("lost-found");
    expect(db.prepare("SELECT tag_type FROM tag_routing WHERE tag_id = ?").get(body.tagId)).toEqual({
      tag_type: "lost-found",
    });
  });

  it("lehnt einen unbekannten Typ ab, ohne zu reservieren", async () => {
    seedRange(0);

    const response = await createTag(apiRequest({ tagType: "gallery" }), makeEnv());

    expect(response.status).toBe(400);
    expect((await response.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "tag_type_invalid" },
    });
    expect(counterOf()).toBe(0);
  });

describe("Kontingent (tag-count)", () => {
  function ownTag(tagId: string, source = "created"): void {
    db.prepare(
      "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at) VALUES (?, 'active', 'internal', 'public', 1, 1, 'now')",
    ).run(tagId);
    db.prepare(
      "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?, 'user-1', ?, 'now')",
    ).run(tagId, source);
  }

  it("begrenzt Free auf 3 eigene TAGs (Fallback aus price-tiers)", async () => {
    seedRange(0);
    ownTag("aaa111");
    ownTag("bbb222");
    ownTag("ccc333");

    const response = await createTag(apiRequest({}), makeEnv());
    const body = (await response.json()) as { error: { code: string; details: { used: number; limit: number } } };

    expect(response.status).toBe(409);
    expect(body.error.code).toBe("tag_limit_reached");
    expect(body.error.details).toMatchObject({ used: 3, limit: 3 });
    expect(counterOf()).toBe(0);
  });

  it("zählt geclaimte TAGs nicht mit", async () => {
    seedRange(0);
    ownTag("aaa111", "claim");
    ownTag("bbb222", "claim");
    ownTag("ccc333", "claim");

    const response = await createTag(apiRequest({}), makeEnv());

    expect(response.status).toBe(201);
  });

  it("nutzt ein gebuchtes tag-count-Feature", async () => {
    seedRange(0);
    db.prepare(
      "INSERT INTO tag_accounts (account_sub, plan, status, created_at, updated_at) VALUES ('user-1', 'free', 'active', 'now', 'now')",
    ).run();
    db.prepare(
      "INSERT INTO tag_features (id, account_sub, feature, value, unit, valid_from, status, source, created_at, updated_at) VALUES ('f1', 'user-1', 'tag-count', 10, 'count', '2020-01-01T00:00:00Z', 'active', 'manual', 'now', 'now')",
    ).run();
    ownTag("aaa111");
    ownTag("bbb222");
    ownTag("ccc333");

    const response = await createTag(apiRequest({}), makeEnv());

    expect(response.status).toBe(201);
  });
});


  it("meldet 409 range_exhausted am Ende der Range", async () => {
    seedRange(5);

    const response = await createTag(apiRequest({}), makeEnv());

    expect(response.status).toBe(409);
    expect((await response.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "range_exhausted" },
    });
    expect(counterOf()).toBe(5);
    expect(codecCalls).toHaveLength(0);
  });

  it("überspringt eine erschöpfte Range und nimmt die nächste", async () => {
    seedRange(5);
    db.prepare(
      `INSERT INTO tag_ranges (range_id, name, range_type, length, start, end, status, created_at, updated_at, tag_type, counter)
       VALUES ('second-range', 'Free 2', 'free', 10, '2821130000000', '2821130000004', 'open', 'now', 'now', 'text', 0)`,
    ).run();

    const response = await createTag(apiRequest({}), makeEnv());
    const body = (await response.json()) as { tagId: string; rangeId: string; tagType: string };

    expect(response.status).toBe(201);
    expect(body.rangeId).toBe("second-range");
    expect(body.tagType).toBe("text");
    expect(codecCalls).toEqual([{ value: "2821130000000", length: 10 }]);
  });

  it("meldet 503 issuance_unavailable ohne Ausgabe-Range", async () => {
    const response = await createTag(apiRequest({}), makeEnv());

    expect(response.status).toBe(503);
    expect((await response.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "issuance_unavailable" },
    });
  });

  it("gibt den Offset frei, wenn der Codec fehlt", async () => {
    seedRange(0);

    const response = await createTag(apiRequest({}), makeEnv({ CODEC: undefined }));

    expect(response.status).toBe(503);
    expect(counterOf()).toBe(0);
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_routing").get()).toEqual({ n: 0 });
  });

  it("lehnt zu lange Namen ab, ohne zu reservieren", async () => {
    seedRange(0);

    const response = await createTag(apiRequest({ name: "x".repeat(61) }), makeEnv());

    expect(response.status).toBe(400);
    expect(counterOf()).toBe(0);
  });
});

describe("getIssuanceInfo", () => {
  it("meldet Starttyp, Free-Laufzeit und freie Plätze der Range", async () => {
    seedRange(0, "event");

    const response = await getIssuanceInfo(apiRequest({}), makeEnv());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      available: true,
      tagType: "event",
      minTier: "standard",
      freeDays: 30,
      testSlotFree: true,
    });
  });

  it("meldet available:false, wenn die Range erschöpft ist", async () => {
    seedRange(5);

    const response = await getIssuanceInfo(apiRequest({}), makeEnv());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ available: false, tagType: null });
  });
});
