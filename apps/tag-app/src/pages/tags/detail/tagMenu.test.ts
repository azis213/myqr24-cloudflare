import { describe, expect, it } from "vitest";
import { REQUIRED_MENU_KEYS, flatTagMenu, tagMenuFor } from "./tagMenu";

/**
 * Die Menüstruktur ist die Umsetzung der verbindlichen Tabelle aus
 * Spezifikation §7.3: `Übersicht` und `Einstellungen` sind Mindestpunkte und
 * dürfen bei **keinem** Typ fehlen; alles andere hängt am `tag_type`.
 */
describe("tagMenuFor", () => {
  it("enthält Übersicht und Einstellungen bei jedem Typ", () => {
    for (const tagType of ["text", "redirect", "content", "lost-found", "event"] as const) {
      const keys = flatTagMenu(tagType).map((item) => item.key);
      for (const required of REQUIRED_MENU_KEYS) {
        expect(keys).toContain(required);
      }
    }
  });

  it("beschränkt text und redirect auf Kopf und Verwalten", () => {
    for (const tagType of ["text", "redirect"] as const) {
      const groups = tagMenuFor(tagType);
      expect(groups).toHaveLength(2);
      expect(groups[1].label).toBe("Verwalten");
      expect(flatTagMenu(tagType).map((item) => item.label)).toEqual([
        "Übersicht",
        "Zugriff",
        "Besitz",
        "Einstellungen",
      ]);
    }
  });

  it("zeigt Inhalte nur bei content", () => {
    expect(flatTagMenu("content").map((item) => item.key)).toContain("content");
    expect(flatTagMenu("text").map((item) => item.key)).not.toContain("content");
  });

  it("gibt event die Gruppen Album und Für Gäste", () => {
    const labels = tagMenuFor("event").map((group) => group.label);

    expect(labels).toEqual([undefined, "Album", "Für Gäste", "Verwalten"]);
  });

  it("markiert geplante Punkte ohne Route als nicht verfügbar", () => {
    const planned = flatTagMenu("event").filter((item) => item.available === false);

    expect(planned.map((item) => item.key)).toEqual([
      "album",
      "downloads",
      "guests",
      "qr",
      "live-wall",
    ]);
  });

  it("liefert bei unbekanntem Typ die Mindestpunkte", () => {
    expect(flatTagMenu(null).map((item) => item.key)).toEqual([
      "overview",
      "access",
      "ownership",
      "settings",
    ]);
  });
});