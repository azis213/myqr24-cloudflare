import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import { createPurchase, listPayments, priceFor, simulatePayment, type PaymentEnv } from "../workers/admin/payments";

const ACCOUNT_API = "https://account.example.test";
const NOW = new Date("2026-12-12T12:00:00Z");

const priceTiers = {
  configVersion: 4,
  tiers: [
    { id: "free", price: 0, termMonths: null },
    { id: "comfort", price: 1500, termMonths: 24 },
  ],
};
const addons = { addons: [{ id: "storage_pack_10gb", price: 300 }] };

interface Statement {
  sql: string;
  values: unknown[];
}

function fakeEnv(options: { owned?: boolean; intentExists?: boolean; paymentMode?: string } = {}) {
  const statements: Statement[] = [];
  const owned = options.owned ?? true;

  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const normalized = sql.replace(/\s+/g, " ");
          const entry = { sql: normalized, values };
          return {
            statement: entry,
            async first() {
              if (normalized.includes("FROM tag_ownership")) {
                return owned ? { tag_id: values[0], account_sub: values[1] } : null;
              }
              if (normalized.includes("FROM payment_events")) return null;
              if (normalized.includes("FROM payment_intents")) {
                if (options.intentExists === false) return null;
                if (normalized.includes("account_sub")) return { intent_id: values[0], account_sub: owned ? "user-1" : "fremd" };
                return {
                  intent_id: values[0],
                  status: "created",
                  tag_id: "2c8x1r",
                  tier: "comfort",
                  addon_id: null,
                  amount_cents: 1500,
                  config_version: 4,
                };
              }
              return null;
            },
            async all() {
              return { results: [] };
            },
            async run() {
              statements.push(entry);
              return { success: true };
            },
          };
        },
      };
    },
    async batch(batch: Array<{ statement?: Statement }>) {
      for (const entry of batch) if (entry.statement) statements.push(entry.statement);
      return [];
    },
  };

  const env: PaymentEnv & { statements: Statement[] } = {
    APP_DB: db as unknown as D1Database,
    ACCOUNT_API,
    TAG_CONFIG: {
      get: async (key: string) => (key === "price-tiers" ? priceTiers : key === "addons" ? addons : null),
    } as unknown as KVNamespace,
    PAYMENT_MODE: options.paymentMode ?? "simulated",
    now: () => NOW,
    randomId: () => "intent-1",
    statements,
  };
  return env;
}

function request(path: string, method = "POST", body?: unknown, token = "token"): Request {
  return new Request(`https://app.example.test${path}`, {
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearAccountSessionCache();
});

const sqlOf = (statements: Statement[]) => statements.map((entry) => entry.sql);

describe("priceFor", () => {
  it("liest Betrag und Laufzeit aus der Konfiguration", () => {
    expect(priceFor(priceTiers, "comfort")).toEqual({ amountCents: 1500, termMonths: 24, configVersion: 4 });
    expect(priceFor(priceTiers, "gold")).toBeNull();
  });
});

describe("POST /api/v1/tags/{tagId}/purchase", () => {
  it("friert Betrag und configVersion aus KV ein – ohne Preis vom Client", async () => {
    const env = fakeEnv();
    const response = await createPurchase(
      request("/api/v1/tags/2c8x1r/purchase", "POST", { product: "tier", tier: "comfort", amountCents: 1 }),
      env,
      "2c8x1r",
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { intentId: string; amountCents: number; provider: string };
    expect(body).toMatchObject({ intentId: "intent-1", amountCents: 1500, provider: "simulator" });

    const insert = env.statements.find((entry) => entry.sql.includes("INSERT INTO payment_intents"));
    expect(insert?.values).toContain(1500);
    expect(insert?.values).toContain(4);
    expect(insert?.values).not.toContain(1);
  });

  it("verweigert fremde TAGs und unbekannte Stufen", async () => {
    const foreign = await createPurchase(request("/x", "POST", { tier: "comfort" }), fakeEnv({ owned: false }), "2c8x1r");
    expect(foreign.status).toBe(404);

    const unknownTier = await createPurchase(request("/x", "POST", { tier: "gold" }), fakeEnv(), "2c8x1r");
    expect(unknownTier.status).toBe(400);
  });

  it("verweist bei manueller Freischaltung nicht auf den Simulator", async () => {
    const env = fakeEnv({ paymentMode: "manual" });
    const response = await createPurchase(request("/x", "POST", { tier: "comfort" }), env, "2c8x1r");
    const body = (await response.json()) as { provider: string; redirectUrl?: string };

    expect(body.provider).toBe("manual");
    expect(body.redirectUrl).toBeUndefined();
  });
});

describe("POST /api/v1/payments/simulate", () => {
  it("setzt bei Erfolg Entitlement und Status", async () => {
    const env = fakeEnv();
    const response = await simulatePayment(
      request("/api/v1/payments/simulate", "POST", { intentId: "intent-1", case: "succeeded" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "succeeded", outcome: "applied" });

    const sql = sqlOf(env.statements);
    expect(sql.some((entry) => entry.includes("INSERT INTO payment_events"))).toBe(true);
    expect(sql.some((entry) => entry.startsWith("UPDATE payment_intents"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_entitlements"))).toBe(true);
    expect(sql.some((entry) => entry.startsWith("UPDATE tag_routing"))).toBe(true);
  });

  it("legt bei Ablehnung kein Entitlement an", async () => {
    const env = fakeEnv();
    const response = await simulatePayment(
      request("/api/v1/payments/simulate", "POST", { intentId: "intent-1", case: "declined" }),
      env,
    );

    expect(response.status).toBe(200);
    expect(sqlOf(env.statements).some((entry) => entry.includes("tag_entitlements"))).toBe(false);
  });

  it("ist nur im Simulationsmodus erreichbar", async () => {
    const env = fakeEnv({ paymentMode: "manual" });
    const response = await simulatePayment(
      request("/api/v1/payments/simulate", "POST", { intentId: "intent-1", case: "succeeded" }),
      env,
    );

    expect(response.status).toBe(404);
    expect(env.statements).toHaveLength(0);
  });

  it("weist fremde Intents und ungültige Fälle ab", async () => {
    const foreign = await simulatePayment(
      request("/x", "POST", { intentId: "intent-1", case: "succeeded" }),
      fakeEnv({ owned: false }),
    );
    expect(foreign.status).toBe(404);

    const invalid = await simulatePayment(request("/x", "POST", { intentId: "intent-1", case: "quatsch" }), fakeEnv());
    expect(invalid.status).toBe(400);

    const unknown = await simulatePayment(
      request("/x", "POST", { intentId: "intent-1", case: "succeeded" }),
      fakeEnv({ intentExists: false }),
    );
    expect(unknown.status).toBe(404);
  });
});

describe("GET /api/v1/payments", () => {
  it("verlangt eine Sitzung und liefert eine Liste", async () => {
    const unauthorized = await listPayments(request("/api/v1/payments", "GET", undefined, ""), fakeEnv());
    expect(unauthorized.status).toBe(401);

    const response = await listPayments(request("/api/v1/payments", "GET"), fakeEnv());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [] });
  });
});

