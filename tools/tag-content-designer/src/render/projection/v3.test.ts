import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalize, byteLength } from "./canonical";
import { buildProjection } from "./project";
import { buildPublishDocument } from "./publish";
import type { Projection } from "./types";
import { CONTENT_SCHEMA_V3, buildPublishedDocument } from "./v3";

const projection = (blocks: Array<Record<string, unknown>>): Projection => ({
  view: {
    tag: { id: "abc123", displayName: "Mein TAG", presentation: "gallery" },
    vault: { blocks },
    enabledFeatures: ["vault", "lost-found"],
    theme: {
      colorMode: "light",
      colors: { accent: "#123456" },
      typography: { bodySize: 17 },
      // Im Renderer wirkungslos und deshalb im Publish verboten:
      layout: { contentWidth: "narrow", density: "comfortable" },
    },
    layout: { columns: 12, gap: "md" },
  },
  elements: [],
});

const plainBlock = {
  type: "notice",
  elementId: "cel_notice",
  visibility: "public",
  items: { mode: "none" },
  placement: { span: { mobile: 12, tablet: 12, desktop: 12 }, order: { mobile: 10, tablet: 10, desktop: 10 } },
  options: { urgency: "high" },
  urgency: "high",
  content: { paragraphs: [{ heading: 3, runs: [{ text: "Achtung" }] }] },
  text: "Achtung",
  title: "Achtung",
};

describe("v3 – Defaults und Struktur", () => {
  it("lässt Defaults weg und behält Inhalt und Optionen", () => {
    const document = buildPublishedDocument({ projection: projection([plainBlock]), tagId: "abc123", revision: 2 });

    expect(document.schema).toBe(CONTENT_SCHEMA_V3);
    expect(document.revision).toBe(2);
    expect(document.tag).toEqual({
      id: "abc123",
      displayName: "Mein TAG",
      presentation: "gallery",
      features: ["vault", "lost-found"],
    });
    expect(document.blocks).toEqual([
      {
        elementId: "cel_notice",
        type: "notice",
        payload: { urgency: "high" },
        content: { paragraphs: [{ heading: 3, runs: [{ text: "Achtung" }] }] },
      },
    ]);
  });

  it("entfernt `theme.layout` (hatte keine Wirkung)", () => {
    const document = buildPublishedDocument({ projection: projection([plainBlock]) });
    expect(document.theme).toEqual({
      colorMode: "light",
      colors: { accent: "#123456" },
      typography: { bodySize: 17 },
    });
  });

  it("behält echte Abweichungen: Span, Order, Sichtbarkeit, Items, Slots", () => {
    const document = buildPublishedDocument({
      projection: projection([
        {
          type: "gallery",
          elementId: "cel_gallery",
          visibility: "shared",
          items: { mode: "dynamic", slotIds: ["images"] },
          placement: { span: { mobile: 12, tablet: 6, desktop: 6 }, order: { mobile: 20, tablet: 20, desktop: 10 } },
          slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 3, required: false }],
          options: { name: "Galerie" },
        },
      ]),
    });

    expect(document.blocks[0]).toEqual({
      elementId: "cel_gallery",
      type: "gallery",
      visibility: "shared",
      span: { mobile: 12, tablet: 6, desktop: 6 },
      order: { mobile: 20, tablet: 20, desktop: 10 },
      payload: { name: "Galerie" },
      items: { mode: "dynamic", slotIds: ["images"] },
      slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 3, required: false }],
    });
  });

  it("zieht `label`/`url` des externen Links in `payload`", () => {
    const document = buildPublishedDocument({
      projection: projection([
        {
          type: "external-link",
          elementId: "cel_link",
          visibility: "public",
          items: { mode: "none" },
          label: "Website",
          url: "https://example.com",
        },
      ]),
    });
    expect(document.blocks[0]).toEqual({
      elementId: "cel_link",
      type: "external-link",
      payload: { label: "Website", url: "https://example.com" },
    });
  });

  it("verbietet Editor- und Ableitungsfelder", () => {
    const document = buildPublishedDocument({ projection: projection([plainBlock]) });
    const forbidden = [
      "title",
      "paragraphs",
      "text",
      "description",
      "elementType",
      "displayOrder",
      "editability",
      "options",
      "urgency",
    ];
    for (const block of document.blocks) {
      for (const key of forbidden) expect(block).not.toHaveProperty(key);
    }
    expect(document).not.toHaveProperty("elements");
    expect(document).not.toHaveProperty("view");
  });
});

