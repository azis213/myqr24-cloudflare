import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { handleAppApiRequest, type AppApiEnv } from "../workers/app-api";
import { hashPin } from "../workers/pin-hash";

/**
 * Claim-API (Spezifikation Tag-Claiming § 6). Die Tests laufen gegen das echte
 * D1-Schema in `database/main.sql`; `node:sqlite` wird auf die D1-Schnittstelle
 * abgebildet, damit die SQLs der Route wirklich ausgeführt werden.
 */

const PIN = "24681357";
const TAG_ID = "56cvus01p4";
const DECODED = "2821109907457";
const RANGE_START = "2821109907457";
const RANGE_END = "2821109908456";
const KV_RANGE_ID = "staging-claim-10-001";
const CLAIM_RANGE_ID = "claim-range";

const schema = readFileSync(new URL("../database/main.sql", import.meta.url), "utf8");
const db = new DatabaseSync(":memory:");
db.exec(schema);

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
      return { bind: (...values: unknown[]) => make(values) };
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

const codec = {
  fetch: async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { tagId?: string };
    if (body.tagId !== TAG_ID) {
      return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
    }
    return Response.json({ tag: { id: TAG_ID, length: 10, value: DECODED }, codecVersion: "S01" });
  },
} as unknown as Fetcher;

const kv = {
  get: async (key: string) =>
    key === "tag-range-index"
      ? { version: 2, ranges: [{ id: KV_RANGE_ID, start: RANGE_START, end: RANGE_END, length: 10, groupId: "claim-test", active: true, type: "claimable" }] }
      : null,
} as unknown as KVNamespace;

const env = {
  APP_DB: toD1(db),
  APP_BOOTSTRAP_SECRET_S01: "bootstrap-secret",
  APP_PIN_PEPPER_S01: "pepper",
  APP_MEDIA_SIGNER_KEY_S01: "signer-key",
  TAG_TEST_ADMIN_KEY_S01: "admin-key",
  TAG_CODEC_API_KEY_S01: "codec-key",
  CODEC: codec,
  TAG_CONFIG: kv,
  ACCOUNT_API: "https://account.test",
  CLAIM_TAG_LOCK_SECONDS: "60",
  CLAIM_CLIENT_LOCK_SECONDS: "1800",
  CLAIM_MAX_ATTEMPTS_PER_TAG: "5",
} as unknown as AppApiEnv;

function claimRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://app.test/api/v1/claim", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer session-token",
      "cf-connecting-ip": "203.0.113.7",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function adminRequest(body: unknown, key = "admin-key"): Request {
  return new Request("https://app.test/api/v1/ranges", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
}

async function seedRange(renderType: "redirect" | "text" = "redirect"): Promise<void> {
  const hash = await hashPin(CLAIM_RANGE_ID, PIN, "pepper");
  db.prepare(
    "INSERT INTO tag_ranges (range_id, kv_range_id, name, description, range_type, tag_type, length, start, end, pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,'open','now','now')",
  ).run(CLAIM_RANGE_ID, KV_RANGE_ID, "Charge", "Testcharge", "claimable", renderType, 10, RANGE_START, RANGE_END, "range_pin", hash);
}

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", async () => Response.json({ user: { id: "user-1" } }));
  for (const table of ["tag_ownership", "tag_routing", "tag_claim_credentials", "tag_ranges", "tag_claim_throttles", "tag_access_sessions", "tag_scan_receipts"]) {
    db.exec(`DELETE FROM ${table}`);
  }
});

