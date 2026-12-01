import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonical";
import { isVisibleToPrincipal } from "./principal";
import { buildProjection, itemElementIds } from "./project";
import { CONTENT_SCHEMA, buildPublishDocument } from "./publish";
import type { ProjectionDocumentInput, ProjectionElementInput } from "./types";

const element = (
  overrides: Partial<ProjectionElementInput> & Pick<ProjectionElementInput, "elementId" | "elementType">,
): ProjectionElementInput => ({
  displayOrder: 1,
  visibility: "public",
  items: { mode: "none" },
  payload: {},
  ...overrides,
});

const document = (
  elements: ProjectionElementInput[],
  overrides: Partial<ProjectionDocumentInput> = {},
): ProjectionDocumentInput => ({
  schemaVersion: 4,
  template: { name: "Test-Template" },
  shell: { presentation: "standard", features: ["vault"] },
  layout: { columns: 12, gap: "md" },
  elements,
  ...overrides,
});

const blocksOf = (view: Record<string, unknown>): Array<Record<string, unknown>> =>
  (view.vault as { blocks: Array<Record<string, unknown>> }).blocks;

describe("Klartextfelder aus RichText", () => {
  it("übernimmt die Überschrift als Titel, Absätze als Klartext, Tabellen zeilenweise", () => {
    const projection = buildProjection({
      document: document([
        element({
          elementId: "cel_text",
          elementType: "text",
          content: {
            paragraphs: [
              { heading: 2, runs: [{ text: "  Überschrift  " }] },
              { runs: [{ text: "Erster Absatz" }] },
              { type: "table", rows: [{ cells: [{ runs: [{ text: "A" }] }, { runs: [{ text: "B" }] }] }] },
            ],
          },
        }),
      ]),
      tagId: "abc123",
    });

    const block = blocksOf(projection.view)[0];
    expect(block.title).toBe("Überschrift");
    expect(block.paragraphs).toEqual(["Erster Absatz", "A · B"]);
  });

  it("lässt Elemente ohne Inhalt leer", () => {
    const projection = buildProjection({
      document: document([element({ elementId: "cel_text", elementType: "text" })]),
      tagId: "abc123",
    });
    const block = blocksOf(projection.view)[0];
    expect(block.paragraphs).toEqual([]);
    expect(block.title).toBeUndefined();
  });
});

describe("buildProjection", () => {
  it("setzt den TAG-Namen im Hero, sonst den Template-Namen", () => {
    const withName = buildProjection({
      document: document([element({ elementId: "cel_hero", elementType: "hero" })]),
      tagId: "abc123",
      tagName: "  Mein TAG  ",
    });
    expect(blocksOf(withName.view)[0].title).toBe("Mein TAG");

    const withoutName = buildProjection({
      document: document([element({ elementId: "cel_hero", elementType: "hero" })]),
      tagId: "abc123",
      tagName: "   ",
    });
    expect(blocksOf(withoutName.view)[0].title).toBe("Test-Template");
  });

  it("blendet `hidden`-Elemente aus und sortiert nach displayOrder", () => {
    const projection = buildProjection({
      document: document([
        element({ elementId: "cel_b", elementType: "divider", displayOrder: 2 }),
        element({ elementId: "cel_a", elementType: "divider", displayOrder: 1 }),
        element({ elementId: "cel_x", elementType: "divider", displayOrder: 0, hidden: true }),
      ]),
      tagId: "abc123",
    });
    expect(blocksOf(projection.view).map((block) => block.elementId)).toEqual(["cel_a", "cel_b"]);
    expect(projection.elements.map((entry) => entry.elementId)).toEqual(["cel_a", "cel_b"]);
  });

  it("behält Element-Identität, Sichtbarkeit und Items im Block", () => {
    const projection = buildProjection({
      document: document([
        element({
          elementId: "cel_gallery",
          elementType: "gallery",
          visibility: "shared",
          items: { mode: "dynamic", slotIds: ["images"] },
          slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 12, required: false }],
          payload: { name: "Galerie" },
        }),
      ]),
      tagId: "abc123",
    });
    const block = blocksOf(projection.view)[0];
    expect(block.elementId).toBe("cel_gallery");
    expect(block.visibility).toBe("shared");
    expect(block.items).toEqual({ mode: "dynamic", slotIds: ["images"] });
    expect(block.options).toEqual({ name: "Galerie" });
    // Items liegen in D1; die Projektion trägt bewusst keine Medienlisten.
    expect(block.images).toEqual([]);
  });

  it("meldet nur item-fähige Elemente (mode: dynamic)", () => {
    const projection = buildProjection({
      document: document([
        element({ elementId: "cel_text", elementType: "text", displayOrder: 1 }),
        element({ elementId: "cel_gallery", elementType: "gallery", displayOrder: 2, items: { mode: "dynamic" } }),
        element({ elementId: "cel_docs", elementType: "documents", displayOrder: 3, items: { mode: "dynamic" } }),
      ]),
      tagId: "abc123",
    });
    expect(itemElementIds(projection)).toEqual(["cel_gallery", "cel_docs"]);
  });

  it("übernimmt Theme und Layout in die Sicht und lässt ein leeres Layout weg", () => {
    const theme = { colorMode: "dark" };
    const projection = buildProjection({
      document: document([], { shell: { presentation: "wedding", features: ["vault", "guestbook"], theme }, layout: {} }),
      tagId: "abc123",
    });
    expect(projection.view.theme).toEqual(theme);
    expect(projection.view.enabledFeatures).toEqual(["vault", "guestbook"]);
    expect((projection.view.tag as { presentation: string }).presentation).toBe("wedding");
    expect(projection.view.layout).toBeUndefined();
  });
});

