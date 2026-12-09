import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicTagView } from "../features/vault/types";
import type { TagRenderDocument } from "../rendering/types";
import {
  TagContentViewError,
  documentFromPublicTagView,
  loadElementItems,
  loadTagRenderDocument,
  parseTagRenderDocument,
} from "./tagContentView";

const DOCUMENT: TagRenderDocument = {
  schema: "myqr24.tag-content",
  tagId: "g3brcxowbb",
  revision: 3,
  view: { tag: { id: "g3brcxowbb", displayName: "Testtag", presentation: "standard" }, vault: { blocks: [] } },
  elements: [],
};

function stubFetch(response: Response | (() => Promise<Response>)) {
  const resolve = typeof response === "function" ? response : async () => response;
  const spy = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => resolve());
  vi.stubGlobal("fetch", spy);
  return spy;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tag content view service", () => {
  it("loads the document with elements and items enabled", async () => {
    const spy = stubFetch(jsonResponse(DOCUMENT));
    const document = await loadTagRenderDocument("G3BRCXOWBB");

    expect(document.tagId).toBe("g3brcxowbb");
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toBe("/api/v1/tags/g3brcxowbb/content?elements=true&items=true");
    expect(init?.credentials).toBe("include");
    expect(init?.method).toBe("GET");
  });

  it("passes viewAs through and rejects invalid TAG ids", async () => {
    const spy = stubFetch(jsonResponse(DOCUMENT));
    await loadTagRenderDocument("g3brcxowbb", { viewAs: "owner" });
    expect(String(spy.mock.calls[0][0])).toBe("/api/v1/tags/g3brcxowbb/content?elements=true&items=true&viewAs=owner");

    await expect(loadTagRenderDocument("../../etc")).rejects.toBeInstanceOf(TagContentViewError);
  });

  it("maps HTTP failures and invalid payloads to a typed error", async () => {
    stubFetch(jsonResponse({ error: "not_found" }, 404));
    await expect(loadTagRenderDocument("g3brcxowbb")).rejects.toThrow(/nicht verfügbar|nicht verfuegbar/);

    stubFetch(jsonResponse({ tagId: "g3brcxowbb" }));
    await expect(loadTagRenderDocument("g3brcxowbb")).rejects.toBeInstanceOf(TagContentViewError);

    stubFetch(async () => new Response("kein json", { status: 200 }));
    await expect(loadTagRenderDocument("g3brcxowbb")).rejects.toBeInstanceOf(TagContentViewError);
  });

  it("validates the document contract", () => {
    expect(parseTagRenderDocument(DOCUMENT)).toBe(DOCUMENT);
    expect(parseTagRenderDocument(null)).toBeNull();
    expect(parseTagRenderDocument([])).toBeNull();
    expect(parseTagRenderDocument({ view: {} })).toBeNull();
    expect(parseTagRenderDocument({ tagId: "ungueltig", view: {} })).toBeNull();
    expect(parseTagRenderDocument({ tagId: "g3brcxowbb", view: [] })).toBeNull();
  });

  it("reloads the items of a single element", async () => {
    const spy = stubFetch(jsonResponse({ elementId: "cel_a", items: [{ contentId: "11", type: "image", mediaUrl: "/api/v1/tags/g3brcxowbb/items/11/media" }] }));
    const result = await loadElementItems("g3brcxowbb", "cel_a");

    expect(result.elementId).toBe("cel_a");
    expect(result.items).toHaveLength(1);
    expect(String(spy.mock.calls[0][0])).toBe("/api/v1/tags/g3brcxowbb/elements/cel_a/items");

    await expect(loadElementItems("g3brcxowbb", "../../x")).rejects.toBeInstanceOf(TagContentViewError);
  });

  it("adapts fixture views onto the rendering contract", () => {
    const view: PublicTagView = {
      tag: { id: "trauung1", displayName: "Hochzeit", presentation: "wedding" },
      vault: { blocks: [{ type: "text", title: "Ablauf", paragraphs: ["15:00 Trauung"] }, { type: "divider" }] },
      enabledFeatures: ["vault"],
      theme: { colorMode: "dark" },
    };
    const document = documentFromPublicTagView(view, "TRAUUNG1");

    expect(document.tagId).toBe("trauung1");
    expect(document.schema).toBe("fixture");
    expect(document.view.vault.blocks).toHaveLength(2);
    expect(document.view.vault.blocks?.[0].elementId).toBe("fixture-0");
    expect(document.view.tag.presentation).toBe("wedding");
    expect(document.view.enabledFeatures).toEqual(["vault"]);
  });
});