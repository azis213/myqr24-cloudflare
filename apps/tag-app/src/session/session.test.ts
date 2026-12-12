import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSession,
  getSession,
  getValidSession,
  isExpired,
  resetSessionStoreForTests,
  sessionSnapshot,
  sessionToken,
  setSession,
  subscribeSession,
} from "./session";

const valid = {
  token: "v1.payload.signature",
  sub: "user-1",
  email: "anna@example.com",
  region: "eu",
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

describe("session store", () => {
  beforeEach(() => {
    resetSessionStoreForTests();
  });

  it("setzt, liest und löscht eine Sitzung", () => {
    expect(getSession()).toBeNull();

    setSession(valid);
    expect(getSession()).toEqual(valid);
    expect(sessionSnapshot()).toEqual(valid);
    expect(sessionToken()).toBe(valid.token);

    clearSession();
    expect(getSession()).toBeNull();
    expect(sessionToken()).toBeNull();
  });

  it("ignoriert Einträge ohne Token", () => {
    setSession({ token: "" });
    expect(getSession()).toBeNull();
  });

  it("erkennt abgelaufene Sitzungen, blockt aber nicht ohne Ablaufdatum", () => {
    const past = { ...valid, expiresAt: new Date(Date.now() - 1000).toISOString() };
    expect(isExpired(past)).toBe(true);
    expect(isExpired(valid)).toBe(false);
    expect(isExpired({ token: "x" })).toBe(false);

    setSession(past);
    expect(getSession()).not.toBeNull();
    expect(getValidSession()).toBeNull();
    expect(sessionToken()).toBeNull();
  });

  it("benachrichtigt Abonnenten und meldet sich wieder ab", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSession(listener);

    setSession(valid);
    expect(listener).toHaveBeenCalledTimes(1);

    clearSession();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    setSession(valid);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("übersteht kaputtes JSON im Speicher", () => {
    const store = new Map<string, string>();
    const fakeWindow = {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    };
    vi.stubGlobal("window", fakeWindow);
    store.set("myqr24.session", "{kaputt");

    try {
      resetSessionStoreForTests();
      expect(getSession()).toBeNull();
      expect(store.has("myqr24.session")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
