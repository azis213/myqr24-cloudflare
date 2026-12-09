import { describe, expect, it } from "vitest";
import {
  LOCAL_SCAN_PORT,
  SCAN_ORIGIN,
  displayScanUrl,
  resolveScanOrigin,
  scanTagUrl,
} from "./scanOrigin";

describe("resolveScanOrigin", () => {
  it("nutzt für die Staging-Fassade den Staging-Scan-Einstieg", () => {
    expect(resolveScanOrigin({ hostname: "app-staging.myqr24.com" })).toBe(SCAN_ORIGIN.staging);
  });

  it("nutzt für die Production-Fassade den Production-Scan-Einstieg", () => {
    expect(resolveScanOrigin({ hostname: "app.myqr24.com" })).toBe(SCAN_ORIGIN.production);
  });

  it("behandelt die Pages-Vorschau wie die Staging-Fassade", () => {
    expect(resolveScanOrigin({ hostname: "myqr24-staging-test-pwa.pages.dev" })).toBe(SCAN_ORIGIN.staging);
  });

  it("zeigt lokal auf den Edge-Container", () => {
    expect(resolveScanOrigin({ hostname: "localhost", protocol: "http:" })).toBe(
      `http://localhost:${LOCAL_SCAN_PORT}`,
    );
    expect(resolveScanOrigin({ hostname: "127.0.0.1", protocol: "http:" })).toBe(
      `http://127.0.0.1:${LOCAL_SCAN_PORT}`,
    );
    // `dev:wlan` bindet auf die LAN-Adresse; dort muss der Scan-Einstieg
    // dieselbe Adresse mit dem Edge-Port sein.
    expect(resolveScanOrigin({ hostname: "192.168.178.24", protocol: "http:" })).toBe(
      `http://192.168.178.24:${LOCAL_SCAN_PORT}`,
    );
  });

  it("faellt bei unbekanntem Host auf Staging zurueck statt auf einen relativen Pfad", () => {
    expect(resolveScanOrigin({ hostname: "example.test" })).toBe(SCAN_ORIGIN.staging);
    expect(resolveScanOrigin({ hostname: "" })).toBe(SCAN_ORIGIN.staging);
  });

  it("laesst VITE_SCAN_ORIGIN alles ueberschreiben und entfernt den Schraegstrich", () => {
    expect(
      resolveScanOrigin({ hostname: "app-staging.myqr24.com", override: "https://scan.example.test/" }),
    ).toBe("https://scan.example.test");
    expect(resolveScanOrigin({ hostname: "localhost", protocol: "http:", override: "   " })).toBe(
      `http://localhost:${LOCAL_SCAN_PORT}`,
    );
  });

  it("ist unabhaengig von Gross-/Kleinschreibung des Hosts", () => {
    expect(resolveScanOrigin({ hostname: "APP-STAGING.MYQR24.COM" })).toBe(SCAN_ORIGIN.staging);
  });
});

describe("scanTagUrl", () => {
  it("baut die Scan-URL mit der ID in Kleinschreibung", () => {
    expect(scanTagUrl("G3BRCXOWBB", { hostname: "app-staging.myqr24.com" })).toBe(
      "https://s.myqr24.com/t/g3brcxowbb",
    );
    expect(scanTagUrl(" rsq45q ", { hostname: "app-staging.myqr24.com" })).toBe(
      "https://s.myqr24.com/t/rsq45q",
    );
  });

  it("verweigert IDs, die nicht dem Routing-Format entsprechen", () => {
    // Ein interner Pfad oder eine falsche Laenge darf nie als Scan-URL enden:
    // der Link waere sonst ein stiller Fehlerpfad.
    expect(() => scanTagUrl("../../etc/passwd", { hostname: "app-staging.myqr24.com" })).toThrow();
    expect(() => scanTagUrl("abc", { hostname: "app-staging.myqr24.com" })).toThrow();
    expect(() => scanTagUrl("", { hostname: "app-staging.myqr24.com" })).toThrow();
  });
});

describe("displayScanUrl", () => {
  it("entfernt nur das Protokoll", () => {
    expect(displayScanUrl("https://s.myqr24.com/t/g3brcxowbb")).toBe("s.myqr24.com/t/g3brcxowbb");
    expect(displayScanUrl("http://localhost:8786/t/rsq45q")).toBe("localhost:8786/t/rsq45q");
  });
});
