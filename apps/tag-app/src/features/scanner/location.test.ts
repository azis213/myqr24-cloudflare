import { describe, expect, it } from "vitest";
import { formatLocation, mapUrl } from "./location";

const location = { latitude: 48.1371, longitude: 11.5754, accuracyMeters: 12.6, capturedAt: "2026-12-01T10:00:00.000Z" };

describe("Positionsanzeige", () => {
  it("formatiert Koordinaten und Genauigkeit", () => {
    expect(formatLocation(location)).toBe("48.13710, 11.57540 · ± 13 m");
  });

  it("baut einen externen Kartenlink ohne API-Key", () => {
    expect(mapUrl(location)).toBe("https://www.openstreetmap.org/?mlat=48.13710&mlon=11.57540#map=17/48.13710/11.57540");
  });
});
