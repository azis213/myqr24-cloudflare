import { describe, expect, it } from "vitest";
import vaultTemplate from "../../public/templates/vault-standard.tagcontent.json";
import { DocumentError } from "./errors";
import { migrateDocument, type MigrationStep } from "./migrate";

describe("migrateDocument", () => {
  it("lässt Dokumente der aktuellen Version unverändert", () => {
    const result = migrateDocument(vaultTemplate);
    expect(result.migrated).toBe(false);
    expect(result.changes).toHaveLength(0);
    expect(result.from).toBe(5);
    expect(result.to).toBe(5);
  });

  it("stellt Tabellenzellen von schemaVersion 2 auf Runs um", () => {
    const legacy = structuredClone(vaultTemplate) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 2;
    const elements = legacy.elements as Array<Record<string, unknown>>;
    elements[0].content = {
      paragraphs: [
        {
          type: "table",
          columns: [{}, {}],
          rows: [
            { header: true, cells: [{ text: "A" }, { text: "" }] },
            { cells: [{ text: "Zeile 1\nZeile 2", background: "#fff3cd" }, { text: "B" }] },
          ],
        },
      ],
    };

    const result = migrateDocument(legacy);
    expect(result.migrated).toBe(true);
    expect(result.from).toBe(2);
    expect(result.to).toBe(5);
    expect(result.changes.join(" ")).toContain("cells[0].text → runs");

    const content = (result.document.elements as Array<Record<string, unknown>>)[0].content as {
      paragraphs: Array<{ rows: Array<{ cells: Array<{ runs?: Array<{ text: string }>; text?: string; background?: string }> }> }>;
    };
    const cells = content.paragraphs[0].rows.flatMap((row) => row.cells);
    expect(cells.every((cell) => cell.text === undefined && Array.isArray(cell.runs))).toBe(true);
    expect(cells[0].runs).toEqual([{ text: "A" }]);
    expect(cells[1].runs).toEqual([]);
    expect(cells[2].runs).toEqual([{ text: "Zeile 1\nZeile 2" }]);
    expect(cells[2].background).toBe("#fff3cd");
  });

  it("überführt schemaVersion 1 (content.heading) in den Absatzfluss", () => {
    const legacy = structuredClone(vaultTemplate) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 1;
    const elements = legacy.elements as Array<Record<string, unknown>>;
    elements[0].content = { heading: "Willkommen", paragraphs: [{ runs: [{ text: "Text" }] }] };

    const result = migrateDocument(legacy);
    expect(result.migrated).toBe(true);
    expect(result.from).toBe(1);
    expect(result.to).toBe(5);
    expect(result.changes.length).toBeGreaterThan(0);

    const content = (result.document.elements as Array<Record<string, unknown>>)[0].content as {
      heading?: string;
      paragraphs: Array<{ heading?: number; runs: Array<{ text: string }> }>;
    };
    expect(content.heading).toBeUndefined();
    expect(content.paragraphs[0].heading).toBe(3);
    expect(content.paragraphs[0].runs[0].text).toBe("Willkommen");
    expect(content.paragraphs[1].runs[0].text).toBe("Text");
  });

  it("ergänzt fehlende Item-Fähigkeit aus dem Katalog (schemaVersion 3 → 4)", () => {
    const legacy = structuredClone(vaultTemplate) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 3;
    const elements = legacy.elements as Array<Record<string, unknown>>;
    elements.forEach((element) => delete element.items);

    const result = migrateDocument(legacy);
    expect(result.migrated).toBe(true);
    expect(result.from).toBe(3);
    expect(result.to).toBe(5);
    expect(result.changes.some((change) => change.includes("items → dynamic"))).toBe(true);

    const migrated = result.document.elements as Array<Record<string, unknown>>;
    const gallery = migrated.find((element) => element.elementType === "gallery");
    expect(gallery?.items).toEqual({ mode: "dynamic", slotIds: ["images"] });
    const text = migrated.find((element) => element.elementType === "text");
    expect(text?.items).toEqual({ mode: "none" });
  });

  it("ergänzt fehlende Aktionen aus dem Katalog (schemaVersion 4 → 5)", () => {
    const legacy = structuredClone(vaultTemplate) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 4;
    const elements = legacy.elements as Array<Record<string, unknown>>;
    elements.forEach((element) => delete element.actions);

    const result = migrateDocument(legacy);
    expect(result.migrated).toBe(true);
    expect(result.from).toBe(4);
    expect(result.to).toBe(5);
    expect(result.changes.filter((change) => change.includes("actions →"))).toHaveLength(2);

    const migrated = result.document.elements as Array<Record<string, unknown>>;
    const gallery = migrated.find((element) => element.elementType === "gallery") as
      | { actions?: { upload?: unknown; delete?: unknown } }
      | undefined;
    expect(gallery?.actions?.upload).toMatchObject({
      enabled: true,
      principals: ["guest", "owner"],
      afterUpload: "quarantine",
    });
    expect(gallery?.actions?.delete).toMatchObject({ enabled: true, principals: ["owner"] });

    const documents = migrated.find((element) => element.elementType === "documents") as
      | { actions?: { upload?: unknown } }
      | undefined;
    expect(documents?.actions?.upload).toMatchObject({ enabled: true, principals: ["owner"] });

    // Elemente ohne Items (Text) bekommen keine Aktionen.
    const text = migrated.find((element) => element.elementType === "text");
    expect(text?.actions).toBeUndefined();
  });

  it("lässt selbst gesetzte Aktionen unangetastet (schemaVersion 4 → 5)", () => {
    const legacy = structuredClone(vaultTemplate) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 4;
    const elements = legacy.elements as Array<Record<string, unknown>>;
    const gallery = elements.find((element) => element.elementType === "gallery")!;
    gallery.actions = { upload: { enabled: false, principals: ["owner"] } };

    const result = migrateDocument(legacy);
    const migrated = (result.document.elements as Array<Record<string, unknown>>).find(
      (element) => element.elementType === "gallery",
    );
    expect(migrated?.actions).toEqual({ upload: { enabled: false, principals: ["owner"] } });
  });

  it("lehnt neuere Versionen erklärend ab", () => {
    const doc = { ...structuredClone(vaultTemplate), schemaVersion: 6 };
    expect(() => migrateDocument(doc)).toThrowError(DocumentError);
    try {
      migrateDocument(doc);
    } catch (error) {
      expect((error as DocumentError).code).toBe("SCHEMA_TOO_NEW");
    }
  });

  it("bricht ab, wenn eine Migrationsstufe fehlt", () => {
    const doc = { ...structuredClone(vaultTemplate), schemaVersion: 1 };
    try {
      migrateDocument(doc, [], 5);
      throw new Error("Migration hätte fehlschlagen müssen");
    } catch (error) {
      expect((error as DocumentError).code).toBe("MIGRATION_STEP_MISSING");
    }
  });

  it("führt kumulative Stufen aus und protokolliert Änderungen", () => {
    const steps: MigrationStep[] = [
      {
        from: 5,
        to: 6,
        description: "Beispielstufe",
        apply: (document) => ({
          document: { ...document, migratedFlag: true },
          changes: ["migratedFlag ergänzt"],
        }),
      },
    ];
    const result = migrateDocument(vaultTemplate, steps, 6);
    expect(result.migrated).toBe(true);
    expect(result.to).toBe(6);
    expect(result.changes).toEqual(["migratedFlag ergänzt"]);
    expect((result.document as { migratedFlag?: boolean }).migratedFlag).toBe(true);
  });

  it("lehnt Dokumente ohne schemaVersion ab", () => {
    try {
      migrateDocument({ schema: "myqr24-tag-content-template-v1" });
      throw new Error("Migration hätte fehlschlagen müssen");
    } catch (error) {
      expect((error as DocumentError).code).toBe("SCHEMA_VERSION_MISSING");
    }
  });
});

