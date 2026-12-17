import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accountScanFor,
  accountScansSnapshot,
  loadAccountScans,
  removeScanFromAccount,
  resetAccountScansForTests,
  saveScanToAccount,
} from "./accountScans";
import { resetSessionStoreForTests, setSession } from "../../session/session";

/**
 * Store der Merkliste: einmal je Token laden, optimistisch schreiben und bei
 * einem Fehler exakt auf den vorherigen Stand zurückrollen.
 */
const ITEM = { tagId: "aaaaaa", scanUrl: "https://s.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z" };

type Handler = (request: { url: string; method: string; body?: string }) => Response;

function stubFetch(handler: Handler) {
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

describe("Account-Merkliste (Client-Store)", () => {
  beforeEach(() => {
    resetAccountScansForTests();
    setSession({ token: "token-1" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetSessionStoreForTests();
    resetAccountScansForTests();
  });

  it("lädt einmal je Token und sortiert nach Aufnahmedatum", async () => {
    const calls = stubFetch(() =>
      Response.json({
        items: [
          { ...ITEM, tagId: "bbbbbb", addedAt: "2026-12-02T10:00:00.000Z" },
          ITEM,
        ],
      }),
    );

    await loadAccountScans("token-1");
    await loadAccountScans("token-1");

    expect(calls).toHaveLength(1);
    expect(accountScansSnapshot().status).toBe("ready");
    expect(accountScansSnapshot().items.map((item) => item.tagId)).toEqual(["bbbbbb", "aaaaaa"]);
  });

  it("speichert optimistisch und übernimmt die Antwort des Servers", async () => {
    const calls = stubFetch((request) => {
      if (request.method === "PUT") return Response.json({ ...ITEM, addedAt: "2026-11-30T10:00:00.000Z" });
      return Response.json({ items: [] });
    });
    await loadAccountScans("token-1");
    expect(accountScansSnapshot().items).toEqual([]);

    await saveScanToAccount(ITEM);

    const item = accountScanFor("aaaaaa");
    expect(item?.addedAt).toBe("2026-11-30T10:00:00.000Z");
    expect(accountScansSnapshot().pending).toEqual([]);
    expect(calls.at(-1)).toMatchObject({ method: "PUT", url: "/api/v1/me/tag-scans/aaaaaa" });
  });

  it("rollt einen fehlgeschlagenen Speichervorgang zurück", async () => {
    stubFetch(() => Response.json({ items: [] }));
    await loadAccountScans("token-1");
    expect(accountScansSnapshot().items).toEqual([]);

    stubFetch(() => Response.json({ error: { code: "invalid_scan_url", message: "Ungültig." } }, { status: 400 }));
    await expect(saveScanToAccount(ITEM)).rejects.toBeTruthy();

    expect(accountScansSnapshot().items).toEqual([]);
    expect(accountScansSnapshot().pending).toEqual([]);
    expect(accountScansSnapshot().error).toBe("Der TAG konnte nicht im Konto gespeichert werden.");
  });

  it("rollt ein fehlgeschlagenes Entfernen zurück", async () => {
    stubFetch(() => Response.json({ items: [ITEM] }));
    await loadAccountScans("token-1");

    stubFetch(() => Response.json({ error: { code: "server_error", message: "Fehler." } }, { status: 500 }));
    await expect(removeScanFromAccount("aaaaaa")).rejects.toBeTruthy();

    expect(accountScansSnapshot().items).toEqual([ITEM]);
    expect(accountScansSnapshot().error).toBe("Der TAG konnte nicht aus dem Konto entfernt werden.");
  });

  it("lädt bei einem neuen Token vollständig neu", async () => {
    stubFetch(() => Response.json({ items: [ITEM] }));
    await loadAccountScans("token-1");

    const calls = stubFetch(() => Response.json({ items: [] }));
    await loadAccountScans("token-2");

    expect(calls).toHaveLength(1);
    expect(accountScansSnapshot().token).toBe("token-2");
    expect(accountScansSnapshot().items).toEqual([]);
  });
});
