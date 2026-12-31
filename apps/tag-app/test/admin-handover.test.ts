import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { handleAppApiRequest, type AppApiEnv } from "../workers/app-api";
import { verifyPinHash } from "../workers/pin-hash";

/**
 * Übergabe (Re-Claim, Tag-Claiming-Spezifikation §6.3): Der Owner erzeugt eine
 * Claim-PIN, ein anderer Account löst sie über `POST /api/v1/claim` ein.
 *
 * Die Tests laufen gegen das echte D1-Schema (`database/main.sql`).
 */

const OWNER = "user-1";
const CLAIMER = "user-2";
const TAG_ID = "56cvus01p4";
const DECODED = "2821109907457";
const NOW = new Date("2026-12-29T12:00:00Z");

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

/** Codec-Attrappe: dekodiert nur die Test-ID. */
const codec = {
  async fetch(_url: string, init: { body?: string }) {
    const body = JSON.parse(init.body ?? "{}") as { tagId?: string };
    if (body.tagId !== TAG_ID) return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
    return Response.json({ tag: { id: TAG_ID, length: 10, value: DECODED }, codecVersion: "S01" });
  },
} as unknown as Fetcher;

const env = {
  APP_DB: toD1(db),
  APP_BOOTSTRAP_SECRET_S01: "bootstrap-secret",
  APP_PIN_PEPPER_S01: "pepper",
  APP_MEDIA_SIGNER_KEY_S01: "signer-key",
  ACCOUNT_API: "https://account.test",
  CODEC: codec,
  TAG_CODEC_API_KEY_S01: "codec-key",
  CODEC_API_KEY: { get: async () => "codec-key" },
  now: () => NOW,
  CLAIM_MAX_ATTEMPTS_PER_TAG: "5",
  CLAIM_TAG_LOCK_SECONDS: "0",
  CLAIM_CLIENT_LOCK_SECONDS: "0",
} as unknown as AppApiEnv;

function sessionAs(userId: string): void {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", async () => Response.json({ user: { id: userId } }));
}

function handoverRequest(method: "GET" | "PUT" | "DELETE", body: unknown = {}): Request {
  const sendsBody = method === "PUT";
  return new Request(`https://app.test/api/v1/tags/${TAG_ID}/claim-pin`, {
    method,
    headers: {
      authorization: "Bearer session-token",
      ...(sendsBody ? { "content-type": "application/json" } : {}),
    },
    ...(sendsBody ? { body: JSON.stringify(body) } : {}),
  });
}

function claimRequest(pin: string): Request {
  return new Request("https://app.test/api/v1/claim", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer session-token",
      "cf-connecting-ip": "203.0.113.7",
    },
    body: JSON.stringify({ tagId: TAG_ID, pin }),
  });
}

function seedOwnedTag(status = "active"): void {
  db.prepare(
    "INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, owner_sub, updated_at) VALUES (?, ?, 'internal', 'public', 1, 1, ?, 'now')",
  ).run(TAG_ID, status, OWNER);
  db.prepare(
    "INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES (?, ?, 'created', 'now')",
  ).run(TAG_ID, OWNER);
}

function credentialRow(): { claim_pin_hash: string; pin_version: number; status: string; expires_at: string } {
  return db
    .prepare("SELECT claim_pin_hash, pin_version, status, expires_at FROM tag_claim_credentials WHERE tag_id = ?")
    .get(TAG_ID) as { claim_pin_hash: string; pin_version: number; status: string; expires_at: string };
}

beforeEach(() => {
  sessionAs(OWNER);
  for (const table of [
    "tag_ownership",
    "tag_routing",
    "tag_claim_credentials",
    "tag_claim_throttles",
    "tag_ranges",
  ]) {
    db.exec(`DELETE FROM ${table}`);
  }
});

describe("Routing", () => {
  it("liest /api/v1/tags/issuance nicht als TAG-ID", async () => {
    db.prepare(
      `INSERT INTO tag_ranges (range_id, name, range_type, length, start, end, status, created_at, updated_at, tag_type, counter)
       VALUES ('free-range', 'Free', 'free', 10, '2821120000000', '2821120000004', 'open', 'now', 'now', 'text', 0)`,
    ).run();

    const response = await handleAppApiRequest(
      new Request("https://app.test/api/v1/tags/issuance", { headers: { authorization: "Bearer session-token" } }),
      env,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ available: true, tagType: "text" });
  });
});

