import { describe, expect, it } from "vitest";
import { clearPendingScan, readPendingScan, writePendingScan } from "./pendingScan";

/**
 * In der Node-Testumgebung gibt es kein `sessionStorage`; geprüft werden die
 * reinen Regeln (leer, zu lang, kein Speicher).
 */
describe("Zwischengespeicherter Scan (Login)", () => {
  it("liefert ohne Speicher nichts", () => {
    expect(readPendingScan()).toBeNull();
    expect(writePendingScan("https://example.com")).toBe(false);
    expect(() => clearPendingScan()).not.toThrow();
  });

  it("weist leere und zu lange Texte ab", () => {
    expect(writePendingScan("   ")).toBe(false);
    expect(writePendingScan("x".repeat(256))).toBe(false);
  });
});
