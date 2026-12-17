import { afterEach, describe, expect, it, vi } from "vitest";
import { addCollectionScan, fetchCollectionScans, removeCollectionScan } from "./collectionScans";

interface Recorded {
  url: string;
  method: string;
  body?: string;
}

function stubFetch(handler: (record: Recorded) => Response): Recorded[] {
  const calls: Recorded[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const record: Recorded = {
      url,
      method: init?.method ?? "GET",
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
    };
    calls.push(record);
    return handler(record);
  });
  return calls;
}

describe("Client der Sammlung", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("liest Einträge samt used/limit und verwirft Unvollständiges", async () => {
    stubFetch(() =>
      Response.json({
        items: [
          { id: "id-1", url: "https://example.com/a", addedAt: "2026-12-01T10:00:00.000Z" },
          { id: "id-2", url: "https://p.myqr24.com/t/aaaaaa", addedAt: "2026-12-02T10:00:00.000Z", tagId: "aaaaaa", reachable: false },
          { url: "ohne id" },
        ],
        used: 2,
        limit: 500,
      }),
    );
    const list = await fetchCollectionScans();
    expect(list.used).toBe(2);
    expect(list.limit).toBe(500);
    expect(list.items).toHaveLength(2);
    expect(list.items[1]).toEqual({
      id: "id-2",
      url: "https://p.myqr24.com/t/aaaaaa",
      addedAt: "2026-12-02T10:00:00.000Z",
      tagId: "aaaaaa",
      reachable: false,
    });
  });

  it("fügt per POST hinzu und meldet created", async () => {
    const calls = stubFetch(() =>
      Response.json({ id: "id-1", url: "https://example.com/a", addedAt: "2026-12-01T10:00:00.000Z", created: true }),
    );
    const saved = await addCollectionScan({ url: "https://example.com/a" });
    expect(saved.created).toBe(true);
    expect(calls[0]).toMatchObject({ url: "/api/v1/me/collections/scans", method: "POST" });
    expect(JSON.parse(calls[0]!.body!)).toEqual({ url: "https://example.com/a" });
  });

  it("entfernt über DELETE mit kodierter ID", async () => {
    const calls = stubFetch(() => Response.json({ id: "id-1", removed: true }));
    await removeCollectionScan("id-1");
    expect(calls[0]).toMatchObject({ url: "/api/v1/me/collections/scans/id-1", method: "DELETE" });
  });

  it("meldet Serverfehler mit Code", async () => {
    stubFetch(() =>
      Response.json({ error: { code: "limit_reached", message: "Die Sammlung ist voll." } }, { status: 409 }),
    );
    await expect(addCollectionScan({ url: "https://example.com" })).rejects.toMatchObject({
      code: "limit_reached",
      status: 409,
    });
  });
});
