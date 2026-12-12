import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountSessionCache, resolveAccountSession } from "../workers/account-session";
import { requireAccount, requireOwner, type AdminAuthEnv } from "../workers/admin/auth";

const ACCOUNT_API = "https://account.example.test";

function request(token?: string): Request {
  return new Request("https://app.example.test/api/v1/tags", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function sessionResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const validPayload = {
  status: "authenticated",
  expiresAt: "2027-01-01T00:00:00Z",
  region: "eu",
  user: { id: "user-1", email: "anna@example.com", region: "eu", roles: [] },
};

function fakeDb(ownership: Array<{ tag_id: string; account_sub: string }> = []) {
  const queries: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    queries,
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          queries.push({ sql, values });
          return {
            async first() {
              if (!sql.includes("FROM tag_ownership")) return null;
              const [tagId, sub] = values as [string, string];
              return ownership.find((row) => row.tag_id === tagId && row.account_sub === sub) ?? null;
            },
          };
        },
      };
    },
  };
  return db as unknown as D1Database & { queries: typeof queries };
}

function envWith(db: D1Database, accountApi: string | undefined = ACCOUNT_API): AdminAuthEnv {
  return { APP_DB: db, ...(accountApi ? { ACCOUNT_API: accountApi } : {}) };
}

function okayFetch(payload: unknown = validPayload) {
  return vi.fn(async () => sessionResponse(payload));
}

describe("account session resolution", () => {
  beforeEach(() => clearAccountSessionCache());
  afterEach(() => clearAccountSessionCache());

  it("gibt ohne Bearer-Token null zurück, ohne die account-app zu fragen", async () => {
    const fetchImpl = vi.fn();
    await expect(resolveAccountSession(request(), envWith(fakeDb()), fetchImpl)).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fragt ohne konfigurierte ACCOUNT_API niemanden (fail closed)", async () => {
    const fetchImpl = vi.fn();
    const envWithoutAccount: AdminAuthEnv = { APP_DB: fakeDb() };
    await expect(
      resolveAccountSession(request("token"), envWithoutAccount, fetchImpl),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("liest die Identität aus GET /api/v1/session", async () => {
    const fetchImpl = okayFetch();
    const identity = await resolveAccountSession(request("token"), envWith(fakeDb()), fetchImpl);

    expect(identity).toEqual({
      sub: "user-1",
      email: "anna@example.com",
      region: "eu",
      expiresAt: "2027-01-01T00:00:00Z",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe(`${ACCOUNT_API}/api/v1/session`);
    expect((call[1].headers as Record<string, string>).authorization).toBe("Bearer token");
  });

  it("merkt sich das Ergebnis 60 Sekunden und fragt danach erneut", async () => {
    const fetchImpl = okayFetch();
    const env = envWith(fakeDb());

    await resolveAccountSession(request("token"), env, fetchImpl);
    await resolveAccountSession(request("token"), env, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const realNow = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(realNow + 61_000);
    try {
      await resolveAccountSession(request("token"), env, fetchImpl);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });

  it("cached eine ungültige Sitzung kurz, aber keinen Serverfehler", async () => {
    const unauthorized = vi.fn(async () => sessionResponse({ error: { code: "unauthorized" } }, 401));
    const env = envWith(fakeDb());

    await resolveAccountSession(request("bad"), env, unauthorized);
    await resolveAccountSession(request("bad"), env, unauthorized);
    expect(unauthorized).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => sessionResponse({}, 503));
    await resolveAccountSession(request("other"), env, failing);
    await resolveAccountSession(request("other"), env, failing);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});

describe("admin authorization", () => {
  beforeEach(() => clearAccountSessionCache());
  afterEach(() => clearAccountSessionCache());

  it("verlangt eine Sitzung", async () => {
    const result = await requireAccount(request(), envWith(fakeDb()), vi.fn());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(401);
      expect(await result.response.json()).toEqual({
        error: { code: "unauthenticated", message: "Bitte melde dich an." },
      });
      expect(result.response.headers.get("cache-control")).toBe("no-store");
      expect(result.response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("liefert die Identität bei gültiger Sitzung", async () => {
    const result = await requireAccount(request("token"), envWith(fakeDb()), okayFetch());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.context.identity.sub).toBe("user-1");
  });

  it("prüft Besitz für jede Anfrage", async () => {
    const db = fakeDb([{ tag_id: "4f7k2m", account_sub: "user-1" }]);
    const fetchImpl = okayFetch();

    const owned = await requireOwner(request("token"), envWith(db), "4f7k2m", fetchImpl);
    expect(owned.ok).toBe(true);

    const foreign = await requireOwner(request("token"), envWith(db), "8b2k9p", fetchImpl);
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) {
      expect(foreign.response.status).toBe(404);
      expect(await foreign.response.text()).toBe("Not Found");
    }
    // Zwei Anfragen, zwei Besitzprüfungen – kein Zwischenspeicher im Worker.
    expect(db.queries).toHaveLength(2);
  });

  it("antwortet für ungültige TAG-IDs neutral, ohne Session oder Datenbank zu fragen", async () => {
    const db = fakeDb();
    const fetchImpl = vi.fn();
    const result = await requireOwner(request("token"), envWith(db), "UPPER", fetchImpl);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(db.queries).toHaveLength(0);
  });

  it("prüft die Sitzung vor dem Besitz", async () => {
    const db = fakeDb([{ tag_id: "4f7k2m", account_sub: "user-1" }]);
    const result = await requireOwner(request(), envWith(db), "4f7k2m", vi.fn());

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
    expect(db.queries).toHaveLength(0);
  });

  it("behandelt eine abgelaufene Sitzung wie keine Sitzung", async () => {
    const fetchImpl = vi.fn(async () => sessionResponse({ error: { code: "unauthorized" } }, 401));
    const result = await requireAccount(request("old"), envWith(fakeDb()), fetchImpl);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });
});

