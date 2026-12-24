import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache } from "../workers/account-session";
import {
  createTag,
  planCreation,
  randomTagId,
  runtimeForType,
  validateTagInput,
  type CreateTagEnv,
} from "../workers/admin/create";

const ACCOUNT_API = "https://account.example.test";
const NOW = new Date("2026-12-12T12:00:00Z");

const featureConfig = {
  features: {
    event: { minTier: "standard", runtime: { free: { unit: "days", value: 30 } }, limits: {} },
    "lost-found": { minTier: "starter", runtime: { free: { unit: "days", value: 3 } }, limits: {} },
    "redirect": { minTier: "starter", runtime: { free: { unit: "days", value: 7 } }, limits: {} },
    "content": { minTier: "standard", runtime: { free: { unit: "days", value: 14 } }, limits: {} },
  },
};

interface Statement {
  sql: string;
  values: unknown[];
}

function fakeEnv(options: { slotBusy?: boolean; tagId?: string } = {}) {
  const statements: Statement[] = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = { sql, values };
          return {
            async first() {
              if (sql.includes("FROM tag_test_slots") && options.slotBusy) return { tag_id: "belegt" };
              return null;
            },
            async all() {
              return { results: [] };
            },
            async run() {
              statements.push(statement);
              return { success: true };
            },
            statement,
          };
        },
      };
    },
    async batch(batch: Array<{ statement?: Statement }>) {
      for (const entry of batch) if (entry.statement) statements.push(entry.statement);
      return [];
    },
  };
  const env: CreateTagEnv & { statements: Statement[] } = {
    APP_DB: db as unknown as D1Database,
    ACCOUNT_API,
    TAG_CONFIG: { get: async () => featureConfig } as unknown as KVNamespace,
    now: () => NOW,
    randomTagId: () => options.tagId ?? "abc123",
    statements,
  };
  return env;
}

