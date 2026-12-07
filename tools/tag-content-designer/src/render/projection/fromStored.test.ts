import { describe, expect, it } from "vitest";
import { itemsFromElements, toViewDocument } from "./fromStored";

/** Ausschnitt einer echten Antwort von `GET /api/v1/tags/{id}/content`. */
const storedV2 = {
  schema: "myqr24-tag-content-v2",
  tagNumericId: "2821109907457",
  tagId: "abc123",
  revision: 3,
  view: {
    tag: { id: "abc123", displayName: "Mein TAG", presentation: "gallery" },
    vault: {
      blocks: [
        {
          type: "gallery",
          elementId: "cel_gallery",
          visibility: "public",
          items: { mode: "dynamic", slotIds: ["images"] },
          placement: { span: { mobile: 12, tablet: 12, desktop: 12 }, order: { mobile: 10, tablet: 10, desktop: 10 } },
          options: { name: "Bilder" },
          title: "Bilder",
          paragraphs: ["Alt"],
          slots: [{ slotId: "images", accepts: ["image"], max: 8 }],
        },
        {
          type: "text",
          elementId: "cel_text",
          visibility: "shared",
          items: { mode: "none" },
          placement: { span: { mobile: 12, tablet: 6, desktop: 6 }, order: { mobile: 20, tablet: 20, desktop: 10 } },
          content: { paragraphs: [{ heading: 2, runs: [{ text: "Zum Gegenstand" }] }] },
          title: "Zum Gegenstand",
        },
      ],
    },
    enabledFeatures: ["vault", "lost-found"],
    theme: { colorMode: "light", colors: { accent: "#123456" }, layout: { contentWidth: "narrow" } },
    layout: { columns: 12, gap: "md" },
  },
  elements: [
    {
      id: "cel_gallery",
      type: "gallery",
      displayOrder: 10,
      visibility: "public",
      displayMode: "all",
      payload: { name: "Bilder" },
      items: [
        {
          contentId: "7",
          type: "image",
          title: null,
          altText: "Alt",
          filename: "a.jpg",
          displayOrder: 10,
          createdAt: "2025-01-02T10:00:00.000Z",
          visibility: "public",
          mediaUrl: "/api/v1/tags/abc123/items/7/media",
        },
      ],
    },
  ],
};

describe("toViewDocument – gespeichertes v2", () => {
  it("macht aus der Read-Antwort ein Render-Dokument", () => {
    const { document, source, elements, warnings } = toViewDocument(storedV2);

    expect(source).toBe("v2");
    expect(warnings).toEqual([]);
    expect(elements).toHaveLength(1);
    expect(document.schema).toBe("myqr24-tag-content-v3");
    expect(document.revision).toBe(3);
    expect(document.tag).toEqual({
      id: "abc123",
      displayName: "Mein TAG",
      presentation: "gallery",
      features: ["vault", "lost-found"],
    });
    // `theme.layout` ist wirkungslos und wird nicht übernommen.
    expect(document.theme).toEqual({ colorMode: "light", colors: { accent: "#123456" } });
    expect(document.layout).toEqual({ columns: 12, gap: "md" });
  });

  it("normalisiert Blöcke (Defaults weg, Abweichungen bleiben, Ableitungen entfallen)", () => {
    const { document } = toViewDocument(storedV2);

    expect(document.blocks[0]).toEqual({
      elementId: "cel_gallery",
      type: "gallery",
      payload: { name: "Bilder" },
      items: { mode: "dynamic", slotIds: ["images"] },
      slots: [{ slotId: "images", accepts: ["image"], max: 8 }],
    });
    expect(document.blocks[1]).toEqual({
      elementId: "cel_text",
      type: "text",
      visibility: "shared",
      span: { mobile: 12, tablet: 6, desktop: 6 },
      order: { mobile: 20, tablet: 20, desktop: 10 },
      content: { paragraphs: [{ heading: 2, runs: [{ text: "Zum Gegenstand" }] }] },
    });
    expect(document.blocks[1]).not.toHaveProperty("title");
    expect(document.blocks[1]).not.toHaveProperty("options");
  });
});

