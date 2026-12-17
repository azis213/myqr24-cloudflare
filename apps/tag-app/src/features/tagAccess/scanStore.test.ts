import { beforeEach, describe, expect, it } from "vitest";
import {
  clearScans,
  groupScans,
  isOpenable,
  loadScans,
  removeScan,
  resetScanStoreForTests,
  scanSnapshot,
  sortScans,
  touchScan,
  upsertScan,
  type ScanEntry,
} from "./scanStore";
import { rememberScan } from "./rememberScan";

function entry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return {
    tagId: "aaaaaa",
    mode: "pin",
    enabledFeatures: ["vault"],
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-01T10:00:00.000Z",
    lastOpenedAt: "2026-12-02T10:00:00.000Z",
    scanStored: true,
    ...overrides,
  };
}

describe("Scanlist-Speicher", () => {
  beforeEach(() => {
    resetScanStoreForTests();
  });

  it("legt je TAG genau einen Eintrag an und frischt ihn auf", async () => {
    await upsertScan(entry());
    await upsertScan(entry({ displayName: "Neuere Ansicht", lastOpenedAt: "2026-12-03T10:00:00.000Z" }));

    const list = await loadScans();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ displayName: "Neuere Ansicht", scannedAt: "2026-12-01T10:00:00.000Z" });

    await touchScan("aaaaaa", { displayName: "Aufgefrischt" });
    const [touched] = await loadScans();
    expect(touched.displayName).toBe("Aufgefrischt");
    expect(touched.scannedAt).toBe("2026-12-01T10:00:00.000Z");
    expect(touched.lastOpenedAt).not.toBe("2026-12-03T10:00:00.000Z");
  });

  it("entfernt einzelne Einträge und die ganze Liste", async () => {
    await upsertScan(entry({ tagId: "aaaaaa" }));
    await upsertScan(entry({ tagId: "bbbbbb" }));

    await removeScan("aaaaaa");
    expect((await loadScans()).map((row) => row.tagId)).toEqual(["bbbbbb"]);

    await clearScans();
    expect(await loadScans()).toEqual([]);
  });

  it("entscheidet Öffenbarkeit aus Session und Scan-Quittung", () => {
    const now = Date.parse("2026-12-10T00:00:00.000Z");

    expect(isOpenable(entry({ sessionExpiresAt: "2026-12-11T00:00:00.000Z" }), now)).toBe(true);
    // Abgelaufene Session, aber Quittung vorhanden → PIN-Reentry.
    expect(isOpenable(entry({ sessionExpiresAt: "2026-12-09T00:00:00.000Z" }), now)).toBe(true);
    expect(isOpenable(entry({ sessionExpiresAt: "2026-12-09T00:00:00.000Z", scanStored: false }), now)).toBe(false);
    expect(isOpenable(entry({ mode: "public", sessionExpiresAt: "2026-12-09T00:00:00.000Z", scanStored: false }), now)).toBe(false);
    expect(isOpenable(entry({ sessionExpiresAt: undefined, scanStored: false }), now)).toBe(false);
  });

  it("ergänzt den Scan-Link beim Speichern und ignoriert fremde Links", async () => {
    await upsertScan(entry({ tagId: "aaaaaa" }));
    expect((await loadScans())[0].scanUrl).toBe("https://s.myqr24.com/t/aaaaaa");

    await upsertScan(entry({ tagId: "bbbbbb", scanUrl: "https://s.myqr24.com/t/bbbbbb" }));
    expect((await loadScans()).find((row) => row.tagId === "bbbbbb")?.scanUrl).toBe("https://s.myqr24.com/t/bbbbbb");

    // Fremder Host und fremder Pfad werden verworfen; der kanonische Link gilt.
    await upsertScan(entry({ tagId: "cccccc", scanUrl: "https://evil.example/t/cccccc" }));
    expect((await loadScans()).find((row) => row.tagId === "cccccc")?.scanUrl).toBe("https://s.myqr24.com/t/cccccc");

    await upsertScan(entry({ tagId: "dddddd", scanUrl: "https://s.myqr24.com/t/aaaaaa" }));
    expect((await loadScans()).find((row) => row.tagId === "dddddd")?.scanUrl).toBe("https://s.myqr24.com/t/dddddd");
  });

  it("behält den Aufnahmezeitpunkt und zieht ihn für Altbestand aus scannedAt nach", async () => {
    await rememberScan({
      info: { tagId: "aaaaaa", scope: "pin", expiresAt: "", ttlSeconds: 0 },
      mode: "pin",
      scanStored: true,
    });
    const first = (await loadScans())[0];
    expect(first.addedAt).toBeTruthy();
    const addedAt = first.addedAt;

    await new Promise((resolve) => setTimeout(resolve, 5));
    await rememberScan({
      info: { tagId: "aaaaaa", scope: "pin", expiresAt: "", ttlSeconds: 0 },
      mode: "pin",
      scanStored: true,
    });
    expect((await loadScans())[0].addedAt).toBe(addedAt);

    // Altbestand ohne addedAt übernimmt den ersten Scan-Zeitpunkt.
    const legacy = { ...entry({ tagId: "bbbbbb" }) } as Record<string, unknown>;
    delete legacy.addedAt;
    await upsertScan(legacy as never);
    const migrated = (await loadScans()).find((row) => row.tagId === "bbbbbb");
    expect(migrated?.addedAt).toBe(migrated?.scannedAt);
  });

  it("sortiert nach Datum bzw. Scan und gruppiert nach dem ersten Feature der festen Reihenfolge", () => {
    const entries = [
      entry({ tagId: "bbbbbb", lastOpenedAt: "2026-12-05T10:00:00.000Z", scannedAt: "2026-12-01T10:00:00.000Z", enabledFeatures: ["lost-found"] }),
      entry({ tagId: "cccccc", lastOpenedAt: "2026-12-04T10:00:00.000Z", scannedAt: "2026-12-06T10:00:00.000Z", enabledFeatures: ["guestbook", "vault"] }),
      entry({ tagId: "aaaaaa", lastOpenedAt: "2026-12-03T10:00:00.000Z", scannedAt: "2026-12-02T10:00:00.000Z", enabledFeatures: [] }),
    ];

    expect(sortScans(entries, "date").map((row) => row.tagId)).toEqual(["bbbbbb", "cccccc", "aaaaaa"]);
    expect(sortScans(entries, "scanned").map((row) => row.tagId)).toEqual(["cccccc", "aaaaaa", "bbbbbb"]);

    const groups = groupScans(entries);
    expect(groups.map((group) => group.key)).toEqual(["vault", "lost-found", "other"]);
    expect(groups[0].entries.map((row) => row.tagId)).toEqual(["cccccc"]);
    expect(groups[2].label).toBe("Ohne Feature");
  });
});

describe("Position und offener Modus", () => {
  beforeEach(() => {
    resetScanStoreForTests();
  });

  it("speichert eine Position und verwirft kaputte Werte", async () => {
    const location = {
      latitude: 48.1371,
      longitude: 11.5754,
      accuracyMeters: 12,
      capturedAt: "2026-12-01T10:00:00.000Z",
    };
    await upsertScan({ ...entry(), location });
    expect(scanSnapshot()[0]?.location).toEqual(location);

    await upsertScan({ ...entry(), location: { latitude: 999, longitude: 0, capturedAt: "x" } as never });
    expect(scanSnapshot()[0]?.location).toBeUndefined();
  });

  it("erlaubt Einträge ohne bekannten Modus (nur gescannt)", async () => {
    const { mode: _mode, ...withoutMode } = entry();
    await upsertScan(withoutMode);
    expect(scanSnapshot()[0]?.mode).toBeUndefined();
    expect(isOpenable(scanSnapshot()[0]!)).toBe(false);
  });
});
