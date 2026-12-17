import { afterEach, describe, expect, it } from "vitest";
import {
  canAutoAdd,
  requestLocation,
  resetScannerPrefsForTests,
  scannerPrefs,
  setScannerPref,
  subscribeScannerPrefs,
  supportsGeolocation,
} from "./prefs";

describe("Scanner-Optionen", () => {
  afterEach(() => resetScannerPrefsForTests());

  it("startet mit beiden Opt-ins aus", () => {
    expect(scannerPrefs()).toEqual({ autoAddToAccount: false, rememberLocation: false });
  });

  it("merkt sich Änderungen und benachrichtigt Abonnenten", () => {
    let calls = 0;
    const unsubscribe = subscribeScannerPrefs(() => {
      calls += 1;
    });
    setScannerPref("rememberLocation", true);
    expect(scannerPrefs().rememberLocation).toBe(true);
    expect(scannerPrefs().autoAddToAccount).toBe(false);
    expect(calls).toBe(1);
    unsubscribe();
  });

  it("erlaubt die Auto-Übernahme nur mit Sitzung", () => {
    expect(canAutoAdd("authenticated")).toBe(true);
    expect(canAutoAdd("anonymous")).toBe(false);
    expect(canAutoAdd("expired")).toBe(false);
  });

  it("bietet ohne Geolocation keine Position an", async () => {
    expect(supportsGeolocation()).toBe(false);
    await expect(requestLocation(10)).resolves.toBeUndefined();
  });
});
