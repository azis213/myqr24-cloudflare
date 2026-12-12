import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyFields } from "./artFields";
import { clearAllDrafts, clearDraft, draftKey, loadDraft, saveDraft } from "./draft";

function fakeStorage(): Storage {
  const store = new Map<string, string>();
  const api = {
    get length() {
      return store.size;
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    store,
  };
  return api as unknown as Storage & { store: Map<string, string> };
}

let storage = fakeStorage();

beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal("window", { localStorage: storage });
});

describe("draft", () => {
  it("speichert und lädt einen Entwurf je Art", () => {
    const fields = { ...emptyFields(), name: "Koffer Felix" };
    saveDraft({ art: "lost-found", fields, tier: "free", updatedAt: Date.now() });

    const loaded = loadDraft("lost-found");
    expect(loaded?.fields.name).toBe("Koffer Felix");
    expect(loaded?.tier).toBe("free");
    // Eine andere Art hat keinen Entwurf.
    expect(loadDraft("event")).toBeNull();
  });

  it("verwirft Entwürfe nach sieben Tagen", () => {
    const now = Date.now();
    saveDraft({ art: "event", fields: emptyFields(), tier: "comfort", updatedAt: now });

    expect(loadDraft("event", now + 6 * 86_400_000)).not.toBeNull();
    expect(loadDraft("event", now + 8 * 86_400_000)).toBeNull();
    expect(storage.store.has(draftKey("event"))).toBe(false);
  });

  it("räumt kaputtes JSON auf", () => {
    storage.setItem(draftKey("content-vault"), "{kaputt");
    expect(loadDraft("content-vault")).toBeNull();
    expect(storage.store.has(draftKey("content-vault"))).toBe(false);
  });

  it("löscht einzeln und komplett", () => {
    saveDraft({ art: "event", fields: emptyFields(), tier: "free", updatedAt: Date.now() });
    saveDraft({ art: "dynamic-link", fields: emptyFields(), tier: "starter", updatedAt: Date.now() });

    clearDraft("event");
    expect(loadDraft("event")).toBeNull();
    expect(loadDraft("dynamic-link")).not.toBeNull();

    clearAllDrafts();
    expect(loadDraft("dynamic-link")).toBeNull();
  });
});
