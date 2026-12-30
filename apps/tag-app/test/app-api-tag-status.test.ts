import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { handleAppApiRequest, type AppApiEnv } from "../workers/app-api";

/**
 * Betriebszustand (`PUT /api/v1/tags/{tagId}/status`).
 *
 * Nur `active` und `deactivated` sind umschaltbar (Sofort-Aktion, §7.5);
 * Zustaende aus Zahlung, Laufzeit oder Support antworten `409 invalid_transition`.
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
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  } as unknown as D1Database;
}

const env = {
  APP_DB: toD1(db),
  APP_BOOTSTRAP_SECRET_S01: "bootstrap-secret",
  APP_PIN_PEPPER_S01: "pepper",
  APP_MEDIA_SIGNER_KEY_S01: "signer-key",
  ACCOUNT_API: "https://account.test",
  TAG_APP_ORIGIN: "https://app.test",
} as unknown as AppApiEnv;

function apiRequest(path: string, method: string, body?: unknown): Request {
  return new Request(`https://app.test${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: "Bearer session-token" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function seedTag(status = "active"): void {
  db.prepare(
    "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type, tag_text) VALUES (?, ?, 'internal', 'public', 1, 1, 'now', 'redirect', '/info/abc123')",
  ).run(TAG_ID, status);
  db.prepare(
    "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?, 'user-1', 'created', 'now')",
  ).run(TAG_ID);
}

function statusOf(): string | undefined {
  return (db.prepare("SELECT status FROM tag_routing WHERE tag_id = ?").get(TAG_ID) as { status?: string } | undefined)?.status;
}

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", async () => Response.json({ user: { id: "user-1" } }));
  db.exec("DELETE FROM tag_ownership");
  db.exec("DELETE FROM tag_routing");
});

describe("Betrieb umschalten", () => {
  it("pausiert ein aktives TAG", async () => {
    seedTag("active");

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/status`, "PUT", { status: "deactivated" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(statusOf()).toBe("deactivated");
  });

  it("schaltet ein pausiertes TAG wieder ein", async () => {
    seedTag("deactivated");

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/status`, "PUT", { status: "active" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(statusOf()).toBe("active");
  });

  it("ist bei gleichem Zustand ein No-op", async () => {
    seedTag("active");

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/status`, "PUT", { status: "active" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(statusOf()).toBe("active");
  });

  it("lehnt Zustaende aus Zahlung, Laufzeit oder Support ab", async () => {
    seedTag("suspended");

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/status`, "PUT", { status: "active" }),
      env,
    );

    expect(response.status).toBe(409);
    expect((await response.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "invalid_transition" },
    });
    expect(statusOf()).toBe("suspended");
  });

  it("validiert den Zielzustand", async () => {
    seedTag("active");

    const response = await handleAppApiRequest(
      apiRequest(`/api/v1/tags/${TAG_ID}/status`, "PUT", { status: "expired" }),
      env,
    );

    expect(response.status).toBe(400);
    expect((await response.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "validation_failed" },
    });
    expect(statusOf()).toBe("active");
  });
});
