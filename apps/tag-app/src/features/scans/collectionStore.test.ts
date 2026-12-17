import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCollectionEntry,
  collectionSnapshot,
  loadCollection,
  removeCollectionEntry,
  resetCollectionStoreForTests,
} from "./collectionStore";
import { resetSessionStoreForTests, setSession } from "../../session/session";

/**
 * Store der Sammlung: einmal je Token laden, Hinzufügen mit Serverantwort,
 * Entfernen optimistisch mit Rückrollung.
 */
const ENTRY = { id: "id-1", url: "https://example.com/a", addedAt: "2026-12-01T10:00:00.000Z" };

function stubFetch(handler: (request: { url: string; method: string; body?: string }) => Response) {
  const calls: { url: string; method: string; body?: string }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const call = {
      url,
      method: init?.method ?? "GET",
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
    };
    calls.push(call);
    return handler(call);
  });
  return calls;
}

describe("Sammlung (Client-Store)", () => {
  beforeEach(() => {
    resetCollectionStoreForTests();
    setSession({ token: "token-1" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetSessionStoreForTests();
    resetCollectionStoreForTests();
  });

  it("lädt einmal je Token und sortiert nach Aufnahmezeitpunkt", async () => {
    const calls = stubFetch(() =>
      Response.json({
        items: [ENTRY, { ...ENTRY, id: "id-2", url: "https://example.com/b", addedAt: "2026-12-05T10:00:00.000Z" }],
        used: 2,
        limit: 500,
      }),
    );

    await loadCollection("token-1");
    await loadCollection("token-1");

    expect(calls).toHaveLength(1);
    expect(collectionSnapshot().status).toBe("ready");
    expect(collectionSnapshot().items.map((item) => item.id)).toEqual(["id-2", "id-1"]);
    expect(collectionSnapshot().limit).toBe(500);
  });

  it("speichert nach Serverantwort und hält used aktuell", async () => {
    stubFetch((request) => {
      if (request.method === "POST") return Response.json({ ...ENTRY, created: true });
      return Response.json({ items: [], used: 0, limit: 500 });
    });
    await loadCollection("token-1");

    await addCollectionEntry({ url: ENTRY.url });

    expect(collectionSnapshot().items).toEqual([ENTRY]);
    expect(collectionSnapshot().used).toBe(1);
    expect(collectionSnapshot().pending).toEqual([]);
  });

  it("rollt ein fehlgeschlagenes Hinzufügen zurück und behält den Fehler beim Aufrufer", async () => {
    stubFetch((request) =>
      request.method === "POST"
        ? Response.json({ error: { code: "limit_reached", message: "voll" } }, { status: 409 })
        : Response.json({ items: [], used: 0, limit: 500 }),
    );
    await loadCollection("token-1");

    await expect(addCollectionEntry({ url: ENTRY.url })).rejects.toBeTruthy();
    expect(collectionSnapshot().items).toEqual([]);
    expect(collectionSnapshot().pending).toEqual([]);
  });

  it("entfernt optimistisch und rollt bei einem Fehler zurück", async () => {
    stubFetch((request) =>
      request.method === "DELETE"
        ? Response.json({ error: { code: "server_error", message: "Fehler." } }, { status: 500 })
        : Response.json({ items: [ENTRY], used: 1, limit: 500 }),
    );
    await loadCollection("token-1");

    await expect(removeCollectionEntry("id-1")).rejects.toBeTruthy();
    expect(collectionSnapshot().items).toEqual([ENTRY]);
    expect(collectionSnapshot().used).toBe(1);
    expect(collectionSnapshot().pending).toEqual([]);
  });

  it("entfernt erfolgreich und lädt bei neuem Token vollständig neu", async () => {
    stubFetch((request) =>
      request.method === "DELETE"
        ? Response.json({ id: "id-1", removed: true })
        : Response.json({ items: [ENTRY], used: 1, limit: 500 }),
    );
    await loadCollection("token-1");
    await removeCollectionEntry("id-1");
    expect(collectionSnapshot().items).toEqual([]);

    const calls = stubFetch(() => Response.json({ items: [], used: 0, limit: 500 }));
    await loadCollection("token-2");
    expect(calls).toHaveLength(1);
    expect(collectionSnapshot().token).toBe("token-2");
  });
});
