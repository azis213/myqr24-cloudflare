import { describe, expect, it } from "vitest";
import * as domain from "../../domain/richtext";
import * as view from "./richtext";

/**
 * Paritätsprüfung der kopierten RichText-Helfer.
 *
 * `render/view/richtext.ts` ist eine Kopie von `domain/richtext.ts` (der Renderer
 * darf nichts aus `domain/` importieren). Driftet eine Seite – neue Schriftgröße,
 * geänderte Einrückung, andere Link-Regel –, bricht dieser Test.
 */

const runs = [
  { text: "schlicht" },
  { text: "fett", marks: [{ type: "bold" }] },
  { text: "kursiv-unterstrichen", marks: [{ type: "italic" }, { type: "underline" }] },
  { text: "farbig", color: "#a1b2c3", background: "#ffffff" },
  { text: "groß", fontSize: 24, fontFamily: "serif" },
  { text: "Link", link: { href: "https://example.com" } },
  { text: "unsicher", link: { href: "javascript:alert(1)" } },
  { text: "ungültig", color: "rot", fontSize: 13, fontFamily: "comic" },
];

const paragraphs = [
  { runs: [{ text: "Standard" }] },
  { runs: [], align: "center", lineHeight: 1.5 },
  { runs: [{ text: "eingerückt" }], indent: 2, align: "end" },
  { runs: [{ text: "zu tief" }], indent: 9 },
  { list: { kind: "bullet", level: 0 }, runs: [{ text: "Punkt" }] },
  { list: { kind: "bullet", level: 2 }, runs: [{ text: "Unterpunkt" }] },
  { list: { kind: "ordered", level: 1 }, runs: [{ text: "Nummer" }] },
  { heading: 2, runs: [{ text: "Überschrift" }] },
  { type: "table", columns: [{ align: "end" }], rows: [{ header: true, cells: [{ runs: [{ text: "Kopf" }] }] }] },
];

describe("RichText-Parität Designer ↔ Renderer", () => {
  it("berechnet Zeichen-Attribute identisch", () => {
    for (const run of runs) {
      expect(view.runPresentation(run as never)).toEqual(domain.runPresentation(run as never));
    }
  });

  it("berechnet Absatz-Attribute identisch", () => {
    for (const paragraph of paragraphs) {
      if ((paragraph as { type?: string }).type === "table") continue;
      expect(view.paragraphPresentation(paragraph as never)).toEqual(domain.paragraphPresentation(paragraph as never));
    }
  });

  it("gruppiert Listen, Überschriften und Tabellen identisch", () => {
    expect(view.groupBlocks(paragraphs as never)).toEqual(domain.groupBlocks(paragraphs as never));
  });

  it("normalisiert Links identisch", () => {
    const candidates = ["https://example.com", "mailto:a@b.de", "javascript:alert(1)", "/relativ", "http://example.com", ""];
    for (const candidate of candidates) {
      expect(view.normalizeHref(candidate)).toBe(domain.normalizeHref(candidate));
    }
  });

  it("begrenzt Überschriftsebenen identisch", () => {
    for (const level of [0, 1, 3, 5, 6, "2", undefined]) {
      expect(view.clampHeadingLevel(level)).toBe(domain.clampHeadingLevel(level as never));
    }
  });

  it("erkennt Tabellenblöcke identisch", () => {
    for (const block of paragraphs) {
      expect(view.isTableBlock(block as never)).toBe(domain.isTableBlock(block as never));
    }
  });
});
