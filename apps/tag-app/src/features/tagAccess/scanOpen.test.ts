import { describe, expect, it } from "vitest";
import { scanOpenTarget } from "./scanOpen";
import type { ScanEntry } from "./scanStore";

const NOW = Date.parse("2026-12-17T12:00:00.000Z");

function entry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return {
    tagId: "aaaaaa",
    scanUrl: "https://s.myqr24.com/t/aaaaaa",
    mode: "pin",
    enabledFeatures: ["vault"],
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-01T10:00:00.000Z",
    lastOpenedAt: "2026-12-02T10:00:00.000Z",
    scanStored: true,
    ...overrides,
  };
}

describe("Scanlist-Öffnungsziel", () => {
  it("nutzt die gültige Session ohne erneuten PIN", () => {
    expect(scanOpenTarget(entry({ sessionExpiresAt: "2026-12-18T10:00:00.000Z" }), NOW)).toEqual({ kind: "session" });
  });

  it("nutzt die Scan-Quittung, wenn die Session abgelaufen ist", () => {
    expect(scanOpenTarget(entry({ sessionExpiresAt: "2026-12-16T10:00:00.000Z" }), NOW)).toEqual({ kind: "receipt" });
  });

  it("fällt auf den Scan-Link zurück, wenn keine Quittung existiert", () => {
    expect(scanOpenTarget(entry({ sessionExpiresAt: "2026-12-16T10:00:00.000Z", scanStored: false }), NOW)).toEqual({
      kind: "scan",
      url: "https://s.myqr24.com/t/aaaaaa",
    });
  });

  it("meldet fehlenden Zugang ohne Link und Quittung", () => {
    expect(scanOpenTarget(entry({ scanUrl: undefined, scanStored: false }), NOW)).toEqual({ kind: "unavailable" });
  });
});
