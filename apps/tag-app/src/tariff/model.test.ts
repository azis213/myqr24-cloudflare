import { describe, expect, it } from "vitest";
import { fixtureTariffs } from "../mocks/adminFixtures";
import {
  applicableTiers,
  formatPrice,
  matrixGroups,
  parseTariffs,
  recommendedTier,
  tierById,
  tierRank,
} from "./model";

describe("tariff model", () => {
  it("formatiert Preise deutsch und ohne unnötige Nullen", () => {
    expect(formatPrice(0)).toMatch(/^0\s?€$/);
    expect(formatPrice(500)).toMatch(/^5\s?€$/);
    expect(formatPrice(1550)).toMatch(/^15,50\s?€$/);
    expect(formatPrice(Number.NaN)).toMatch(/^0\s?€$/);
  });

  it("sortiert Stufen und filtert sie nach der TAG-Art", () => {
    const all = applicableTiers(fixtureTariffs);
    expect(all.map((tier) => tier.id)).toEqual(["free", "starter", "comfort"]);

    // Free bleibt immer sichtbar, bezahlte Stufen erst ab minTier.
    const lostFound = applicableTiers(fixtureTariffs, "lost-found");
    expect(lostFound.map((tier) => tier.id)).toEqual(["free", "starter", "comfort"]);

    const event = applicableTiers({ ...fixtureTariffs, tiers: [{ ...fixtureTariffs.tiers[1]!, id: "starter", label: "Starter" }] }, "event");
    expect(event).toEqual([]);
  });

  it("kennt genau eine empfohlene Karte aus der Konfiguration", () => {
    const recommended = recommendedTier(fixtureTariffs.tiers);
    expect(recommended?.id).toBe("comfort");

    expect(recommendedTier(fixtureTarifsWithoutRecommendation())).toBeUndefined();
  });

  it("findet Stufen nur, wenn sie existieren", () => {
    expect(tierById(fixtureTariffs, "comfort")?.label).toBe("Comfort");
    expect(tierById(fixtureTariffs, "gold")).toBeUndefined();
    expect(tierById(fixtureTariffs, null)).toBeUndefined();
    expect(tierRank("free")).toBeLessThan(tierRank("comfort"));
  });

  it("baut Matrixzeilen nur aus vorhandenen Werten", () => {
    const groups = matrixGroups(fixtureTariffs);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe("UPLOADS & GÄSTE");
    // Fehlende Stufe wird als „–" gezeigt, nicht erfunden.
    expect(groups[0]?.rows[0]?.values.map((value) => value.value)).toEqual(["20", "50", "500"]);
  });

  it("lehnt Antworten ohne Stufen ab", () => {
    expect(parseTariffs(null).model).toBeNull();
    expect(parseTariffs({ configVersion: 4 }).error).toBe("missing_tiers");
    expect(parseTariffs({ configVersion: 4, tiers: [] }).error).toBe("missing_tiers");
    expect(parseTariffs({ tiers: [] }).error).toBe("missing_tiers");

    const parsed = parseTariffs(fixtureTariffs);
    expect(parsed.error).toBeUndefined();
    expect(parsed.model?.configVersion).toBe(4);
  });
});

function fixtureTarifsWithoutRecommendation() {
  return fixtureTariffs.tiers.map((tier) => ({ ...tier, recommended: undefined }));
}
