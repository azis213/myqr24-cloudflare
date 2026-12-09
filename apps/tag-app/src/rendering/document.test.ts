import { describe, expect, it } from "vitest";
import { buildRenderElements, renderLayout, summarizeRenderDocument } from "./document";
import type { TagRenderDocument } from "./types";

function documentOf(overrides: Partial<TagRenderDocument> = {}): TagRenderDocument {
  return {
    schema: "myqr24.tag-content",
    tagId: "g3brcxowbb",
    revision: 9,
    view: {
      tag: { id: "g3brcxowbb", displayName: "Testtag", presentation: "public-page" },
      vault: {
        blocks: [
          { type: "hero", elementId: "cel_a", visibility: "public", title: "Start" },
          { type: "gallery", elementId: "cel_b", visibility: "shared", title: "Bilder", options: { name: "Block" } },
        ],
      },
      enabledFeatures: ["vault", "lost-found"],
      layout: { columns: 12 },
    },
    elements: [
      {
        id: "cel_b",
        type: "gallery",
        displayOrder: 5,
        displayMode: "all",
        visibility: "shared",
        payload: { options: { name: "Payload" }, slots: [{ accepts: ["image"], max: 4 }] },
        items: [{ contentId: "11", type: "image", title: "Foto", altText: "Alt", displayOrder: 0, createdAt: "2026-01-01T00:00:00Z", visibility: "shared", mediaUrl: "/api/v1/tags/g3brcxowbb/items/11/media" }],
      },
      {
        id: "cel_a",
        type: "hero",
        displayOrder: 1,
        displayMode: "all",
        visibility: "public",
        payload: {},
        items: [],
      },
      {
        id: "cel_priv",
        type: "text",
        displayOrder: 2,
        displayMode: "all",
        visibility: "private",
        payload: {},
        items: [],
      },
    ],
    ...overrides,
  };
}

describe("rendering document", () => {
  it("merges blocks with their element metadata and sorts by displayOrder", () => {
    const elements = buildRenderElements(documentOf());
    expect(elements.map((element) => element.elementId)).toEqual(["cel_a", "cel_b"]);
    expect(elements[1].elementType).toBe("gallery");
    expect(elements[1].blockType).toBe("gallery");
    expect(elements[1].displayMode).toBe("all");
    expect(elements[1].visibility).toBe("shared");
    expect(elements[1].items).toHaveLength(1);
    expect(elements[1].items[0].mediaUrl).toBe("/api/v1/tags/g3brcxowbb/items/11/media");
    // Block-Optionen gewinnen gegen die Payload-Optionen.
    expect(elements[1].options.name).toBe("Block");
    expect(elements[1].slots).toHaveLength(1);
  });

  it("never renders elements that the principal-filtered view does not contain", () => {
    const document = documentOf();
    const elements = buildRenderElements(document);
    expect(elements.some((element) => element.elementId === "cel_priv")).toBe(false);
    expect(summarizeRenderDocument(document, elements).hiddenElementCount).toBe(1);
  });

  it("keeps blocks without element metadata visible", () => {
    const document = documentOf();
    document.view.vault.blocks = [{ type: "divider", elementId: "cel_x", visibility: "public" }];
    const elements = buildRenderElements(document);
    expect(elements).toHaveLength(1);
    expect(elements[0].blockType).toBe("divider");
    expect(elements[0].elementType).toBe("divider");
    expect(elements[0].items).toEqual([]);
  });

  it("drops malformed items and keeps only known visibilities", () => {
    const document = documentOf();
    document.elements = [{
      id: "cel_b", type: "gallery", displayOrder: 1, displayMode: "all", visibility: "public",
      payload: {},
      items: [
        { contentId: 11 as unknown as string, type: "image", mediaUrl: "/api/x" },
        { contentId: "12", type: "video" as unknown as "image" },
        { contentId: "13", type: "document" },
      ],
    }];
    document.view.vault.blocks = [{ type: "gallery", elementId: "cel_b", visibility: "geheim" }];
    const elements = buildRenderElements(document);
    expect(elements[0].items.map((item) => item.contentId)).toEqual(["11", "13"]);
    expect(elements[0].visibility).toBe("public");
  });

  it("summarizes the document for the diagnostics panel", () => {
    const document = documentOf();
    const summary = summarizeRenderDocument(document);
    expect(summary.elementCount).toBe(2);
    expect(summary.itemCount).toBe(1);
    expect(summary.hiddenElementCount).toBe(1);
    expect(summary.elementTypes).toEqual(["hero", "gallery"]);
    expect(summary.displayName).toBe("Testtag");
    expect(summary.presentation).toBe("public-page");
    expect(summary.enabledFeatures).toEqual(["vault", "lost-found"]);
    expect(summary.revision).toBe(9);
    expect(summary.schema).toBe("myqr24.tag-content");
    expect(renderLayout(document)).toEqual({ columns: 12 });
  });
});