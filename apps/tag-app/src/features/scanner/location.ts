import type { ScanLocation } from "../tagAccess/scanStore";

/** Anzeige und Kartenlink der lokal gespeicherten Position (§3.9). */
export function formatLocation(location: ScanLocation): string {
  const coordinates = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
  const accuracy = typeof location.accuracyMeters === "number"
    ? ` · ± ${Math.round(location.accuracyMeters)} m`
    : "";
  return coordinates + accuracy;
}

/** OpenStreetMap-Link (extern, ohne API-Key); Position bleibt lokal. */
export function mapUrl(location: ScanLocation): string {
  const latitude = location.latitude.toFixed(5);
  const longitude = location.longitude.toFixed(5);
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
}
