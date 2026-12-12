import { describe, expect, it } from "vitest";
import { hasStoragePanel, structureFor } from "./structure";

const kinds = (art: Parameters<typeof structureFor>[0]) => structureFor(art).map((panel) => panel.kind);

describe("structure", () => {
  it("gibt jeder Art die Panels aus dem Umsetzungsplan", () => {
    expect(kinds("event")).toEqual([
      "hero",
      "metrics",
      "window",
      "gallery",
      "documents",
      "checklist",
      "activity",
      "participants",
      "storage",
    ]);
    expect(kinds("content-vault")).toEqual(["hero", "text", "gallery", "documents", "maintenance", "storage"]);
    expect(kinds("lost-found")).toEqual(["notice", "finder-form", "contact", "reports", "finder-preview"]);
    expect(kinds("dynamic-link")).toEqual(["target", "validity", "preview", "qr"]);
  });

  it("nennt für jedes Block-Panel den späteren Elementtyp", () => {
    const mapped = structureFor("content-vault").filter((panel) => panel.laterElementType);
    expect(mapped.map((panel) => panel.laterElementType)).toEqual([
      "hero",
      "text",
      "gallery",
      "documents",
      "maintenance-history",
    ]);
  });

  it("zeigt den Speicherbalken nur bei Arten mit Medien", () => {
    expect(hasStoragePanel("event")).toBe(true);
    expect(hasStoragePanel("content-vault")).toBe(true);
    expect(hasStoragePanel("lost-found")).toBe(false);
    expect(hasStoragePanel("dynamic-link")).toBe(false);
  });

  it("gibt Raster- und Zeilenplatzhaltern eine Anzahl", () => {
    expect(structureFor("event").find((panel) => panel.key === "gallery")?.slots).toBe(6);
    expect(structureFor("event").find((panel) => panel.key === "documents")?.slots).toBe(3);
    expect(structureFor("lost-found").find((panel) => panel.key === "reports")?.slots).toBe(5);
  });
});
