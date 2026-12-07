// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveViewPanel } from "./LiveViewPanel";

const storedV2 = {
  schema: "myqr24-tag-content-v2",
  tagId: "abc123",
  revision: 4,
  view: {
    tag: { id: "abc123", displayName: "Mein TAG", presentation: "gallery" },
    vault: {
      blocks: [
        {
          type: "gallery",
          elementId: "cel_gallery",
          visibility: "public",
          items: { mode: "dynamic" },
          placement: { span: { mobile: 12, tablet: 12, desktop: 12 }, order: { mobile: 10, tablet: 10, desktop: 10 } },
          content: { paragraphs: [{ heading: 2, runs: [{ text: "Bilder" }] }] },
          actions: {
            upload: { enabled: true, principals: ["scanner", "guest", "owner"], acceptedTypes: ["image"], maxFileSizeMb: 10 },
            delete: { enabled: true, principals: ["scanner", "guest", "owner"] },
          },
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
      items: [
        {
          contentId: "7",
          type: "image",
          altText: "Echtes Bild",
          mediaUrl: "/api/v1/tags/abc123/items/7/media",
        },
      ],
    },
  ],
};

const ok = (document: unknown = storedV2) =>
  new Response(
    JSON.stringify({
      environment: "local",
      etag: '"v1"',
      media: { available: true, requiresPin: false, mode: "public" },
      document,
    }),
    {
    status: 200,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LiveViewPanel", () => {
  it("lädt beim Öffnen und rendert das veröffentlichte TAG", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<LiveViewPanel tagId="abc123" environment="local" active />);

    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".live-meta")?.textContent).toContain("v2 (heute gespeichert)");
    expect(container.querySelector(".live-meta")?.textContent).toContain("Revision 4");
    expect(container.querySelector(".live-meta")?.textContent).toContain("1 Blöcke");
    expect(container.querySelector(".live-meta")?.textContent).toContain("1 Items");
    // Bild läuft über den Proxy, nicht direkt zur API.
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/__tag-content/media?environment=local&tagId=abc123&contentId=7",
    );
    expect(container.textContent).toContain("Bilder");
  });

  it("lädt nicht, solange der Tab nicht aktiv ist", () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    render(<LiveViewPanel tagId="abc123" environment="local" active={false} />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("zeigt eine verständliche Meldung, wenn nichts veröffentlicht ist", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Not Found" }), { status: 404 })));
    const { container } = render(<LiveViewPanel tagId="abc123" environment="local" active />);

    await waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("kein Content veröffentlicht");
    expect(container.querySelector(".tcv")).toBeNull();
  });

  it("lädt bei Rollenwechsel neu", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const { container, getByLabelText } = render(<LiveViewPanel tagId="abc123" environment="local" active />);

    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());
    fireEvent.change(getByLabelText("Live-Rolle"), { target: { value: "guest" } });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const lastBody = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(lastBody.viewAs).toBe("guest");
    // Medien hängen an der Session, nicht an der Rolle – der alte Rollen-Hinweis ist weg.
    expect(container.textContent).not.toContain("Bilder sind serverseitig an eine öffentliche Sitzung gebunden");
  });

  it("fordert ohne TAG-ID nicht an", () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<LiveViewPanel tagId="  " environment="local" active />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Base36-TAG-ID im Feld oben eintragen");
  });

  it("lädt eine Datei über den Proxy hoch und aktualisiert die Ansicht", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/__tag-content/upload")) {
        return new Response(JSON.stringify({ contentId: "42", status: "uploaded" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }
      return ok();
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, getByRole } = render(<LiveViewPanel tagId="abc123" environment="local" active />);
    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());

    fireEvent.click(getByRole("button", { name: "Bilder hinzufügen" }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    const file = new File([new Uint8Array([0xff, 0xd8])], "foto.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/__tag-content/upload"))).toBe(true),
    );
    const uploadCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/__tag-content/upload"));
    const uploadInit = (uploadCall?.[1] ?? {}) as RequestInit & { headers: Record<string, string> };
    expect(uploadInit.method).toBe("POST");
    expect(uploadInit.headers["x-file-name"]).toBe("foto.jpg");

    await waitFor(() => expect(container.textContent).toContain("Hochgeladen – Ansicht aktualisiert."));
  });

  it("weist falsche Dateitypen vor dem Upload ab", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok());
    vi.stubGlobal("fetch", fetchMock);
    const { container, getByRole } = render(<LiveViewPanel tagId="abc123" environment="local" active />);
    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());

    fireEvent.click(getByRole("button", { name: "Bilder hinzufügen" }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], "notiz.docx", { type: "text/plain" })] } });

    await waitFor(() => expect(container.querySelector('[role="alert"]')?.textContent ?? "").toContain("Dateityp passt nicht"));
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/__tag-content/upload"))).toBe(false);
  });
});

describe("LiveViewPanel – PIN-Session", () => {
  const pinRequired = (document: unknown = storedV2) =>
    new Response(
      JSON.stringify({
        environment: "local",
        media: { available: false, requiresPin: true, mode: "pin_required" },
        document,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  it("bietet bei PIN-Schutz ein PIN-Feld und verbindet die Sitzung", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/__tag-content/session")) {
        return new Response(JSON.stringify({ ok: true, mode: "pin" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return pinRequired();
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, getByLabelText, getByRole } = render(<LiveViewPanel tagId="abc123" environment="local" active />);
    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());
    expect(container.textContent).toContain("nur mit PIN lesbar");

    fireEvent.change(getByLabelText("TAG-PIN"), { target: { value: "1234" } });
    fireEvent.click(getByRole("button", { name: "Verbinden" }));

    await waitFor(() => expect(container.textContent).toContain("PIN akzeptiert"));
    const sessionCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/__tag-content/session"));
    const init = (sessionCall?.[1] ?? {}) as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ pin: "1234" });
    // Nach dem Verbinden wird die Ansicht neu geladen (Dokumente jetzt lesbar).
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/__tag-content/view"))).toHaveLength(2),
    );
  });

  it("meldet einen abgelehnten PIN im Panel", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/__tag-content/session")) {
        return new Response(JSON.stringify({ error: "invalid_pin" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return pinRequired();
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, getByLabelText, getByRole } = render(<LiveViewPanel tagId="abc123" environment="local" active />);
    await waitFor(() => expect(container.querySelector(".tcv")).not.toBeNull());
    fireEvent.change(getByLabelText("TAG-PIN"), { target: { value: "0000" } });
    fireEvent.click(getByRole("button", { name: "Verbinden" }));

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent ?? "").toContain("PIN wurde abgelehnt"),
    );
  });
});
