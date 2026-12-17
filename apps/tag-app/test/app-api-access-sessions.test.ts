import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { handleAppApiRequest } from "../workers/app-api";
import { hashPin } from "../workers/pin-hash";
import { clearAccountSessionCache } from "../workers/account-session";

/**
 * Sitzungsmodell des Gastzugangs (Spezifikation 1.2, §2.5/2.6):
 * Cookie je TAG, owner-definierte TTL, sofortiger Widerruf bei PIN-Wechsel,
 * Scan-Quittung für den PIN-Reentry und neutrale Fehler.
 */
const TAG_ID = "ab12cd";
const NUMERIC = 623187229;
const BOOTSTRAP_SECRET = "bootstrap-secret";
const PEPPER = "server-pepper";

type SessionRow = {
  id: string;
  tag_id: string;
  token_hash: string;
  access_version: number;
  scope: "public" | "pin";
  expires_at: string;
  revoked_at: string | null;
  pin_version: number;
};

type ReceiptRow = {
  id: string;
  tag_id: string;
  token_hash: string;
  access_version: number;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
};

const DOCUMENT = {
  schema: "myqr24-tag-content-v2",
  tagNumericId: String(NUMERIC),
  tagId: TAG_ID,
  revision: 2,
  view: {
    tag: { id: TAG_ID, displayName: "Test-TAG", presentation: "standard" },
    vault: { blocks: [{ type: "gallery", elementId: "cel_gallery", visibility: "public", items: { mode: "dynamic" }, title: "Galerie", images: [] }] },
    enabledFeatures: ["vault"],
  },
  elements: [
    {
      elementId: "cel_gallery",
      elementType: "gallery",
      payload: { items: { mode: "dynamic", slotIds: ["images"] }, slots: [{ slotId: "images", accepts: ["image"], max: 48 }] },
    },
  ],
};

