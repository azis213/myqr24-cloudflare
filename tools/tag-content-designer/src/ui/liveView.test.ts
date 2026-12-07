import { describe, expect, it, vi } from "vitest";
import {
  connectSession,
  deleteItem,
  disconnectSession,
  loadLiveView,
  mediaProxyUrl,
  uploadItem,
} from "./liveView";

const storedV2 = {
  schema: "myqr24-tag-content-v2",
  tagId: "abc123",
  revision: 4,
  view: {
    tag: { id: "abc123", displayName: "Mein TAG", presentation: "standard" },
    vault: {
      blocks: [
        {
          type: "gallery",
          elementId: "cel_gallery",
          visibility: "public",
          items: { mode: "dynamic" },
          placement: { span: { mobile: 12, tablet: 12, desktop: 12 }, order: { mobile: 10, tablet: 10, desktop: 10 } },
        },
      ],
    },
    enabledFeatures: ["vault"],
  },
  elements: [
    {
      id: "cel_gallery",
      type: "gallery",
      displayMode: "all",
      items: [{ contentId: "7", type: "image", mediaUrl: "/api/v1/tags/abc123/items/7/media" }],
    },
  ],
};

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

describe("mediaProxyUrl", () => {
  it("macht aus der Lese-Route einen Proxy-Pfad", () => {
    expect(mediaProxyUrl("local", "abc123", "/api/v1/tags/abc123/items/42/media")).toBe(
      "/__tag-content/media?environment=local&tagId=abc123&contentId=42",
    );
  });

  it("verwirft fremde URLs", () => {
    expect(mediaProxyUrl("local", "abc123", "https://cdn.example/x.jpg")).toBeUndefined();
    expect(mediaProxyUrl("local", "abc123", "/api/v1/tags/abc123/items/0/media")).toBeUndefined();
  });
});

describe("uploadItem und deleteItem", () => {
  it("sendet den Rohkörper mit Dateiname an den Proxy", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ contentId: "42", status: "uploaded" }, { status: 201 }));
    const file = new File([new Uint8Array([0xff, 0xd8])], "foto.jpg", { type: "image/jpeg" });

    await uploadItem({
      environment: "local",
      tagId: "abc123",
      elementId: "cel_gallery",
      file,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toContain("/__tag-content/upload?");
    expect(url).toContain("elementId=cel_gallery");
    expect(init.method).toBe("POST");
    expect(init.headers["x-file-name"]).toBe("foto.jpg");
    expect(init.headers["content-type"]).toBe("image/jpeg");
    expect(init.body).toBe(file);
  });

  it("übersetzt Upload-Fehler in Klartext", async () => {
    const tooLarge = vi.fn(async () => jsonResponse({ error: "zu groß" }, { status: 413 }));
    await expect(
      uploadItem({
        environment: "local",
        tagId: "abc123",
        elementId: "cel_gallery",
        file: new File([new Uint8Array([1])], "foto.jpg", { type: "image/jpeg" }),
        fetchImpl: tooLarge as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/zu groß/u);

    const full = vi.fn(async () => jsonResponse({ error: "Element nimmt höchstens 3 Items auf." }, { status: 409 }));
    await expect(
      uploadItem({
        environment: "local",
        tagId: "abc123",
        elementId: "cel_gallery",
        file: new File([new Uint8Array([1])], "foto.jpg", { type: "image/jpeg" }),
        fetchImpl: full as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/höchstens 3 Items/u);
  });

  it("löscht per DELETE und meldet Fehler", async () => {
    const ok = vi.fn(async () => jsonResponse({ status: "deleted" }));
    await deleteItem({
      environment: "local",
      tagId: "abc123",
      contentId: "42",
      fetchImpl: ok as unknown as typeof fetch,
    });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/__tag-content/item?");
    expect(init.method).toBe("DELETE");

    const denied = vi.fn(async () => jsonResponse({ error: "Not Found" }, { status: 404 }));
    await expect(
      deleteItem({ environment: "local", tagId: "abc123", contentId: "42", fetchImpl: denied as unknown as typeof fetch }),
    ).rejects.toThrow(/Not Found/u);
  });
});

describe("loadLiveView", () => {

  it("lädt, wandelt und meldet Kennzahlen", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ environment: "local", etag: '"abc"', document: storedV2 }));

    const result = await loadLiveView({
      environment: "local",
      tagId: "abc123",
      role: "scanner",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 1000,
    });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/__tag-content/view");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ environment: "local", tagId: "abc123", viewAs: "scanner" });

    expect(result.meta).toMatchObject({
      environment: "local",
      tagId: "abc123",
      role: "scanner",
      source: "v2",
      revision: 4,
      etag: '"abc"',
      blockCount: 1,
      itemCount: 1,
      durationMs: 0,
    });
    expect(result.meta.bytes).toBeGreaterThan(0);
    // Medien laufen über den Proxy, nie direkt zur API.
    expect(result.items.cel_gallery?.[0]?.url).toBe(
      "/__tag-content/media?environment=local&tagId=abc123&contentId=7",
    );
    expect(result.document.tag?.displayName).toBe("Mein TAG");
  });

  it("übersetzt 404 in eine verständliche Meldung", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "Not Found" }, { status: 404 }));
    await expect(
      loadLiveView({ environment: "local", tagId: "abc123", role: "scanner", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow(/kein Content veröffentlicht/u);
  });

  it("reicht Serverfehler mit Meldung durch", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: "Lesezugriff für local ist nicht konfiguriert." }, { status: 503 }),
    );
    await expect(
      loadLiveView({ environment: "local", tagId: "abc123", role: "scanner", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow(/nicht konfiguriert/u);
  });

  it("meldet unbekannte Schemata als Fehler", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ document: { schema: "myqr24-tag-content-v9" } }));
    await expect(
      loadLiveView({ environment: "local", tagId: "abc123", role: "scanner", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow(/Unbekanntes Content-Schema/u);
  });
});