function request(body: unknown, token = "token"): Request {
  return new Request("https://app.example.test/api/v1/tags", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

const sessionFetch = () =>
  vi.fn(async () =>
    new Response(JSON.stringify({ user: { id: "user-1", email: "anna@example.com", region: "eu" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

const eventBody = {
  tagType: "event",
  name: "Sylvester 2026",
  tier: "free",
  details: { date: "2026-12-31" },
};

beforeEach(() => {
  clearAccountSessionCache();
  vi.stubGlobal("fetch", sessionFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearAccountSessionCache();
});

describe("runtimeForType", () => {
  it("liest Mindeststufe und Free-Laufzeit", () => {
    expect(runtimeForType(featureConfig, "event")).toEqual({ minTier: "standard", freeDays: 30 });
    expect(runtimeForType(featureConfig, "lost-found")).toEqual({ minTier: "starter", freeDays: 3 });
  });

  it("gibt ohne Konfiguration null zurück, statt Zahlen zu erfinden", () => {
    expect(runtimeForType(null, "event")).toBeNull();
    expect(runtimeForType({ features: {} }, "event")).toBeNull();
    expect(runtimeForType({ features: { event: { minTier: "standard" } } }, "event")).toBeNull();
  });
});

describe("validateTagInput", () => {
  it("akzeptiert eine gültige Veranstaltung", () => {
    const result = validateTagInput(eventBody);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.tagType).toBe("event");
      expect(result.value.tier).toBe("free");
      expect(result.value.details.date).toBe("2026-12-31");
    }
  });

  it("meldet fehlende Pflichtfelder mit Feldnamen", () => {
    const noName = validateTagInput({ ...eventBody, name: "ab" });
    expect(noName.ok).toBe(false);
    if (!noName.ok) expect(noName.issue.field).toBe("name");

    const noDate = validateTagInput({ ...eventBody, details: {} });
    expect(noDate.ok).toBe(false);
    if (!noDate.ok) expect(noDate.issue.field).toBe("date");

    const badLink = validateTagInput({ tagType: "redirect", name: "Profil", details: { targetUrl: "http://x.test" } });
    expect(badLink.ok).toBe(false);
    if (!badLink.ok) expect(badLink.issue.field).toBe("targetUrl");

    const badPin = validateTagInput({ ...eventBody, ownerPin: "12" });
    expect(badPin.ok).toBe(false);
    if (!badPin.ok) expect(badPin.issue.field).toBe("ownerPin");
  });
});

describe("planCreation", () => {
  it("Free mit freiem Slot wird aktiv, mit belegtem Slot dormanten", () => {
    expect(planCreation({ tier: "free", freeDays: 30, slotBusy: false, now: NOW })).toEqual({
      status: "active",
      validUntil: "2027-01-11T12:00:00.000Z",
    });
    expect(planCreation({ tier: "free", freeDays: 30, slotBusy: true, now: NOW })).toEqual({ status: "dormant" });
  });

  it("bezahlte TAGs sind bis zur Zahlung Entwurf", () => {
    expect(planCreation({ tier: "comfort", freeDays: 30, slotBusy: false, now: NOW })).toEqual({ status: "draft" });
  });

  it("erzeugt sechs Zeichen aus dem erlaubten Alphabet", () => {
    const values = [0.1, 0.2, 0.3, 0.4, 0.5, 0.9];
    let index = 0;
    const id = randomTagId(() => values[index++] ?? 0);
    expect(id).toMatch(/^[0-9a-z]{6}$/);
    expect(randomTagId()).toMatch(/^[0-9a-z]{6}$/);
  });
});

describe("POST /api/v1/tags", () => {
  it("verlangt eine Sitzung", async () => {
    const env = fakeEnv();
    const response = await createTag(request(eventBody, ""), env);
    expect(response.status).toBe(401);
  });

  it("legt ein Free-TAG mit Laufzeit, Besitz, Ausgabe und Test-Slot an", async () => {
    const env = fakeEnv();
    const response = await createTag(request(eventBody), env);
    expect(response.status).toBe(201);

    const body = (await response.json()) as { tagId: string; status: string; validUntil?: string; region: string };
    expect(body.tagId).toBe("abc123");
    expect(body.status).toBe("active");
    expect(body.region).toBe("eu");
    expect(body.validUntil).toBe("2027-01-11T12:00:00.000Z");

    const sql = env.statements.map((statement) => statement.sql.replace(/\s+/g, " "));
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_routing"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_ownership"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_issuance"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_entitlements"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO tag_test_slots"))).toBe(true);

    const routing = env.statements.find((statement) => statement.sql.includes("INSERT INTO tag_routing"));
    // Region kommt aus dem Konto, Stufe aus dem Request, owner_sub aus der Session.
    expect(routing?.values).toEqual([
      "abc123",
      "active",
      "internal",
      null,
      "event",
      "eu",
      "Sylvester 2026",
      null,
      "user-1",
      "free",
      "/info/abc123",
      NOW.toISOString(),
    ]);
  });

  it("legt bei belegtem Test-Slot einen dormanten TAG ohne Anspruch an", async () => {
    const env = fakeEnv({ slotBusy: true });
    const response = await createTag(request(eventBody), env);
    const body = (await response.json()) as { status: string };

    expect(response.status).toBe(201);
    expect(body.status).toBe("dormant");
    expect(env.statements.some((statement) => statement.sql.includes("tag_entitlements"))).toBe(false);
    expect(env.statements.some((statement) => statement.sql.includes("tag_test_slots"))).toBe(false);
  });

  it("legt bezahlte TAGs als Entwurf an", async () => {
    const env = fakeEnv();
    const response = await createTag(request({ ...eventBody, tier: "comfort" }), env);
    const body = (await response.json()) as { status: string };

    expect(response.status).toBe(201);
    expect(body.status).toBe("draft");
    expect(env.statements.some((statement) => statement.sql.includes("tag_entitlements"))).toBe(false);
  });

  it("weist zu niedrige Stufen ab", async () => {
    const env = fakeEnv();
    const response = await createTag(request({ ...eventBody, tier: "starter" }), env);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "tier_too_low", message: "Diese Stufe passt nicht zu dieser TAG-Art.", field: "tier" },
    });
  });

  it("meldet Feldfehler vor dem Anlegen", async () => {
    const env = fakeEnv();
    const response = await createTag(request({ ...eventBody, name: "" }), env);
    expect(response.status).toBe(400);
    expect((await response.json()) as unknown).toMatchObject({ error: { field: "name" } });
    expect(env.statements).toHaveLength(0);
  });

  it("antwortet ohne KV-Konfiguration fail-closed", async () => {
    const env = { ...fakeEnv(), TAG_CONFIG: undefined };
    const response = await createTag(request(eventBody), env);
    expect(response.status).toBe(503);
    expect(env.statements).toHaveLength(0);
  });
});

