import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TagContentView } from "./TagContentView";
import type { ViewBlock, ViewDocument } from "./types";

const document = (blocks: ViewBlock[], overrides: Partial<ViewDocument> = {}): ViewDocument => ({
  schema: "myqr24-tag-content-v3",
  tag: { id: "abc123", displayName: "Mein TAG", presentation: "standard", features: ["vault"] },
  theme: { colorMode: "light", colors: { accent: "#123456", background: "#ffffff", surface: "#ffffff", text: "#111111" } },
  layout: { columns: 2, gap: "md" },
  blocks,
  ...overrides,
});

const render = (input: ViewDocument, props: Partial<Parameters<typeof TagContentView>[0]> = {}) =>
  renderToStaticMarkup(<TagContentView document={input} widthPx={800} {...props} />);

describe("TagContentView – Struktur", () => {
  it("rendert Blöcke in Array-Reihenfolge mit RichText aus `content`", () => {
    const markup = render(
      document([
        {
          elementId: "cel_text",
          type: "text",
          content: {
            paragraphs: [
              { heading: 2, runs: [{ text: "Zum Gegenstand" }] },
              { runs: [{ text: "Ein " }, { marks: [{ type: "bold" }], text: "wichtiger" }, { text: " Hinweis." }] },
            ],
          },
        },
        { elementId: "cel_divider", type: "divider" },
      ]),
    );

    expect(markup).toContain('data-element-id="cel_text"');
    expect(markup).toContain(">Zum Gegenstand<");
    // Zeichen-Attribute kommen als Inline-Stil (wie in der Designer-Vorschau),
    // damit Vorschau und Laufzeit dieselbe Präsentation nutzen.
    expect(markup).toContain("font-weight:700");
    expect(markup.indexOf("cel_text")).toBeLessThan(markup.indexOf("tcv-divider"));
    expect(markup).toContain("Ein ");
    expect(markup).toContain(" Hinweis.");
  });

  it("setzt Spans als Rasteranteil und nutzt sonst die volle Breite", () => {
    const markup = render(
      document([
        { elementId: "cel_full", type: "text", content: { paragraphs: [{ runs: [{ text: "A" }] }] } },
        {
          elementId: "cel_half",
          type: "text",
          span: { tablet: 6 },
          content: { paragraphs: [{ runs: [{ text: "B" }] }] },
        },
      ]),
    );
    expect(markup).toContain("grid-column:span 2");
    expect(markup).toContain("grid-column:span 1");
  });

  it("filtert Blöcke nach der simulierten Rolle", () => {
    const blocks: ViewBlock[] = [
      { elementId: "cel_public", type: "text", content: { paragraphs: [{ runs: [{ text: "öffentlich" }] }] } },
      {
        elementId: "cel_shared",
        type: "text",
        visibility: "shared",
        content: { paragraphs: [{ runs: [{ text: "geteilt" }] }] },
      },
    ];

    expect(render(document(blocks), { principal: "scanner" })).not.toContain("geteilt");
    expect(render(document(blocks), { principal: "guest" })).toContain("geteilt");
    expect(render(document(blocks))).toContain("geteilt");
  });
});

describe("TagContentView – Items", () => {
  it("rendert Galerie-Items und den Leerzustand mit Slot-Kapazität", () => {
    const blocks: ViewBlock[] = [
      {
        elementId: "cel_gallery",
        type: "gallery",
        payload: { name: "Bilder" },
        items: { mode: "dynamic", slotIds: ["images"] },
        slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 8, required: false }],
        content: { paragraphs: [] },
      },
    ];

    const empty = render(document(blocks));
    expect(empty).toContain("Noch keine Bilder");
    expect(empty).toContain("max. 8");

    const filled = render(document(blocks), {
      items: {
        cel_gallery: [
          { id: "1", kind: "image", url: "/assets/a.svg", alt: "Erstes Bild" },
          { id: "2", kind: "image", url: "https://example.com/b.jpg", caption: "Zweites Bild" },
        ],
      },
    });
    expect(filled).toContain('src="/assets/a.svg"');
    expect(filled).toContain('alt="Erstes Bild"');
    expect(filled).toContain("Zweites Bild");
  });

  it("nutzt den `mediaResolver` vor der Item-URL", () => {
    const markup = render(
      document([
        { elementId: "cel_image", type: "image", items: { mode: "dynamic" }, content: { paragraphs: [] } },
      ]),
      {
        items: { cel_image: [{ id: "7", kind: "image", url: "/plain.svg", alt: "Bild" }] },
        mediaResolver: (item) => `https://signed.example/${item.id}`,
      },
    );
    expect(markup).toContain("https://signed.example/7");
    expect(markup).not.toContain("/plain.svg");
  });

  it("rendert Dokumente als Liste und ohne URL als nicht verfügbar", () => {
    const markup = render(
      document([{ elementId: "cel_docs", type: "documents", items: { mode: "dynamic" }, content: { paragraphs: [] } }]),
      {
        items: {
          cel_docs: [
            { id: "1", kind: "document", title: "Einladung", url: "https://example.com/a.pdf" },
            { id: "2", kind: "document", title: "Speisekarte" },
          ],
        },
      },
    );
    expect(markup).toContain('href="https://example.com/a.pdf"');
    expect(markup).toContain("Speisekarte");
    expect(markup).toContain('aria-disabled="true"');
  });
});

describe("TagContentView – Sicherheit und Theme", () => {
  it("rendert nur https-Links als externen Link", () => {
    const safe = render(
      document([
        { elementId: "cel_link", type: "external-link", payload: { label: "Website", url: "https://example.com" } },
      ]),
    );
    expect(safe).toContain('href="https://example.com"');
    expect(safe).toContain("Website");

    const unsafe = render(
      document([{ elementId: "cel_link", type: "external-link", payload: { label: "Böse", url: "javascript:alert(1)" } }]),
    );
    expect(unsafe).not.toContain("javascript:");
    expect(unsafe).toContain("Kein Link hinterlegt.");
  });

  it("setzt Theme-Token als CSS-Variablen und ignoriert ungültige Werte", () => {
    const markup = render(document([]), {
      document: document([], {
        theme: { colorMode: "dark", colors: { accent: "kein-hex", text: "#101010" }, typography: { bodySize: 18 } },
      }),
    });
    expect(markup).toContain("--tcv-text:#101010");
    expect(markup).toContain("--tcv-body-size:18px");
    // Ungültige Farbe fällt auf den Default zurück, nicht auf den Rohwert.
    expect(markup).not.toContain("kein-hex");
    expect(markup).toContain("Keine sichtbaren Inhalte.");
  });
});

