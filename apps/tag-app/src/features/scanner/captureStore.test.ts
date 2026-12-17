import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_CAPTURES,
  captureCollectionText,
  captureSnapshot,
  clearCaptures,
  loadCaptures,
  removeCapture,
  resetCaptureStoreForTests,
  upsertCapture,
  type ScanCapture,
} from "./captureStore";

function link(url: string, overrides: Partial<ScanCapture> = {}) {
  return {
    kind: "link" as const,
    label: "example.com",
    url,
    host: "example.com",
    value: url,
    ...overrides,
  };
}

describe("Cache für Link/Text/WLAN", () => {
  beforeEach(() => resetCaptureStoreForTests());
  afterEach(() => resetCaptureStoreForTests());

  it("legt Links an und dedupliziert sie", async () => {
    const first = await upsertCapture({ ...link("https://example.com/a"), addedAt: "2026-12-01T10:00:00.000Z" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await upsertCapture(link("https://example.com/a"));

    expect(second.id).toBe(first.id);
    expect(second.addedAt).toBe("2026-12-01T10:00:00.000Z");
    expect(second.lastOpenedAt > first.lastOpenedAt).toBe(true);
    expect(captureSnapshot()).toHaveLength(1);
  });

  it("dedupliziert WLAN über SSID und Sicherheit", async () => {
    await upsertCapture({
      kind: "wlan",
      label: "Cafe-Gast",
      wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: false, hasPassword: true },
    });
    await upsertCapture({
      kind: "wlan",
      label: "Cafe-Gast",
      wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: true, hasPassword: false },
    });
    expect(captureSnapshot()).toHaveLength(1);
    expect(captureSnapshot()[0]?.wlan?.hidden).toBe(true);
  });

  it("begrenzt den Cache auf 500 Einträge", async () => {
    for (let index = 0; index < MAX_CAPTURES + 3; index += 1) {
      await upsertCapture(link(`https://example.com/${index}`));
    }
    expect(captureSnapshot()).toHaveLength(MAX_CAPTURES);
  });

  it("entfernt einzelne Einträge und leert den Cache", async () => {
    const saved = await upsertCapture(link("https://example.com/a"));
    await removeCapture(saved.id);
    expect(captureSnapshot()).toHaveLength(0);

    await upsertCapture(link("https://example.com/b"));
    await clearCaptures();
    expect(captureSnapshot()).toHaveLength(0);
    expect(await loadCaptures()).toEqual([]);
  });

  it("liefert den Sammlungstext ohne WLAN-Passwort", async () => {
    const wlan = await upsertCapture({
      kind: "wlan",
      label: "Cafe-Gast",
      wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: false, hasPassword: true },
    });
    expect(captureCollectionText(wlan)).toBe("WLAN: Cafe-Gast");

    const linkRow = await upsertCapture(link("https://example.com/a"));
    expect(captureCollectionText(linkRow)).toBe("https://example.com/a");

    const text = await upsertCapture({ kind: "text", label: "Notiz", value: "Notiz" });
    expect(captureCollectionText(text)).toBe("Notiz");

    const long = await upsertCapture({ kind: "text", label: "Lang", value: "x".repeat(300) });
    expect(captureCollectionText(long)).toBeNull();
  });
});