describe("PIN-Session und Medien-Lage", () => {
  it("übernimmt die Medien-Lage aus der Lese-Antwort", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        environment: "local",
        media: { available: false, requiresPin: true, mode: "pin_required" },
        document: storedV2,
      }),
    );
    const result = await loadLiveView({
      environment: "local",
      tagId: "abc123",
      role: "owner",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.meta.media).toEqual({ available: false, requiresPin: true, mode: "pin_required" });
  });

  it("fällt ohne Medien-Feld auf unbekannt zurück", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ document: storedV2 }));
    const result = await loadLiveView({
      environment: "local",
      tagId: "abc123",
      role: "scanner",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.meta.media).toEqual({ available: false, requiresPin: false, mode: "unknown" });
  });

  it("leitet fehlende Medien-URLs aus der Content-ID ab", async () => {
    const withoutUrl = {
      ...storedV2,
      elements: [
        {
          id: "cel_docs",
          type: "documents",
          displayMode: "all",
          items: [{ contentId: "11", type: "document", filename: "bericht.pdf" }],
        },
      ],
    };
    const fetchImpl = vi.fn(async () => jsonResponse({ document: withoutUrl }));
    const result = await loadLiveView({
      environment: "local",
      tagId: "abc123",
      role: "owner",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.items.cel_docs?.[0]).toMatchObject({
      id: "11",
      kind: "document",
      title: "bericht.pdf",
      url: "/__tag-content/media?environment=local&tagId=abc123&contentId=11",
    });
  });

  it("schickt den PIN nur im Body an die Session-Route", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true, mode: "pin", revision: 5 }));
    const media = await connectSession({
      environment: "local",
      tagId: "abc123",
      pin: "1234",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(media).toEqual({ available: true, requiresPin: false, mode: "pin" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/__tag-content/session?environment=local&tagId=abc123");
    expect(String(url)).not.toContain("1234");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ pin: "1234" });
  });

  it("übersetzt abgelehnten PIN und beendet die Sitzung per DELETE", async () => {
    const denied = vi.fn(async () => jsonResponse({ error: "invalid_pin" }, { status: 401 }));
    await expect(
      connectSession({
        environment: "local",
        tagId: "abc123",
        pin: "0000",
        fetchImpl: denied as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/PIN wurde abgelehnt/u);

    const okFetch = vi.fn(async () => jsonResponse({ ok: true, mode: "none" }));
    await disconnectSession({ environment: "local", tagId: "abc123", fetchImpl: okFetch as unknown as typeof fetch });
    const [url, init] = okFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/__tag-content/session?");
    expect(init.method).toBe("DELETE");
  });
});
