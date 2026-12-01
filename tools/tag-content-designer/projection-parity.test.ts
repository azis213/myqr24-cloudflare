import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION as DESIGNER_SCHEMA_VERSION, TEMPLATE_SCHEMA } from "./src/domain/types";
import { CONTENT_SCHEMA, buildProjection, buildPublishDocument, canonicalize, byteLength } from "./src/render/projection";
import type { ProjectionDocumentInput } from "./src/render/projection";
import { buildProjection as buildWorkerProjection } from "../../apps/tag-app/workers/tag-content/project";
import { validateTemplate } from "../../apps/tag-app/workers/tag-content/validate";
import {
  CONTENT_SCHEMA as WORKER_CONTENT_SCHEMA,
  SCHEMA_VERSION as WORKER_SCHEMA_VERSION,
} from "../../apps/tag-app/workers/tag-content/limits";

/**
 * Paritätstest: Der Designer rechnet die Laufzeitprojektion selbst (paketförmiges
 * Modul `src/render/projection`), der Worker speichert sie. Beide müssen
 * **byte-gleich** sein, sonst zeigt das Ausgabe-Panel etwas anderes an, als
 * tatsächlich in R2 landet.
 *
 * Der Test liegt bewusst außerhalb von `src`: Er importiert den Worker-Code, und
 * `tsc --noEmit` (Scope `src`) soll weiterhin nur das Tool prüfen. Zur Laufzeit
 * hat `project.ts` keine Imports außer Typen – der Import bleibt also harmlos.
 */

const TOOL = process.cwd();
const REPOSITORY = resolve(TOOL, "../..");

function collectTemplates(directory: string, found: string[] = []): string[] {
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectTemplates(path, found);
      continue;
    }
    if (entry.name.endsWith(".tagcontent.json")) found.push(path);
  }
  return found;
}

const TEMPLATE_FILES = [
  ...collectTemplates(join(TOOL, "public/templates")),
  ...collectTemplates(join(REPOSITORY, "test/80-Test-Data-Definition/Tags")),
  ...collectTemplates(join(REPOSITORY, "postman/documents/tag-templates")),
];

const read = (path: string): Record<string, unknown> => JSON.parse(readFileSync(path, "utf8"));

const syntheticDocument: ProjectionDocumentInput = {
  schemaVersion: DESIGNER_SCHEMA_VERSION,
  template: { name: "Paritätstest" },
  shell: {
    presentation: "gallery",
    features: ["vault", "lost-found"],
    theme: { colorMode: "dark", colors: { accent: "#123456" } },
  },
  layout: { mode: "grid-flow", columns: 12, gap: "md", responsive: { autoReflow: true } },
  elements: [
    {
      elementId: "cel_hidden",
      elementType: "text",
      displayOrder: 0,
      hidden: true,
      visibility: "public",
      items: { mode: "none" },
      payload: {},
      slots: [],
      content: { paragraphs: [{ runs: [{ text: "unsichtbar" }] }] },
    },
    {
      elementId: "cel_hero",
      elementType: "hero",
      displayOrder: 1,
      visibility: "public",
      items: { mode: "none" },
      payload: {},
      slots: [],
      content: {
        paragraphs: [{ heading: 1, runs: [{ text: "Willkommen" }] }, { runs: [{ text: "Unterzeile" }] }],
      },
    },
    {
      elementId: "cel_gallery",
      elementType: "gallery",
      displayOrder: 2,
      visibility: "shared",
      items: { mode: "dynamic", slotIds: ["images"] },
      payload: { name: "Galerie", picker: { axis: "horizontal" } },
      style: { padding: "md", background: { type: "solid", color: "surface" } },
      slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 12, required: false }],
      actions: { upload: { enabled: true, principals: ["guest"], maxItemsPerPrincipal: 3 } },
    },
    {
      elementId: "cel_docs",
      elementType: "documents",
      displayOrder: 3,
      visibility: "private",
      items: { mode: "dynamic", slotIds: ["documents"] },
      payload: { view: "list" },
      slots: [{ slotId: "documents", accepts: ["document"], min: 0, max: 8, required: false }],
    },
  ],
};

describe("Konstanten zwischen Designer und Worker", () => {
  it("stimmen für Schema und Content-Dokument überein", () => {
    expect(DESIGNER_SCHEMA_VERSION).toBe(WORKER_SCHEMA_VERSION);
    expect(CONTENT_SCHEMA).toBe(WORKER_CONTENT_SCHEMA);
    expect(TEMPLATE_SCHEMA).toBe("myqr24-tag-content-template-v1");
  });
});

describe("Projektionsparität", () => {
  it("findet die Template-Dateien", () => {
    expect(TEMPLATE_FILES.length).toBeGreaterThanOrEqual(10);
  });

  for (const file of TEMPLATE_FILES) {
    it(`rechnet ${file.slice(REPOSITORY.length + 1)} byte-gleich`, () => {
      const template = read(file);
      // Der Worker projiziert ausschließlich validierte Dokumente (dort ist
      // `slots` immer ein Array); der Designer rechnet auf der Datei.
      const validation = validateTemplate(template);
      expect(validation.document).not.toBeNull();
      if (!validation.document) return;

      const designer = buildProjection({ document: template as never, tagId: "abc123" });
      const worker = buildWorkerProjection({ document: validation.document, tagId: "abc123" });
      expect(canonicalize(designer)).toBe(canonicalize(worker));
      expect(byteLength(canonicalize(designer))).toBe(byteLength(canonicalize(worker)));
    });
  }

  it("rechnet gemischte Elemente mit hidden, Items und Actions byte-gleich", () => {
    const designer = buildProjection({ document: syntheticDocument, tagId: "abc123", tagName: "Mein TAG" });
    const worker = buildWorkerProjection({
      document: syntheticDocument as never,
      tagId: "abc123",
      tagName: "Mein TAG",
    });
    expect(canonicalize(designer)).toBe(canonicalize(worker));
    expect(designer.elements.map((entry) => entry.elementId)).toEqual(["cel_hero", "cel_gallery", "cel_docs"]);
  });

  it("erzeugt dieselbe Publish-Hülle wie der Worker", () => {
    const projection = buildProjection({ document: syntheticDocument, tagId: "abc123" });
    const { document: envelope, complete } = buildPublishDocument({
      projection,
      tagId: "abc123",
      tagNumericId: "123456789",
      revision: 5,
    });
    expect(complete).toBe(true);

    const workerProjection = buildWorkerProjection({ document: syntheticDocument as never, tagId: "abc123" });
    const workerEnvelope = {
      schema: WORKER_CONTENT_SCHEMA,
      tagNumericId: "123456789",
      tagId: "abc123",
      view: workerProjection.view,
      elements: workerProjection.elements.map(({ elementId, elementType, payload }) => ({
        elementId,
        elementType,
        payload,
      })),
      revision: 5,
    };
    expect(canonicalize(envelope)).toBe(canonicalize(workerEnvelope));
  });
});
