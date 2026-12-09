import { verifyPinHash } from "../workers/pin-hash";
import { describe, expect, it } from "vitest";
import { handleTagTestAdminRequest, writePinHash } from "../workers/tag-test-admin";

const PEPPER = "test-pin-pepper";

function makeEnv(options: { pepper?: string } = {}) {
  const sqlCalls: Array<{ sql: string; values: unknown[] }> = [];
  const env = {
    TAG_TEST_ADMIN_ENVIRONMENT: "staging",
    TAG_TEST_ADMIN_KEY_S01: "test-admin-secret",
    ...(options.pepper === undefined ? { APP_PIN_PEPPER_S01: PEPPER } : { APP_PIN_PEPPER_S01: options.pepper }),
    APP_DB: {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              sql,
              values,
              async first() {
                sqlCalls.push({ sql, values });
                return null;
              },
              async run() {
                sqlCalls.push({ sql, values });
                return { meta: { changes: 1 } };
              },
            };
          },
        };
      },
      async batch() {
        return [];
      },
    },
    PRIVATE_CONTENT: {
      async list() {
        return { objects: [], truncated: false };
      },
      async delete() {
        return undefined;
      },
    },
  };
  return { env: env as never, sqlCalls };
}

const ROUTING = {
  tagNumericId: "623187229",
  status: "active",
  targetType: "internal",
  externalUrl: null,
  accessVersion: 1,
  contentRevision: 2,
  schemaVersion: 2,
};

function putRequest(body: Record<string, unknown>): Request {
  return new Request("https://staging.example.test/api/test-admin/tags/ab12cd", {
    method: "PUT",
    headers: { authorization: "Bearer test-admin-secret", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("test-only PIN provisioning", () => {
  it("stores a PBKDF2 hash that verify-pin can check with the same pepper", async () => {
    const state = makeEnv();
    const response = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "pin_required", pin: "246813" }),
      state.env,
      "staging",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "saved", protectionMode: "pin_required", pinConfigured: true });

    const insert = state.sqlCalls.find((call) => call.sql.startsWith("INSERT INTO tag_pin_credentials"));
    expect(insert).toBeDefined();
    const [tagId, hash] = insert!.values as [string, string];
    expect(tagId).toBe("ab12cd");
    expect(hash.startsWith("pbkdf2-sha256$")).toBe(true);
    await expect(verifyPinHash("ab12cd", "246813", PEPPER, hash)).resolves.toBe(true);
    await expect(verifyPinHash("ab12cd", "999999", PEPPER, hash)).resolves.toBe(false);
  });

  it("rejects a PIN for public TAGs and malformed PIN values", async () => {
    const state = makeEnv();
    const publicWithPin = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "public", pin: "246813" }),
      state.env,
      "staging",
    );
    expect(publicWithPin.status).toBe(400);

    const tooShort = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "pin_required", pin: "12" }),
      state.env,
      "staging",
    );
    expect(tooShort.status).toBe(400);

    const letters = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "pin_required", pin: "12ab56" }),
      state.env,
      "staging",
    );
    expect(letters.status).toBe(400);
    expect(state.sqlCalls.some((call) => call.sql.startsWith("INSERT INTO tag_pin_credentials"))).toBe(false);
  });

  it("keeps routing PIN-free when no PIN is sent and clears a stale PIN otherwise", async () => {
    const state = makeEnv();
    const protectedWithoutPin = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "pin_required" }),
      state.env,
      "staging",
    );
    expect(protectedWithoutPin.status).toBe(200);
    expect(await protectedWithoutPin.json()).toMatchObject({ pinConfigured: false });
    expect(state.sqlCalls.some((call) => call.sql.startsWith("INSERT INTO tag_pin_credentials"))).toBe(false);

    const backToPublic = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "public" }),
      state.env,
      "staging",
    );
    expect(backToPublic.status).toBe(200);
    expect(state.sqlCalls.some((call) => call.sql.startsWith("DELETE FROM tag_pin_credentials"))).toBe(true);
  });

  it("fails closed without a PIN pepper", async () => {
    const state = makeEnv({ pepper: "" });
    const response = await handleTagTestAdminRequest(
      putRequest({ ...ROUTING, protectionMode: "pin_required", pin: "246813" }),
      state.env,
      "staging",
    );
    expect(response.status).toBe(503);
    const pepperless = { APP_DB: (state.env as unknown as { APP_DB: unknown }).APP_DB, APP_PIN_PEPPER_S01: "" } as unknown as Parameters<typeof writePinHash>[0];
    expect(await writePinHash(pepperless, "ab12cd", "246813")).toBe(false);
  });
});