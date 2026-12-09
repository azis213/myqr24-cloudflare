import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TagContentRenderer } from "./TagContentRenderer";
import { TagElementRenderer } from "./TagElementRenderer";
import { buildRenderElements, summarizeRenderDocument } from "./document";
import type { TagRenderDocument, TagRenderElement } from "./types";

function documentOf(): TagRenderDocument {
  return {
    schema: "myqr24.tag-content",
    tagId: "g3brcxowbb",
    revision: 7,
    view: {
      tag: { id: "g3brcxowbb", displayName: "Testtag", presentation: "public-page" },
      vault: {
        blocks: [
          { type: "hero", elementId: "cel_hero", visibility: "public", title: "Testtag", content: { paragraphs: [{ heading: 1, runs: [{ text: "Willkommen" }] }] } },
          { type: "text", elementId: "cel_text", visibility: "public", title: "Info", paragraphs: ["Klartext-Absatz"] },
          { type: "gallery", elementId: "cel_gallery", visibility: "public", title: "Galerie", images: [], slots: [{ accepts: ["image"], max: 4 }] },
          { type: "documents", elementId: "cel_docs", visibility: "public", title: "Dokumente", documents: [], slots: [{ accepts: ["document"], max: 2 }] },
          { type: "divider", elementId: "cel_divider", visibility: "public" },
          { type: "notice", elementId: "cel_notice", visibility: "public", title: "Hinweisblock", text: "Bitte beachten" },
          { type: "maintenance", elementId: "cel_service", visibility: "public" },
          { type: "zukunft-block", elementId: "cel_future", visibility: "public", title: "Nicht anzeigen" },
        ],
      },
      enabledFeatures: ["vault", "lost-found"],
      theme: { colors: { accent: "#112233" } },
      layout: { columns: 12, gap: "md", responsive: { preferredColumns: { mobile: 1, tablet: 2, desktop: 2 } } },
    },
    elements: [
      { id: "cel_hero", type: "hero", displayOrder: 0, displayMode: "all", visibility: "public", payload: {}, items: [] },
      { id: "cel_text", type: "text", displayOrder: 1, displayMode: "all", visibility: "public", payload: {}, items: [] },
      {
        id: "cel_gallery", type: "gallery", displayOrder: 2, displayMode: "all", visibility: "public", payload: {},
        items: [{ contentId: "11", type: "image", title: "Foto vom Tag", altText: "Foto", displayOrder: 0, createdAt: "2026-02-01T10:00:00Z", visibility: "public", mediaUrl: "/api/v1/tags/g3brcxowbb/items/11/media" }],
      },
      { id: "cel_docs", type: "documents", displayOrder: 3, displayMode: "all", visibility: "public", payload: {}, items: [] },
      { id: "cel_divider", type: "divider", displayOrder: 4, displayMode: "all", visibility: "public", payload: {}, items: [] },
      { id: "cel_notice", type: "notice", displayOrder: 5, displayMode: "all", visibility: "public", payload: { options: { urgency: "hoch" } }, items: [] },
      { id: "cel_service", type: "maintenance-history", displayOrder: 6, displayMode: "all", visibility: "public", payload: {}, items: [] },
      { id: "cel_future", type: "zukunft-block", displayOrder: 7, displayMode: "all", visibility: "public", payload: {}, items: [] },
    ],
  };
}

const render = (document: TagRenderDocument) => renderToStaticMarkup(<TagContentRenderer document={document} />);

function elementOf(overrides: Partial<TagRenderElement>): TagRenderElement {
  return {
    elementId: "cel_test",
    elementType: "text",
    blockType: "text",
    displayMode: "all",
    visibility: "public",
    displayOrder: 0,
    slots: [],
    options: {},
    items: [],
    images: [],
    documents: [],
    maintenance: [],
    ...overrides,
  };
}

