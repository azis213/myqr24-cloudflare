import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTagScans, removeTagScan, saveTagScan } from "./tagScans";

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

describe("Client der Account-Merkliste", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("liest die Liste und verwirft unvollständige Einträge", async () => {
    stubFetch(() =>
      Response.json({
        items: [
          { tagId: "aaaaaa", scanUrl: "https://s.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z" },
          { tagId: "bbbbbb" },
        ],
      }),
    );
    const items = await fetchTagScans();
    expect(items).toEqual([
      { tagId: "aaaaaa", scanUrl: "https://s.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z" },
    ]);
  });

  it("speichert über PUT mit Scan-URL und erstem Datum", async () => {
    const calls = stubFetch(() =>
      Response.json({
        tagId: "aaaaaa",
        scanUrl: "https://s.myqr24.com/t/aaaaaa",
        addedAt: "2026-12-01T10:00:00.000Z",
        created: true,
      }),
    );
    const saved = await saveTagScan({
      tagId: "aaaaaa",
      scanUrl: "https://s.myqr24.com/t/aaaaaa",
      addedAt: "2026-12-01T10:00:00.000Z",
    });

    expect(saved.addedAt).toBe("2026-12-01T10:00:00.000Z");
    expect(calls[0]).toMatchObject({ url: "/api/v1/me/tag-scans/aaaaaa", method: "PUT" });
    expect(JSON.parse(calls[0]!.body!)).toEqual({
      scanUrl: "https://s.myqr24.com/t/aaaaaa",
      addedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("entfernt über DELETE", async () => {
    const calls = stubFetch(() => Response.json({ tagId: "aaaaaa", removed: true }));
    await removeTagScan("aaaaaa");
    expect(calls[0]).toMatchObject({ url: "/api/v1/me/tag-scans/aaaaaa", method: "DELETE" });
  });

  it("meldet Serverfehler mit Code", async () => {
    stubFetch(() =>
      Response.json({ error: { code: "limit_reached", message: "Die Merkliste ist voll." } }, { status: 409 }),
    );
    await expect(
      saveTagScan({ tagId: "aaaaaa", scanUrl: "https://s.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "limit_reached", status: 409 });
  });
});
