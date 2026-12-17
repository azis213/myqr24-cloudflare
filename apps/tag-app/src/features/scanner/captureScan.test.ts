import { afterEach, describe, expect, it } from "vitest";
import { captureSnapshot, resetCaptureStoreForTests } from "./captureStore";
import { attachLocation, buildTagEntry, persistScan } from "./captureScan";
import { classifyScan } from "./scanPayload";
import { resetScanStoreForTests, scanSnapshot } from "../tagAccess/scanStore";

const staging = { hostname: "app-staging.myqr24.com", protocol: "https:" };
const location = { latitude: 48.1371, longitude: 11.5754, accuracyMeters: 12, capturedAt: "2026-12-01T10:00:00.000Z" };

describe("Scan vor dem Öffnen cachen", () => {
  afterEach(() => {
    resetScanStoreForTests();
    resetCaptureStoreForTests();
  });

  it("legt für einen TAG einen Eintrag ohne Modus an", () => {
    const scan = classifyScan("https://s.myqr24.com/t/ab12cd", staging)!;
    expect(buildTagEntry(scan, location, "2026-12-01T10:00:00.000Z")).toEqual({
      tagId: "ab12cd",
      scanUrl: "https://s.myqr24.com/t/ab12cd",
      enabledFeatures: [],
      addedAt: "2026-12-01T10:00:00.000Z",
      scannedAt: "2026-12-01T10:00:00.000Z",
      lastOpenedAt: "2026-12-01T10:00:00.000Z",
      scanStored: false,
      location,
    });
  });

  it("aktualisiert einen vorhandenen TAG, ohne den Aufnahmezeitpunkt zu verschieben", async () => {
    const scan = classifyScan("https://s.myqr24.com/t/ab12cd", staging)!;
    await persistScan(scan);
    const first = scanSnapshot()[0]!;
    expect(first.mode).toBeUndefined();

    await new Promise((resolve) => setTimeout(resolve, 5));
    await persistScan(scan, { location });
    const second = scanSnapshot()[0]!;
    expect(second.addedAt).toBe(first.addedAt);
    expect(second.location).toEqual(location);
    expect(scanSnapshot()).toHaveLength(1);
  });

  it("legt Links und WLAN als Capture ab und zieht die Position nach", async () => {
    const link = classifyScan("https://example.com/x", staging)!;
    const ref = await persistScan(link);
    expect(ref.kind).toBe("capture");
    expect(captureSnapshot()[0]).toMatchObject({ kind: "link", url: "https://example.com/x" });

    if (ref.kind === "capture") await attachLocation(ref, location);
    expect(captureSnapshot()[0]?.location).toEqual(location);

    const wlan = classifyScan("WIFI:T:WPA;S:Netz;P:geheim;;", staging)!;
    await persistScan(wlan);
    expect(captureSnapshot()).toHaveLength(2);
    expect(captureSnapshot()[0]).toMatchObject({ kind: "wlan", label: "Netz" });
    expect(captureSnapshot()[0]?.value).toBeUndefined();
  });
});