async function environment(options: { pin?: string; pinVersion?: number; ttl?: number; protectionMode?: "public" | "pin_required" } = {}) {
  const state = {
    protectionMode: options.protectionMode ?? ("pin_required" as "public" | "pin_required"),
    pinVersion: options.pinVersion ?? 1,
    ttl: options.ttl ?? 604800,
    pinHash: await hashPin(TAG_ID, options.pin ?? "123456", PEPPER),
    sessions: [] as SessionRow[],
    receipts: [] as ReceiptRow[],
    throttle: null as { failed_attempts: number; locked_until: string | null } | null,
    ownership: true,
  };

  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const run = async () => {
            if (sql.startsWith("INSERT INTO tag_access_sessions")) {
              state.sessions.push({
                id: String(values[0]),
                tag_id: String(values[1]),
                token_hash: String(values[2]),
                access_version: Number(values[3]),
                scope: values[4] as "public" | "pin",
                expires_at: String(values[5]),
                revoked_at: null,
                pin_version: Number(values[7] ?? 0),
              });
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_access_sessions SET revoked_at = ?1 WHERE id")) {
              for (const session of state.sessions) if (session.id === values[1]) session.revoked_at = String(values[0]);
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_access_sessions SET revoked_at")) {
              for (const session of state.sessions) {
                if (session.tag_id === values[1] && session.scope === "pin" && session.revoked_at === null) session.revoked_at = String(values[0]);
              }
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_scan_receipts WHERE tag_id")) {
              const now = String(values[1]);
              state.receipts = state.receipts.filter((row) => row.tag_id !== values[0] || (row.revoked_at === null && row.expires_at > now));
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO tag_scan_receipts")) {
              state.receipts.push({
                id: String(values[0]),
                tag_id: String(values[1]),
                token_hash: String(values[2]),
                access_version: Number(values[3]),
                created_at: String(values[4]),
                expires_at: String(values[5]),
                revoked_at: null,
                last_used_at: null,
              });
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_scan_receipts SET token_hash")) {
              for (const row of state.receipts) {
                if (row.id === values[2]) {
                  row.token_hash = String(values[0]);
                  row.last_used_at = String(values[1]);
                }
              }
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_scan_receipts SET revoked_at = ?1 WHERE id")) {
              for (const row of state.receipts) if (row.id === values[1]) row.revoked_at = String(values[0]);
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_scan_receipts SET revoked_at")) {
              for (const row of state.receipts) if (row.tag_id === values[1] && row.revoked_at === null) row.revoked_at = String(values[0]);
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO tag_pin_credentials")) {
              state.pinHash = String(values[1]);
              state.pinVersion = state.pinVersion + 1;
              if (values[3] !== undefined) state.ttl = Number(values[3]);
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_pin_credentials SET session_ttl_seconds")) {
              state.ttl = Number(values[0]);
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_pin_credentials")) {
              state.pinHash = "";
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_routing SET protection_mode = 'public'")) {
              state.protectionMode = "public";
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO tag_pin_throttles")) {
              state.throttle = { failed_attempts: Number(values[2]), locked_until: values[3] === null ? null : String(values[3]) };
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_pin_throttles")) {
              state.throttle = null;
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          };

          const first = async () => {
            if (sql.includes("FROM tag_access_sessions")) {
              const found = state.sessions.find((row) => row.token_hash === values[0] && row.tag_id === values[1]);
              return found ? { ...found, current_pin_version: state.pinHash ? state.pinVersion : 0 } : null;
            }
            if (sql.includes("FROM tag_scan_receipts")) {
              return state.receipts.find((row) => row.tag_id === values[0] && row.token_hash === values[1]) ?? null;
            }
            if (sql.includes("SELECT pin_version FROM tag_pin_credentials")) {
              return state.pinHash ? { pin_version: state.pinVersion } : null;
            }
            if (sql.includes("SELECT pin_hash, pin_version, session_ttl_seconds FROM tag_pin_credentials")) {
              return state.pinHash ? { pin_hash: state.pinHash, pin_version: state.pinVersion, session_ttl_seconds: state.ttl } : null;
            }
            if (sql.includes("SELECT pin_version, session_ttl_seconds FROM tag_pin_credentials")) {
              return state.pinHash ? { pin_version: state.pinVersion, session_ttl_seconds: state.ttl } : null;
            }
            if (sql.includes("FROM tag_routing")) {
              return {
                tag_id: TAG_ID,
                status: "active",
                target_type: "internal",
                protection_mode: state.protectionMode,
                access_version: 3,
                content_revision: 2,
              };
            }
            if (sql.includes("FROM tag_ownership")) {
              return state.ownership ? { tag_id: String(values[0]), account_sub: String(values[1]) } : null;
            }
            if (sql.includes("FROM tag_content WHERE tag_base36_id")) {
              return {
                tag_numeric_id: NUMERIC,
                tag_base36_id: TAG_ID,
                content_revision: 2,
                content_file: "tag-rev2.json",
                content_sha256: "a".repeat(64),
                content_bytes: 1,
                content_type: "application/json",
              };
            }
            if (sql.includes("FROM tag_content_elements")) {
              return { content_element_id: "cel_gallery", content_element_type: "gallery", display_order: 10, visibility: "public" };
            }
            if (sql.includes("FROM tag_pin_throttles")) return state.throttle;
            return null;
          };

          const all = async () => {
            if (sql.includes("FROM tag_content_elements")) {
              return { results: [{ content_element_id: "cel_gallery", content_element_type: "gallery", display_order: 10, visibility: "public" }] };
            }
            if (sql.includes("FROM tag_content_element_items AS assignment")) return { results: [] };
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
      PRIVATE_CONTENT: {
        get: async (key: string) => (key === `content/v1/tags/${NUMERIC}/tag-rev2.json` ? { json: async () => DOCUMENT } : null),
        put: async () => undefined,
        delete: async () => undefined,
      },
      APP_BOOTSTRAP_SECRET_S01: BOOTSTRAP_SECRET,
      APP_PIN_PEPPER_S01: PEPPER,
      APP_MEDIA_SIGNER_KEY_S01: "signer-key",
      TAG_CONTENT_API_KEY_S01: "content-api-test-key",
      ACCOUNT_API: "https://account.test",
      MEDIA_SIGNER: { fetch: async () => Response.json({}) },
    } as never,
  };
}