describe("toViewDocument – v3 und Fehlerfälle", () => {
  it("übernimmt v3 unverändert (Whitelist)", () => {
    const stored = {
      schema: "myqr24-tag-content-v3",
      revision: 2,
      tag: { id: "abc123", displayName: "Mein TAG", presentation: "standard", features: ["vault"] },
      theme: { colorMode: "dark" },
      layout: { columns: 6 },
      blocks: [
        {
          elementId: "cel_text",
          type: "text",
          span: { tablet: 6 },
          payload: { tone: "info" },
          content: { paragraphs: [{ runs: [{ text: "Hallo" }] }] },
          unbekannt: "wird verworfen",
        },
      ],
    };

    const { document, source } = toViewDocument(stored);
    expect(source).toBe("v3");
    expect(document.tag?.displayName).toBe("Mein TAG");
    expect(document.layout).toEqual({ columns: 6 });
    expect(document.blocks[0]).toEqual({
      elementId: "cel_text",
      type: "text",
      span: { tablet: 6 },
      payload: { tone: "info" },
      content: { paragraphs: [{ runs: [{ text: "Hallo" }] }] },
    });
  });

  it("meldet fehlende Blöcke und Elemente statt zu werfen", () => {
    const { document, warnings } = toViewDocument({ schema: "myqr24-tag-content-v2", view: {} });
    expect(document.blocks).toEqual([]);
    expect(warnings).toEqual(["no-blocks", "no-elements"]);
  });

  it("wirft bei unbekanntem Schema und bei Nicht-Objekten", () => {
    expect(() => toViewDocument({ schema: "myqr24-tag-content-v9" })).toThrow(/Unbekanntes Content-Schema/u);
    expect(() => toViewDocument(null)).toThrow(/kein JSON-Objekt/u);
  });
});

describe("itemsFromElements", () => {
  it("mappt Items und schreibt Medien-URLs um", () => {
    const items = itemsFromElements(storedV2.elements, (url) => `/__tag-content/media?url=${encodeURIComponent(url)}`);
    expect(items.cel_gallery).toEqual([
      {
        id: "7",
        kind: "image",
        url: "/__tag-content/media?url=%2Fapi%2Fv1%2Ftags%2Fabc123%2Fitems%2F7%2Fmedia",
        title: "a.jpg",
        alt: "Alt",
      },
    ]);
  });

  it("zeigt bei `displayMode: single` nur das neueste Item", () => {
    const items = itemsFromElements([
      {
        id: "cel_image",
        type: "image",
        displayMode: "single",
        items: [
          { contentId: "1", type: "image", mediaUrl: "/a", createdAt: "2025-01-01T00:00:00Z" },
          { contentId: "2", type: "image", mediaUrl: "/b", createdAt: "2025-02-01T00:00:00Z" },
        ],
      },
    ]);
    expect(items.cel_image?.map((item) => item.id)).toEqual(["2"]);
  });

  it("macht aus Wartungseinträgen Datums-Items", () => {
    const items = itemsFromElements([
      {
        id: "cel_maint",
        type: "maintenance-history",
        displayMode: "all",
        items: [
          {
            contentId: "9",
            type: "document",
            title: "Wartung",
            createdAt: "2024-06-11T09:00:00.000Z",
            mediaUrl: "/m",
          },
        ],
      },
    ]);
    expect(items.cel_maint).toEqual([
      { id: "9", kind: "maintenance", url: "/m", title: "Wartung", date: "2024-06-11" },
    ]);
  });

  it("liefert für fehlende Elemente ein leeres Ergebnis", () => {
    expect(itemsFromElements(undefined)).toEqual({});
  });
});