describe("POST /api/v1/tags/{tagId}/handover", () => {
  it("erzeugt eine Claim-PIN, speichert nur den Hash und macht das TAG claimbar", async () => {
    seedOwnedTag();

    const response = await handleAppApiRequest(handoverRequest("PUT"), env);
    const body = (await response.json()) as { pin: string; expiresAt: string; configured: boolean };

    expect(response.status).toBe(201);
    expect(body.pin).toMatch(/^\d{8}$/);
    expect(body.configured).toBe(true);
    expect(body.expiresAt).toBe(new Date(NOW.getTime() + 14 * 86_400_000).toISOString());

    const row = credentialRow();
    expect(row.status).toBe("open");
    expect(row.pin_version).toBe(1);
    expect(row.claim_pin_hash).not.toContain(body.pin);
    expect(await verifyPinHash(TAG_ID, body.pin, "pepper", row.claim_pin_hash)).toBe(true);
    expect(db.prepare("SELECT claim_state FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      claim_state: "claimable",
    });
  });

  it("rotiert PIN und Version bei erneuter Freigabe", async () => {
    seedOwnedTag();
    const first = (await (await handleAppApiRequest(handoverRequest("PUT"), env)).json()) as { pin: string };

    const second = (await (await handleAppApiRequest(handoverRequest("PUT"), env)).json()) as { pin: string };

    expect(second.pin).not.toBe(first.pin);
    expect(credentialRow().pin_version).toBe(2);
    expect(await verifyPinHash(TAG_ID, second.pin, "pepper", credentialRow().claim_pin_hash)).toBe(true);
  });

  it("übernimmt eine selbst gewählte PIN und Laufzeit", async () => {
    seedOwnedTag();

    const response = await handleAppApiRequest(handoverRequest("PUT", { pin: "1234 5678", expiresInDays: 3 }), env);
    const body = (await response.json()) as { pin: string; expiresAt: string };

    expect(response.status).toBe(201);
    expect(body.pin).toBe("12345678");
    expect(body.expiresAt).toBe(new Date(NOW.getTime() + 3 * 86_400_000).toISOString());
    expect(await verifyPinHash(TAG_ID, "12345678", "pepper", credentialRow().claim_pin_hash)).toBe(true);
  });

  it("lehnt eine zu kurze PIN ab, ohne zu speichern", async () => {
    seedOwnedTag();

    const response = await handleAppApiRequest(handoverRequest("PUT", { pin: "123" }), env);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "validation_failed", field: "pin" } });
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_claim_credentials").get()).toEqual({ count: 0 });
  });

  it("verweigert fremde TAGs neutral", async () => {
    seedOwnedTag();
    sessionAs(CLAIMER);

    const response = await handleAppApiRequest(handoverRequest("PUT"), env);

    expect(response.status).toBe(404);
    expect(db.prepare("SELECT COUNT(*) AS count FROM tag_claim_credentials").get()).toEqual({ count: 0 });
  });

  it("verweigert TAGs, die nicht aktiv sind", async () => {
    seedOwnedTag("draft");

    const response = await handleAppApiRequest(handoverRequest("PUT"), env);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_transition" } });
  });
});

describe("GET und DELETE /api/v1/tags/{tagId}/handover", () => {
  it("zeigt nur den Status – nie PIN oder Hash", async () => {
    seedOwnedTag();
    await handleAppApiRequest(handoverRequest("PUT"), env);

    const response = await handleAppApiRequest(handoverRequest("GET"), env);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ configured: true });
    expect(typeof body.expiresAt).toBe("string");
    expect(body).not.toHaveProperty("pin");
    expect(JSON.stringify(body)).not.toContain("pbkdf2");
  });

  it("widerruft die Freigabe und nimmt den TAG aus dem Claim-Zustand", async () => {
    seedOwnedTag();
    await handleAppApiRequest(handoverRequest("PUT"), env);

    const revoked = await handleAppApiRequest(handoverRequest("DELETE"), env);

    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({ configured: false });
    expect(credentialRow().status).toBe("revoked");
    expect(db.prepare("SELECT claim_state FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({ claim_state: null });

    const status = await handleAppApiRequest(handoverRequest("GET"), env);
    expect(await status.json()).toMatchObject({ configured: false });
  });
});

describe("Einlösung der Freigabe", () => {
  it("der neue Account übernimmt den TAG mit der Claim-PIN", async () => {
    seedOwnedTag();
    const created = (await (await handleAppApiRequest(handoverRequest("PUT"), env)).json()) as { pin: string };

    sessionAs(CLAIMER);
    const response = await handleAppApiRequest(claimRequest(created.pin), env);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "claimed", tagId: TAG_ID });
    expect(db.prepare("SELECT owner_sub, claim_state, access_version FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({
      owner_sub: CLAIMER,
      claim_state: null,
      access_version: 2,
    });
    expect(credentialRow().status).toBe("consumed");
  });

  it("der Owner kann seine eigene Freigabe nicht einlösen", async () => {
    seedOwnedTag();
    const created = (await (await handleAppApiRequest(handoverRequest("PUT"), env)).json()) as { pin: string };

    const response = await handleAppApiRequest(claimRequest(created.pin), env);

    expect(response.status).toBe(404);
    expect(db.prepare("SELECT owner_sub FROM tag_routing WHERE tag_id = ?").get(TAG_ID)).toEqual({ owner_sub: OWNER });
  });
});
