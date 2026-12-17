import { describe, expect, it } from "vitest";
import type { CollectionScan } from "../../api/collectionScans";
import type { ScanEntry } from "../tagAccess/scanStore";
import {
  filterScanRows,
  isLinkUrl,
  mergeScanRows,
  parseScanRowSort,
  parseScanScope,
  scanRowLabel,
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

function entry(overrides: Partial<CollectionScan> = {}): CollectionScan {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    url: "https://p.myqr24.com/t/aaaaaa",
    addedAt: "2026-11-30T10:00:00.000Z",
    ...overrides,
  };
}

describe("Merge von Sammlung und Cache", () => {
  it("führt Plattform-TAGs mit dem Cache zusammen", () => {
    const [row] = mergeScanRows(
      [entry({ tagId: "aaaaaa", reachable: true })],
      [cacheEntry()],
    );
    expect(row).toMatchObject({
      id: "11111111-1111-4111-8111-111111111111",
      tagId: "aaaaaa",
      url: "https://p.myqr24.com/t/aaaaaa",
      addedAt: "2026-11-30T10:00:00.000Z",
      scannedAt: "2026-12-02T10:00:00.000Z",
      lastOpenedAt: "2026-12-03T10:00:00.000Z",
      displayName: "Hochzeit Anna & Ben",
      inAccount: true,
      inCache: true,
      reachable: true,
    });
  });

  it("lässt fremde URLs als eigenständige Zeile stehen", () => {
    const [row] = mergeScanRows([entry({ url: "https://example.com/lieblingsseite" })], [cacheEntry()]);
    expect(row).toMatchObject({
      url: "https://example.com/lieblingsseite",
      inAccount: true,
      inCache: false,
    });
    expect(row!.tagId).toBeUndefined();
    expect(row!.scannedAt).toBeUndefined();
    expect(row!.lastOpenedAt).toBeUndefined();
  });

  it("markiert gelöschte TAGs als nicht erreichbar und behält sie", () => {
    const [row] = mergeScanRows([entry({ tagId: "aaaaaa", reachable: false })], []);
    expect(row).toMatchObject({ inAccount: true, inCache: false, reachable: false });
  });

  it("behält Cache-Einträge, die nicht in der Sammlung liegen", () => {
    const [row] = mergeScanRows([], [cacheEntry({ tagId: "bbbbbb" })]);
    expect(row).toMatchObject({ tagId: "bbbbbb", inAccount: false, inCache: true });
    expect(row!.id).toBeUndefined();
  });
});

describe("Anzeige-Helfer", () => {
  it("leitet ein Label aus Cache, TAG-ID oder Hostname ab", () => {
    const [withName] = mergeScanRows([entry({ tagId: "aaaaaa" })], [cacheEntry()]);
    expect(scanRowLabel(withName!)).toBe("Hochzeit Anna & Ben");

    const [tagOnly] = mergeScanRows([entry({ tagId: "aaaaaa" })], []);
    expect(scanRowLabel(tagOnly!)).toBe("TAG aaaaaa");

    const [link] = mergeScanRows([entry({ url: "https://www.example.com/weg" })], []);
    expect(scanRowLabel(link!)).toBe("example.com");
  });

  it("erkennt nur http(s) als Link", () => {
    expect(isLinkUrl("https://example.com")).toBe(true);
    expect(isLinkUrl("http://example.com")).toBe(true);
    expect(isLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isLinkUrl("kein link")).toBe(false);
  });
});

describe("Filter und Sortierung", () => {
  const rows = mergeScanRows(
    [entry({ tagId: "aaaaaa" }), entry({ id: "22222222-2222-4222-8222-222222222222", url: "https://example.com/x" })],
    [cacheEntry({ tagId: "bbbbbb" })],
  );

  it("filtert nach Quelle", () => {
    expect(filterScanRows(rows, "all")).toHaveLength(3);
    expect(filterScanRows(rows, "account")).toHaveLength(2);
    expect(filterScanRows(rows, "cache").map((row) => row.tagId)).toEqual(["bbbbbb"]);
  });

  it("sortiert absteigend und stellt fehlende Zeiten ans Ende", () => {
    expect(sortScanRows(rows, "scanned").at(-1)!.scannedAt).toBeUndefined();
    expect(sortScanRows(rows, "opened").at(-1)!.lastOpenedAt).toBeUndefined();
    expect(sortScanRows(rows, "scanned")[0]!.tagId).toBe("bbbbbb");
  });

  it("liest URL-Parameter mit sicheren Vorgaben", () => {
    expect(parseScanScope("account")).toBe("account");
    expect(parseScanScope("cache")).toBe("cache");
    expect(parseScanScope("bogus")).toBe("all");
    expect(parseScanRowSort("opened")).toBe("opened");
    expect(parseScanRowSort(null)).toBe("added");
  });
});

describe("Öffnen aus der Sammlung", () => {
  const now = Date.parse("2026-12-10T12:00:00.000Z");

  it("öffnet fremde Links direkt", () => {
    const [row] = mergeScanRows([entry({ url: "https://example.com/x" })], []);
    expect(scanRowOpenTarget(row!, now)).toEqual({ kind: "scan", url: "https://example.com/x" });
  });

  it("öffnet Text-Einträge nicht", () => {
    const [row] = mergeScanRows([entry({ url: "nur ein text" })], []);
    expect(scanRowOpenTarget(row!, now)).toEqual({ kind: "unavailable" });
  });

  it("nutzt bei Cache-Treffern Session oder Quittung wie die Scanlist", () => {
    const [session] = mergeScanRows(
      [entry({ tagId: "aaaaaa" })],
      [cacheEntry({ sessionExpiresAt: "2026-12-20T10:00:00.000Z" })],
    );
    expect(scanRowOpenTarget(session!, now)).toEqual({ kind: "session" });

    const [receipt] = mergeScanRows([entry({ tagId: "aaaaaa" })], [cacheEntry({ sessionExpiresAt: undefined })]);
    expect(scanRowOpenTarget(receipt!, now)).toEqual({ kind: "receipt" });
  });
});

describe("Weitere Scans im Cache", () => {
  const base = {
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-01T10:00:00.000Z",
    lastOpenedAt: "2026-12-02T10:00:00.000Z",
  };

  it("macht aus Captures Cache-Zeilen mit Sammlungstext", () => {
    const [row] = mergeScanRows([], [], [
      {
        id: "capture-1",
        kind: "wlan",
        label: "Cafe-Gast",
        wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: false, hasPassword: true },
        ...base,
      },
    ]);
    expect(row).toMatchObject({
      key: "capture-1",
      id: "capture-1",
      label: "Cafe-Gast",
      captureKind: "wlan",
      collectionText: "WLAN: Cafe-Gast",
      inAccount: false,
      inCache: true,
    });
    expect(scanRowLabel(row!)).toBe("Cafe-Gast");
    expect(scanRowOpenTarget(row!)).toEqual({ kind: "unavailable" });
  });

  it("öffnet Link-Captures extern und überspringt bereits gesammelte", () => {
    const link = {
      id: "capture-2",
      kind: "link" as const,
      label: "example.com",
      url: "https://example.com/x",
      host: "example.com",
      value: "https://example.com/x",
      ...base,
    };
    const [row] = mergeScanRows([], [], [link]);
    expect(scanRowOpenTarget(row!)).toEqual({ kind: "scan", url: "https://example.com/x" });

    const rows = mergeScanRows(
      [{ id: "account-1", url: "https://example.com/x", addedAt: base.addedAt }],
      [],
      [link],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.inAccount).toBe(true);
  });
});