function b64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function hmac(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(BOOTSTRAP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
}

/** Bootstrap-Signatur wie sie der Edge-Router ausstellt (60 s gültig). */
async function bootstrap(mode: "public" | "pin_required" = "pin_required") {
  const nonce = "access-test-nonce";
  const exp = Math.floor(Date.now() / 1000) + 30;
  const payload = [
    "myqr24/pwa-bootstrap/v1",
    `tag=${TAG_ID}`,
    `mode=${mode}`,
    "accessVersion=3",
    "revision=2",
    `nonce=${nonce}`,
    `exp=${exp}`,
  ].join("\n");
  return { mode, accessVersion: 3, revision: 2, nonce, exp, sig: await hmac(payload) };
}

function request(
  path: string,
  options: { method?: string; body?: unknown; cookies?: string[]; authorization?: string } = {},
): Request {
  const headers = new Headers();
  if (options.cookies && options.cookies.length > 0) headers.set("cookie", options.cookies.map((value) => value.split(";")[0]).join("; "));
  if (options.authorization) headers.set("authorization", options.authorization);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`https://app.test${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function cookieFrom(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))?.split(";")[0];
}

function stubAccountSession(identity: Record<string, unknown> | null = { user: { id: "user-1" } }) {
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/session")) {
      return identity ? Response.json(identity) : new Response("Not Found", { status: 401 });
    }
    return new Response("Not Found", { status: 404 });
  });
}

async function pinSession(state: Awaited<ReturnType<typeof environment>>) {
  const verified = await handleAppApiRequest(
    request("/api/verify-pin", { method: "POST", body: { tagId: TAG_ID, pin: "123456", ...(await bootstrap()) } }),
    state.env,
  );
  const session = cookieFrom(verified, `myqr24_tag_access_${TAG_ID}`);
  const receipt = cookieFrom(verified, `myqr24_tag_scan_${TAG_ID}`);
  expect(session).toBeTruthy();
  expect(receipt).toBeTruthy();
  return { verified, session: session!, receipt: receipt! };
}

describe("Gastzugang – Sitzungen und Scan-Quittungen", () => {
  beforeEach(() => {
    clearAccountSessionCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccountSessionCache();
  });

  it("stellt nach dem Scan ein Sitzungs-Cookie je TAG und eine Scan-Quittung mit Owner-TTL aus", async () => {
    const state = await environment({ ttl: 604800 });
    const response = await handleAppApiRequest(
      request("/api/verify-pin", { method: "POST", body: { tagId: TAG_ID, pin: "123456", ...(await bootstrap()) } }),
      state.env,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { mode: string; scanStored: boolean; session: { ttlSeconds: number; scope: string } };
    expect(body.mode).toBe("pin");
    expect(body.scanStored).toBe(true);
    expect(body.session).toMatchObject({ scope: "pin", ttlSeconds: 604800 });

    const cookies = response.headers.getSetCookie();
    expect(cookies.some((value) => value.startsWith(`myqr24_tag_access_${TAG_ID}=`) && value.includes("Max-Age=604800"))).toBe(true);
    expect(cookies.some((value) => value.startsWith(`myqr24_tag_scan_${TAG_ID}=`) && value.includes("Max-Age=15552000"))).toBe(true);
    expect(state.state.receipts).toHaveLength(1);
    expect(state.state.sessions[0]).toMatchObject({ scope: "pin", pin_version: 1, revoked_at: null });
  });

  it("entwertet die Sitzung beim PIN-Wechsel sofort und entsperrt per Reentry ohne neuen Scan", async () => {
    const state = await environment();
    const { session, receipt } = await pinSession(state);

    const before = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/content`, { cookies: [session] }), state.env);
    expect(before.status).toBe(200);

    // PIN-Wechsel wie über den Owner-Endpunkt: Version +1, neuer Hash.
    state.state.pinHash = await hashPin(TAG_ID, "654321", PEPPER);
    state.state.pinVersion += 1;

    const after = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/content`, { cookies: [session] }), state.env);
    expect(after.status).toBe(404);

    const reauth = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/reauth`, { method: "POST", body: { pin: "654321" }, cookies: [receipt] }),
      state.env,
    );
    expect(reauth.status).toBe(200);
    const reopened = cookieFrom(reauth, `myqr24_tag_access_${TAG_ID}`);
    expect(reopened).toBeTruthy();

    const content = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/content`, { cookies: [reopened!] }), state.env);
    expect(content.status).toBe(200);
    expect(state.state.receipts[0].last_used_at).toBeTruthy();
    expect(state.state.sessions).toHaveLength(2);
  });

  it("antwortet beim Reentry ohne Quittung neutral und sperrt nach fünf falschen PINs", async () => {
    const state = await environment();

    const withoutReceipt = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/reauth`, { method: "POST", body: { pin: "123456" } }),
      state.env,
    );
    expect(withoutReceipt.status).toBe(404);

    const { receipt } = await pinSession(state);
    for (let attempt = 1; attempt <= 5; attempt++) {
      const wrong = await handleAppApiRequest(
        request(`/api/v1/tags/${TAG_ID}/access/reauth`, { method: "POST", body: { pin: "000000" }, cookies: [receipt] }),
        state.env,
      );
      expect(wrong.status).toBe(404);
      expect(state.state.throttle?.failed_attempts).toBe(attempt);
    }
    expect(state.state.throttle?.locked_until).toBeTruthy();

    const locked = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/reauth`, { method: "POST", body: { pin: "123456" }, cookies: [receipt] }),
      state.env,
    );
    expect(locked.status).toBe(404);
    // Gesperrt: keine neue Sitzung, Zähler bleibt stehen (keine PIN-Prüfung).
    expect(state.state.sessions).toHaveLength(1);
    expect(state.state.throttle?.failed_attempts).toBe(5);
  });
});

describe("Gastzugang – Widerruf, Owner-Einstellungen und Legacy-Cookie", () => {
  beforeEach(() => {
    clearAccountSessionCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccountSessionCache();
  });

  it("widerruft Session und Quittung und räumt die Cookies", async () => {
    const state = await environment();
    const { session, receipt } = await pinSession(state);

    const revoked = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/revoke`, { method: "POST", cookies: [session, receipt] }),
      state.env,
    );
    expect(revoked.status).toBe(204);
    expect(state.state.sessions[0].revoked_at).toBeTruthy();
    expect(state.state.receipts[0].revoked_at).toBeTruthy();
    expect(revoked.headers.getSetCookie().filter((value) => value.includes("Max-Age=0"))).toHaveLength(3);

    const after = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/content`, { cookies: [session] }), state.env);
    expect(after.status).toBe(404);
  });

  it("meldet Sitzungsstatus und Scan-Quittung für die Scanlist", async () => {
    const state = await environment();
    const { session, receipt } = await pinSession(state);

    const withSession = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/session`, { cookies: [session, receipt] }),
      state.env,
    );
    expect(withSession.status).toBe(200);
    expect(await withSession.json()).toMatchObject({ authenticated: true, scope: "pin", scanStored: true });

    const receiptOnly = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/session`, { cookies: [receipt] }),
      state.env,
    );
    expect(receiptOnly.status).toBe(200);
    expect(await receiptOnly.json()).toMatchObject({ authenticated: false, scanStored: true });

    const none = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/access/session`), state.env);
    expect(none.status).toBe(404);
  });

  it("Owner setzt PIN und Sitzungsdauer; ungültige Stufen und fehlender PIN-Modus werden abgewiesen", async () => {
    stubAccountSession();
    const state = await environment({ protectionMode: "public" });
    const authorization = "Bearer owner-token";

    const anonymous = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/access`), state.env);
    expect(anonymous.status).toBe(401);

    const read = await handleAppApiRequest(request(`/api/v1/tags/${TAG_ID}/access`, { authorization }), state.env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ protectionMode: "public", pinConfigured: true, sessionTtlSeconds: 604800 });

    const conflict = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/pin`, { method: "PUT", authorization, body: { pin: "1234" } }),
      state.env,
    );
    expect(conflict.status).toBe(409);

    state.state.protectionMode = "pin_required";
    await pinSession(state);

    const saved = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/pin`, { method: "PUT", authorization, body: { pin: "4321", sessionTtlSeconds: 2592000 } }),
      state.env,
    );
    expect(saved.status).toBe(200);
    expect(state.state.ttl).toBe(2592000);
    expect(state.state.pinVersion).toBe(2);
    expect(state.state.sessions.every((row) => row.revoked_at !== null)).toBe(true);

    const invalidTtl = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/pin`, { method: "PUT", authorization, body: { sessionTtlSeconds: 600 } }),
      state.env,
    );
    expect(invalidTtl.status).toBe(400);

    const removed = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/pin`, { method: "DELETE", authorization }),
      state.env,
    );
    expect(removed.status).toBe(200);
    expect(state.state.protectionMode).toBe("public");
    expect(state.state.receipts.every((row) => row.revoked_at !== null)).toBe(true);
  });

  it("akzeptiert weiterhin den alten Cookie-Namen für bestehende Sitzungen", async () => {
    const state = await environment({ protectionMode: "public" });
    const issued = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/access/public`, { method: "POST", body: { ...(await bootstrap("public")) } }),
      state.env,
    );
    expect(issued.status).toBe(200);
    const token = cookieFrom(issued, `myqr24_tag_access_${TAG_ID}`)?.split("=")[1];
    expect(token).toBeTruthy();

    const legacy = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG_ID}/content`, { cookies: [`myqr24_tag_access=${token}`] }),
      state.env,
    );
    expect(legacy.status).toBe(200);
  });
});