describe("tag content rendering", () => {
  it("renders the panel, every known element and the feature bar", () => {
    const markup = render(documentOf());
    expect(markup).toContain("G3BRCXOWBB");
    expect(markup).toContain("Willkommen");
    expect(markup).toContain("Klartext-Absatz");
    expect(markup).toContain("Galerie");
    expect(markup).toContain("src=\"/api/v1/tags/g3brcxowbb/items/11/media\"");
    expect(markup).toContain("Foto vom Tag");
    expect(markup).toContain("Noch keine Dokumente");
    expect(markup).toContain("Hinweisblock");
    expect(markup).toContain("Bitte beachten");
    expect(markup).toContain("Wartungseintr");
    expect(markup).toContain("Fund melden");
    expect(markup).toContain("block-divider");
    expect(markup).toContain("data-urgency=\"hoch\"");
    expect(markup).toContain("Öffentliche Ansicht");
  });

  it("skips element types that have no renderer", () => {
    const markup = render(documentOf());
    expect(markup).not.toContain("Nicht anzeigen");
    const renderers = buildRenderElements(documentOf());
    expect(renderers.map((element) => element.elementType)).toContain("zukunft-block");
    expect(renderToStaticMarkup(<TagElementRenderer element={elementOf({ elementType: "zukunft-block", blockType: "zukunft-block" })} />)).toBe("");
  });

  it("keeps unsafe URLs out of media and link markup", () => {
    const element = elementOf({
      elementType: "gallery",
      blockType: "gallery",
      title: "Unsafe",
      items: [{ contentId: "12", type: "image", mediaUrl: "javascript:alert(1)", altText: "x" }],
    });
    const markup = renderToStaticMarkup(<TagElementRenderer element={element} />);
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("javascript:");
    expect(markup).toContain("Noch keine Bilder");

    const link = elementOf({ elementType: "external-link", blockType: "external-link", label: "Extern", url: "http://unsicher.example" });
    const linkMarkup = renderToStaticMarkup(<TagElementRenderer element={link} />);
    expect(linkMarkup).not.toContain("href=");
    expect(linkMarkup).toContain("Extern");
  });

  it("renders rich text marks and tables safely", () => {
    const element = elementOf({
      elementType: "text",
      blockType: "text",
      title: "Formatiert",
      content: {
        paragraphs: [
          { heading: 2, runs: [{ text: "Kapitel" }] },
          { runs: [{ text: "Fett", marks: [{ type: "bold" }] }, { text: "Link", marks: [{ type: "link", href: "javascript:alert(1)" }] }] },
          { list: { kind: "unordered", level: 0 }, runs: [{ text: "Punkt A" }] },
          { list: { kind: "unordered", level: 0 }, runs: [{ text: "Punkt B" }] },
          { type: "table", rows: [{ header: true, cells: [{ runs: [{ text: "Kopf" }] }] }] },
        ],
      },
    });
    const markup = renderToStaticMarkup(<TagElementRenderer element={element} />);
    expect(markup).toContain("<h2");
    expect(markup).toContain("<strong>Fett</strong>");
    expect(markup).not.toContain("javascript:");
    expect(markup).toContain("<ul");
    expect(markup.match(/<li/g) ?? []).toHaveLength(2);
    expect(markup).toContain("<th");
  });

  it("applies theme colors and reports the document summary", () => {
    const document = documentOf();
    const markup = render(document);
    expect(markup).toContain("--tag-accent:#112233");

    const summary = summarizeRenderDocument(document);
    expect(summary.elementCount).toBe(8);
    expect(summary.itemCount).toBe(1);
    expect(summary.hiddenElementCount).toBe(0);
    expect(summary.enabledFeatures).toContain("lost-found");
  });

  it("shows an empty state when the TAG has no elements", () => {
    const document = documentOf();
    document.view.vault.blocks = [];
    document.elements = [];
    const markup = render(document);
    expect(markup).toContain("noch keine öffentlichen Inhalte");
  });
});