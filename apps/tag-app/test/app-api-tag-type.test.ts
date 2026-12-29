import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { handleAppApiRequest, type AppApiEnv } from "../workers/app-api";

/**
 * Typ-Wechsel: Reset auf „undefiniert“ (loescht Inhalte/Dateien) und Setzen
 * eines neuen Typs. Premium-Gate: `all` (Staging) oder TAG-Tarif premium.
 */

const TAG_ID = "abc123";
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

const deletedObjects: string[] = [];
const r2 = {
  list: async ({ prefix }: { prefix: string }) => ({
    objects: [{ key: `${prefix}tag-rev1.json` }, { key: `${prefix}items/1/variants/thumb` }],
    truncated: false,
  }),
  delete: async (keys: string | string[]) => {
    deletedObjects.push(...(Array.isArray(keys) ? keys : [keys]));
  },
} as unknown as R2Bucket;

const env = {
  APP_DB: toD1(db),
  PRIVATE_CONTENT: r2,
  APP_BOOTSTRAP_SECRET_S01: "bootstrap-secret",
  APP_PIN_PEPPER_S01: "pepper",
  APP_MEDIA_SIGNER_KEY_S01: "signer-key",
  ACCOUNT_API: "https://account.test",
  TAG_APP_ORIGIN: "https://app.test",
  TAG_TYPE_CHANGE_MODE: "all",
} as unknown as AppApiEnv;

function apiRequest(path: string, method: string, body?: unknown): Request {
  return new Request(`https://app.test${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: "Bearer session-token" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function seedTag(): void {
  db.prepare(
    "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type, tag_text) VALUES (?, 'active', 'internal', 'public', 1, 1, 'now', 'redirect', '/info/abc123')",
  ).run(TAG_ID);
  db.prepare("INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?, 'user-1', 'created', 'now')").run(TAG_ID);
  db.prepare(
    "INSERT INTO tag_content (tag_numeric_id, tag_base36_id, content_revision, schema_version, content_file, content_sha256, content_bytes, content_type, published_at, updated_at) VALUES (1, ?, 1, 1, 'tag-rev1.json', 'hash', 1, 'application/json', 'now', 'now')",
  ).run(TAG_ID);
  db.prepare(
    "INSERT INTO tag_content_items (content_id, content_item_type, scope, owner_tag_numeric_id, owner_tag_base36_id, status, created_at, updated_at) VALUES (1, 'image', 'tag', 1, ?, 'ready', 'now', 'now')",
  ).run(TAG_ID);
  db.prepare(
    "INSERT INTO tag_content_elements (tag_numeric_id, content_element_id, content_element_type, display_order, visibility) VALUES (1, 'cel_gallery', 'gallery', 0, 'public')",
  ).run();
  db.prepare(
    "INSERT INTO tag_content_element_items (tag_numeric_id, content_element_id, content_id, item_scope, display_order, visibility) VALUES (1, 'cel_gallery', 1, 'tag', 0, 'public')",
  ).run();
  db.prepare("INSERT INTO tag_stats (tag_id, media_count, item_count, open_reports, participants, updated_at) VALUES (?, 1, 1, 0, 0, 'now')").run(TAG_ID);
  db.prepare("INSERT INTO tag_quota_usage (tag_id, feature, used, bytes, updated_at) VALUES (?, 'storage', 1, 10, 'now')").run(TAG_ID);
}

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", async () => Response.json({ user: { id: "user-1" } }));
  for (const table of ["tag_content_element_items", "tag_content_elements", "tag_content_items", "tag_content", "tag_stats", "tag_quota_usage", "tag_ownership", "tag_entitlements", "tag_routing"]) {
    db.exec(`DELETE FROM ${table}`);
  }
  deletedObjects.length = 0;
  (env as unknown as { TAG_TYPE_CHANGE_MODE?: string }).TAG_TYPE_CHANGE_MODE = "all";
});

describe("TAG-Typ wechseln", () => {
  it("setzt auf undefiniert zurueck und loescht Inhalte/Dateien", async () => {
    seedTag();

    const response = await handleAppApiRequest(apiRequest(`/api/v1/tags/${TAG_ID}/type/reset`, "POST"), env);

    expect(response.status).toBe(200);
    expect(db.prepare("SELECT tag_type, tag_text, tag_details FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      tag_type: null,
      tag_text: null,
      tag_details: null,
    });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content_items").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content_elements").get()).toEqual({ n: 0 });
    expect(deletedObjects.length).toBe(2);
  });

  it("wechselt den Typ direkt mit reset und ohne Zwischenschritt", async () => {
    seedTag();

    // Ohne reset: Wechsel wird abgelehnt (kein stiller Datenverlust).
    const blocked = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/type`, "PUT", { tagType: "content" }),
      env,
    );
    expect(blocked.status).toBe(409);
    expect((await blocked.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "reset_required" },
    });

    // Mit reset: Inhalte/Dateien weg, neuer Typ gesetzt – ein Vorgang.
    const changed = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/type`, "PUT", { tagType: "content", reset: true }),
      env,
    );
    expect(changed.status).toBe(200);
    expect(db.prepare("SELECT tag_type, tag_text FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      tag_type: "content",
      tag_text: `https://app.test/info/${TAG_ID}`,
    });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content_items").get()).toEqual({ n: 0 });
    expect(deletedObjects.length).toBe(2);
  });

  it("ist bei gleichem Typ ohne reset ein No-op", async () => {
    seedTag();

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/type`, "PUT", { tagType: "redirect" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(db.prepare("SELECT tag_type, tag_text FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      tag_type: "redirect",
      tag_text: "/info/abc123",
    });
    expect(db.prepare("SELECT COUNT(*) AS n FROM tag_content").get()).toEqual({ n: 1 });
    expect(deletedObjects.length).toBe(0);
  });

  it("verlangt im Modus premium einen aktiven Premium-Anspruch", async () => {
    seedTag();
    (env as unknown as { TAG_TYPE_CHANGE_MODE?: string }).TAG_TYPE_CHANGE_MODE = "premium";

    const denied = await handleAppApiRequest(apiRequest(`/api/v1/tags/${TAG_ID}/type/reset`, "POST"), env);
    expect(denied.status).toBe(403);

    db.prepare(
      "INSERT INTO tag_entitlements (tag_id, tier, source, config_version, valid_from, valid_until, status) VALUES (?, 'premium', 'manual', 1, 'now', '2099-01-01T00:00:00Z', 'active')",
    ).run(TAG_ID);

    const allowed = await handleAppApiRequest(apiRequest(`/api/v1/tags/${TAG_ID}/type/reset`, "POST"), env);
    expect(allowed.status).toBe(200);
  });
});

