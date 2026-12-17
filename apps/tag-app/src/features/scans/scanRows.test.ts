import { describe, expect, it } from "vitest";
import type { AccountScan } from "../../api/tagScans";
import type { ScanEntry } from "../tagAccess/scanStore";
import {
  filterScanRows,
  mergeScanRows,
  parseScanRowSort,
  parseScanScope,
  scanRowOpenTarget,
  sortScanRows,
} from "./scanRows";

function cacheEntry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return {
    tagId: "aaaaaa",
    displayName: "Hochzeit Anna & Ben",
    mode: "pin",
    enabledFeatures: ["vault"],
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-02T10:00:00.000Z",
    lastOpenedAt: "2026-12-03T10:00:00.000Z",
    scanStored: true,
    ...overrides,
  };
}

function accountScan(overrides: Partial<AccountScan> = {}): AccountScan {
  return {
    tagId: "aaaaaa",
    scanUrl: "https://p.myqr24.com/t/aaaaaa",
    addedAt: "2026-11-30T10:00:00.000Z",
    ...overrides,
  };
}

describe("Merge von Account und Cache", () => {
  it("lässt den Account führen und ergänzt Zeiten aus dem Cache", () => {
    const rows = mergeScanRows([accountScan()], [cacheEntry()]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tagId: "aaaaaa",
      // Account gewinnt bei URL und Aufnahmezeitpunkt.
      scanUrl: "https://p.myqr24.com/t/aaaaaa",
      addedAt: "2026-11-30T10:00:00.000Z",
      // Zeiten nur aus dem Cache.
      scannedAt: "2026-12-02T10:00:00.000Z",
      lastOpenedAt: "2026-12-03T10:00:00.000Z",
      displayName: "Hochzeit Anna & Ben",
      inAccount: true,
      inCache: true,
    });
  });

  it("zeigt Account-Einträge ohne Cache mit leeren Zeiten", () => {
    const rows = mergeScanRows([accountScan()], []);
    expect(rows[0]).toMatchObject({
      inAccount: true,
      inCache: false,
      scanUrl: "https://p.myqr24.com/t/aaaaaa",
      addedAt: "2026-11-30T10:00:00.000Z",
    });
    expect(rows[0]!.scannedAt).toBeUndefined();
    expect(rows[0]!.lastOpenedAt).toBeUndefined();
  });

  it("behält Cache-Einträge, die nicht im Konto liegen", () => {
    const rows = mergeScanRows([], [cacheEntry({ tagId: "bbbbbb" })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tagId: "bbbbbb", inAccount: false, inCache: true });
  });

  it("führt Origin-Varianten desselben TAGs zusammen", () => {
    const rows = mergeScanRows(
      [accountScan({ scanUrl: "https://p.myqr24.com/t/aaaaaa" })],
      [cacheEntry({ scanUrl: "https://s.myqr24.com/t/aaaaaa" })],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.scanUrl).toBe("https://p.myqr24.com/t/aaaaaa");
  });
});

describe("Filter und Sortierung", () => {
  const rows = mergeScanRows(
    [accountScan({ tagId: "aaaaaa" })],
    [cacheEntry({ tagId: "bbbbbb" }), cacheEntry({ tagId: "cccccc" })],
  );

  it("filtert nach Quelle", () => {
    expect(filterScanRows(rows, "all")).toHaveLength(3);
    expect(filterScanRows(rows, "account").map((row) => row.tagId)).toEqual(["aaaaaa"]);
    expect(filterScanRows(rows, "cache").map((row) => row.tagId)).toEqual(["bbbbbb", "cccccc"]);
  });

  it("sortiert absteigend und stellt fehlende Zeiten ans Ende", () => {
    const byScanned = sortScanRows(rows, "scanned");
    expect(byScanned[byScanned.length - 1]!.tagId).toBe("aaaaaa");

    const byOpened = sortScanRows(rows, "opened");
    expect(byOpened[byOpened.length - 1]!.tagId).toBe("aaaaaa");

    const byAdded = sortScanRows(rows, "added");
    // Account-Eintrag ist der älteste (30.11.), die Cache-Einträge vom 01.12.
    expect(byAdded[byAdded.length - 1]!.tagId).toBe("aaaaaa");
  });

  it("liest URL-Parameter mit sicheren Vorgaben", () => {
    expect(parseScanScope("account")).toBe("account");
    expect(parseScanScope("cache")).toBe("cache");
    expect(parseScanScope("bogus")).toBe("all");
    expect(parseScanScope(null)).toBe("all");
    expect(parseScanRowSort("scanned")).toBe("scanned");
    expect(parseScanRowSort("opened")).toBe("opened");
    expect(parseScanRowSort("bogus")).toBe("added");
  });
});

describe("Öffnen aus der Account-Ansicht", () => {
  const now = Date.parse("2026-12-10T12:00:00.000Z");

  it("nutzt ohne Cache nur den Scan-Link", () => {
    const [row] = mergeScanRows([accountScan()], []);
    expect(scanRowOpenTarget(row!, now)).toEqual({ kind: "scan", url: "https://p.myqr24.com/t/aaaaaa" });
  });

  it("nutzt mit Cache Session oder Quittung wie die Scanlist", () => {
    const [session] = mergeScanRows(
      [accountScan()],
      [cacheEntry({ sessionExpiresAt: "2026-12-20T10:00:00.000Z" })],
    );
    expect(scanRowOpenTarget(session!, now)).toEqual({ kind: "session" });

    const [receipt] = mergeScanRows([accountScan()], [cacheEntry({ sessionExpiresAt: undefined })]);
    expect(scanRowOpenTarget(receipt!, now)).toEqual({ kind: "receipt" });

    const [expired] = mergeScanRows(
      [],
      [cacheEntry({ mode: "public", sessionExpiresAt: undefined, scanStored: false, scanUrl: undefined })],
    );
    expect(scanRowOpenTarget(expired!, now)).toEqual({ kind: "unavailable" });
  });
});