const REPOSITORY = resolve(process.cwd(), "../..");

function collectTemplates(directory: string, found: string[] = []): string[] {
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collectTemplates(path, found);
    else if (entry.name.endsWith(".tagcontent.json")) found.push(path);
  }
  return found;
}

const TEMPLATE_FILES = [
  ...collectTemplates(join(process.cwd(), "public/templates")),
  ...collectTemplates(join(REPOSITORY, "test/80-Test-Data-Definition/Tags")),
  ...collectTemplates(join(REPOSITORY, "postman/documents/tag-templates")),
];

describe("v3 – verlustfrei über alle Templates", () => {
  it("findet die Template-Dateien", () => {
    expect(TEMPLATE_FILES.length).toBeGreaterThanOrEqual(10);
  });

  for (const file of TEMPLATE_FILES) {
    it(`bildet ${file.slice(REPOSITORY.length + 1)} ohne Informationsverlust ab`, () => {
      const template = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
      const built = buildProjection({ document: template as never, tagId: "abc123" });
      const document = buildPublishedDocument({ projection: built, tagId: "abc123", revision: 1 });
      const sourceBlocks = (built.view.vault as { blocks: Array<Record<string, unknown>> }).blocks;

      expect(document.blocks).toHaveLength(sourceBlocks.length);

      for (const [index, block] of document.blocks.entries()) {
        const source = sourceBlocks[index];
        expect(block.elementId).toBe(source.elementId);
        expect(block.type).toBe(source.type);
        // Sichtbarkeit: fehlt im Ziel nur, wenn sie öffentlich ist.
        expect(block.visibility ?? "public").toBe(source.visibility);
        // Inhalt ist die einzige Textquelle und bleibt vollständig.
        expect(block.content).toEqual(source.content);
        // Optionen bleiben erhalten (inkl. label/url beim externen Link).
        const options = source.options as Record<string, unknown> | undefined;
        if (options && Object.keys(options).length > 0) expect(block.payload).toMatchObject(options);
        // Items nur bei `dynamic`.
        expect(block.items?.mode ?? "none").toBe((source.items as { mode?: string } | undefined)?.mode ?? "none");
        // Slots, Style und Actions bleiben, wenn vorhanden.
        if (Array.isArray(source.slots) && source.slots.length > 0) expect(block.slots).toEqual(source.slots);
        else expect(block.slots).toBeUndefined();
        if (source.style) expect(block.style).toEqual(source.style);
        if (source.actions) expect(block.actions).toEqual(source.actions);
      }
    });
  }
});

describe('v3 – Schlankheit', () => {
  it('ist für jedes Template kleiner als v2 und kleiner als die Quelle', () => {
    for (const file of TEMPLATE_FILES) {
      const template = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const projection = buildProjection({ document: template as never, tagId: 'abc123' });
      const v3 = byteLength(canonicalize(buildPublishedDocument({ projection, tagId: 'abc123', revision: 1 })));
      const v2 = byteLength(canonicalize(buildPublishDocument({ projection, tagId: 'abc123', tagNumericId: '2821109907457', revision: 1 }).document));
      const source = byteLength(canonicalize(template));
      expect(v3, file).toBeLessThan(v2);
      expect(v3, file).toBeLessThan(source);
    }
  });
});