describe("buildPublishDocument", () => {
  const projection = buildProjection({
    document: document([
      element({
        elementId: "cel_text",
        elementType: "text",
        content: { paragraphs: [{ runs: [{ text: "Hallo" }] }] },
      }),
    ]),
    tagId: "abc123",
  });

  it("ist unvollständig ohne TAG-ID, Numeric-ID und Revision", () => {
    const { document: envelope, complete } = buildPublishDocument({ projection });
    expect(complete).toBe(false);
    expect(envelope.tagId).toBeUndefined();
    expect(envelope.tagNumericId).toBeUndefined();
    expect(envelope.revision).toBeUndefined();
    expect(envelope.schema).toBe(CONTENT_SCHEMA);
    expect(envelope.view).toEqual(projection.view);
  });

  it("enthält bei vollständigen Angaben genau die Publish-Hülle", () => {
    const { document: envelope, complete } = buildPublishDocument({
      projection,
      tagId: "abc123",
      tagNumericId: "123456789",
      revision: 3,
    });
    expect(complete).toBe(true);
    expect(envelope).toMatchObject({
      schema: CONTENT_SCHEMA,
      tagId: "abc123",
      tagNumericId: "123456789",
      revision: 3,
    });
    const [entry] = envelope.elements as Array<Record<string, unknown>>;
    expect(entry).toEqual({
      elementId: "cel_text",
      elementType: "text",
      payload: projection.elements[0].payload,
    });
    // Im Dokument steht nur die Nutzlast; displayOrder bleibt D1.
    expect(entry).not.toHaveProperty("displayOrder");
  });

  it("weist ungültige TAG- und Revisionsangaben zurück", () => {
    const invalid = buildPublishDocument({
      projection,
      tagId: "zu-kurz",
      tagNumericId: "0",
      revision: 0,
    });
    expect(invalid.complete).toBe(false);
    expect(invalid.document.tagId).toBeUndefined();
  });

  it("serialisiert kanonisch und deterministisch", () => {
    const first = buildPublishDocument({ projection, tagId: "abc123", tagNumericId: "1", revision: 1 });
    const second = buildPublishDocument({ projection, tagId: "abc123", tagNumericId: "1", revision: 1 });
    expect(canonicalize(first.document)).toBe(canonicalize(second.document));
    expect(canonicalize(first.document).endsWith("\n")).toBe(true);
  });
});

describe("Sichtbarkeit", () => {
  it("folgt der Matrix public/shared/private/ownerOnly", () => {
    expect(isVisibleToPrincipal("public", "scanner")).toBe(true);
    expect(isVisibleToPrincipal("shared", "scanner")).toBe(false);
    expect(isVisibleToPrincipal("shared", "guest")).toBe(true);
    expect(isVisibleToPrincipal("private", "guest")).toBe(false);
    expect(isVisibleToPrincipal("private", "owner")).toBe(true);
    expect(isVisibleToPrincipal("ownerOnly", "owner")).toBe(true);
  });
});
