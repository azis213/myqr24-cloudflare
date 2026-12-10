import { describe, expect, it } from "vitest";

import { parseRegionList, regionBindingName, regionDatabase, resolveRegion } from "../src/regions";

const ENABLED = ["eu", "world"];

describe("Regionsauflösung (ACC-TC-REGION-001…008)", () => {
  it("nutzt ohne Auswahl und ohne Cookie WORKER_REGION (REGION-001)", () => {
    const result = resolveRegion({ query: null, cookie: null, enabled: ENABLED, workerRegion: "eu" });

    expect(result).toEqual({
      ok: true,
      selection: { code: "eu", source: "worker", explicit: false },
    });
  });

  it("übernimmt eine explizite Auswahl (REGION-002)", () => {
    const result = resolveRegion({ query: "world", cookie: null, enabled: ENABLED, workerRegion: "eu" });

    expect(result.ok).toBe(true);
    expect(result.selection).toEqual({ code: "world", source: "query", explicit: true });
  });

  it("nutzt das Cookie, wenn keine Auswahl vorliegt (REGION-003)", () => {
    const result = resolveRegion({ query: null, cookie: "world", enabled: ENABLED, workerRegion: "eu" });

    expect(result.ok).toBe(true);
    expect(result.selection).toEqual({ code: "world", source: "cookie", explicit: false });
  });

  it("wertet keinen Standort aus (REGION-004)", () => {
    /* Kein `cf`-Eingang: der Request-Standort ist kein Kriterium mehr. */
    const result = resolveRegion({ query: null, cookie: null, enabled: ENABLED, workerRegion: "world" });

    expect(result.ok).toBe(true);
    expect(result.selection.code).toBe("world");
  });

  it("weist eine deaktivierte Region ab (REGION-005)", () => {
    const result = resolveRegion({ query: "us", cookie: null, enabled: ENABLED, workerRegion: "eu" });

    expect(result).toEqual({ ok: false, reason: "region_not_enabled" });
  });

  it("lässt die Query das Cookie schlagen (REGION-006)", () => {
    const result = resolveRegion({ query: "eu", cookie: "world", enabled: ENABLED, workerRegion: "eu" });

    expect(result.ok).toBe(true);
    expect(result.selection.code).toBe("eu");
  });

  it("ignoriert ein ungültiges Cookie ohne Fehler", () => {
    const result = resolveRegion({ query: null, cookie: "mars", enabled: ENABLED, workerRegion: "eu" });

    expect(result.ok).toBe(true);
    expect(result.selection.source).toBe("worker");
  });

  it("liefert ohne Binding null statt eines Fallbacks (REGION-007/008)", () => {
    const env = { DB_WORLD: { name: "world" } };

    expect(regionDatabase(env, "eu")).toBeNull();
    expect(regionDatabase(env, "world")).toBe(env.DB_WORLD);
    expect(regionBindingName("eu")).toBe("DB_EU");
    expect(regionBindingName("world")).toBe("DB_WORLD");
  });

  it("parst REGIONS_ENABLED in Katalogreihenfolge", () => {
    expect(parseRegionList("world,eu,eu")).toEqual(["eu", "world"]);
    expect(parseRegionList("eu,us,world")).toEqual(["eu", "us", "world"]);
    expect(parseRegionList("eu,mars")).toBeNull();
    expect(parseRegionList("")).toBeNull();
    expect(parseRegionList(undefined)).toBeNull();
  });
});