describe("POST /api/v1/claim", () => {
  it("claims a TAG from an open range and stores ownership", async () => {
    await seedRange();

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: PIN }), env);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "claimed", tagId: TAG_ID, next: "open_tag" });

    expect(db.prepare("SELECT owner_sub, claim_range_id, claim_group_id, protection_mode, status, tag_type, tag_text FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      owner_sub: "user-1",
      claim_range_id: CLAIM_RANGE_ID,
      claim_group_id: "claim-test",
      protection_mode: "public",
      status: "active",
      tag_type: "redirect",
      tag_text: `/info/${TAG_ID}`,
    });
    expect(db.prepare("SELECT account_sub, source FROM tag_ownership WHERE tag_id = ?").get(TAG_ID)).toEqual({
      account_sub: "user-1",
      source: "claim",
    });
  });

  it("stores the text default for a text range", async () => {
    await seedRange("text");

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: PIN }), env);

    expect(response.status).toBe(200);
    expect(db.prepare("SELECT tag_type, tag_text FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      tag_type: "text",
      tag_text: `Willkommen bei TAG ${TAG_ID}`,
    });
  });

  it("answers neutrally on a wrong PIN and counts the attempt", async () => {
    await seedRange();

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: "00000000" }), env);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "claim_failed" });
    expect(db.prepare("SELECT failed_attempts FROM tag_claim_throttles WHERE claim_key = ? AND client_key = ?").get(`range:${CLAIM_RANGE_ID}`, "203.0.113.7")).toEqual({
      failed_attempts: 1,
    });
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_routing").get()).toEqual({ count: 0 });
  });

  it("rejects a TAG that is locked globally", async () => {
    await seedRange();
    db.prepare("INSERT INTO tag_claim_throttles (claim_key, client_key, failed_attempts, locked_until, updated_at) VALUES (?,?,?,?,?)")
      .run(`tag:${TAG_ID}`, "*", 5, new Date(Date.now() + 60_000).toISOString(), "now");

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: PIN }), env);

    expect(response.status).toBe(404);
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_routing").get()).toEqual({ count: 0 });
  });

  it("rejects a TAG that already has an active routing row", async () => {
    db.prepare(
      "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at) VALUES (?, 'active', 'internal', 'public', 1, 1, 'now')",
    ).run(TAG_ID);

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: PIN }), env);

    expect(response.status).toBe(404);
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_ownership").get()).toEqual({ count: 0 });
  });

  it("re-claims through the TAG credential and revokes the previous owner", async () => {
    db.prepare(
      "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, owner_sub, claim_state, updated_at) VALUES (?, 'active', 'internal', 'login_required', 3, 1, 'old-user', 'claimable', 'now')",
    ).run(TAG_ID);
    db.prepare("INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?, 'old-user', 'created', 'now')").run(TAG_ID);
    const hash = await hashPin(TAG_ID, PIN, "pepper");
    db.prepare(
      "INSERT INTO tag_claim_credentials (tag_id, claim_pin_hash, status, expires_at, created_by_sub, created_at, updated_at) VALUES (?,?, 'open', '2027-12-31T23:59:59Z', 'old-user', 'now', 'now')",
    ).run(TAG_ID, hash);

    const response = await handleAppApiRequest(claimRequest({ tagId: TAG_ID, pin: PIN }), env);

    expect(response.status).toBe(200);
    expect(db.prepare("SELECT owner_sub, access_version, claim_state FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      owner_sub: "user-1",
      access_version: 4,
      claim_state: null,
    });
    expect(db.prepare("SELECT status FROM tag_claim_credentials WHERE tag_id = ?").get(TAG_ID)).toEqual({ status: "consumed" });
    expect(db.prepare("SELECT account_sub FROM tag_ownership WHERE tag_id = ? AND revoked_at IS NULL").get(TAG_ID)).toEqual({ account_sub: "user-1" });
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_ownership WHERE tag_id = ? AND revoked_at IS NOT NULL").get(TAG_ID)).toEqual({ count: 1 });
  });
});

describe("POST /api/v1/ranges", () => {
  const payload = {
    rangeId: CLAIM_RANGE_ID,
    kvRangeId: KV_RANGE_ID,
    name: "Charge",
    description: "Testcharge 1000",
    rangeType: "claimable",
    tagType: "redirect",
    start: RANGE_START,
    end: RANGE_END,
    length: 10,
    pinPolicy: "range_pin",
    pin: PIN,
  };

  it("requires the admin key", async () => {
    const response = await handleAppApiRequest(adminRequest(payload, "wrong-key"), env);

    expect(response.status).toBe(401);
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_ranges").get()).toEqual({ count: 0 });
  });

  it("creates, keeps idempotent and rotates a claim range", async () => {
    const created = await handleAppApiRequest(adminRequest(payload), env);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ rangeId: CLAIM_RANGE_ID, created: true });

    const again = await handleAppApiRequest(adminRequest(payload), env);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ rangeId: CLAIM_RANGE_ID, unchanged: true });

    const rotated = await handleAppApiRequest(adminRequest({ ...payload, pin: "13572468", rotatePin: true }), env);
    expect(rotated.status).toBe(200);
    expect(await rotated.json()).toMatchObject({ rangeId: CLAIM_RANGE_ID, rotated: true });
    expect(db.prepare("SELECT pin_version FROM tag_ranges WHERE range_id = ?").get(CLAIM_RANGE_ID)).toEqual({ pin_version: 2 });
  });

  it("creates a non-claimable range without PIN fields", async () => {
    const response = await handleAppApiRequest(
      adminRequest({
        rangeId: "free-range",
        kvRangeId: KV_RANGE_ID,
        name: "Free",
        description: "Freemium",
        rangeType: "free",
        start: RANGE_START,
        end: RANGE_END,
        length: 10,
      }),
      env,
    );

    expect(response.status).toBe(201);
    expect(db.prepare("SELECT range_type, pin_policy, claim_pin_hash FROM tag_ranges WHERE range_id = 'free-range'").get()).toEqual({
      range_type: "free",
      pin_policy: null,
      claim_pin_hash: null,
    });
  });

  it("updates description and tagType without a PIN rotation", async () => {
    const created = await handleAppApiRequest(adminRequest(payload), env);
    expect(created.status).toBe(201);

    const updated = await handleAppApiRequest(adminRequest({ ...payload, description: "Neue Beschreibung", tagType: "text" }), env);

    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ rangeId: CLAIM_RANGE_ID, updated: true });
    expect(db.prepare("SELECT description, tag_type FROM tag_ranges WHERE range_id = ?").get(CLAIM_RANGE_ID)).toEqual({
      description: "Neue Beschreibung",
      tag_type: "text",
    });
  });

  it("rejects an overlapping range", async () => {
    await seedRange();

    const response = await handleAppApiRequest(
      adminRequest({ ...payload, rangeId: "other-range", start: "2821109907500", end: "2821109907600" }),
      env,
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "overlap" } });
  });
});


