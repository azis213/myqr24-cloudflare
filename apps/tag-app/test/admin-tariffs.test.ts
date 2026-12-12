import { describe, expect, it } from "vitest";
import { getTariffs, limitLabels, limitsForTier, projectTariffs, unavailableLabels } from "../workers/admin/tariffs";

const priceTiers = {
  configVersion: 4,
  currency: "EUR",
  tiers: [
    { id: "free", label: "Free", price: 0, order: 1, termMonths: null, renewalMonths: 0, freeOnly: true },
    { id: "starter", label: "Starter", price: 500, order: 2, termMonths: 24, renewalMonths: 36 },
    { id: "standard", label: "Standard", price: 1000, order: 3, termMonths: 24, renewalMonths: 36 },
    { id: "comfort", label: "Comfort", price: 1500, order: 4, termMonths: 24, renewalMonths: 36, recommended: true },
  ],
};

const featureConfig = {
  features: {
    event: {
      minTier: "standard",
      runtime: { free: { unit: "days", value: 30 } },
      limits: {
        free: { media: 20, storageMb: 100, videoSeconds: 30, guestbook: false, download: false },
        standard: { media: 200, storageMb: 5000, videoSeconds: 300, download: true },
        comfort: { media: 500, storageMb: 20000, guestbook: true },
      },
    },
  },
  matrix: { groups: [{ label: "UPLOADS", rows: [{ feature: "Bilder", values: { free: "20", standard: "200" } }] }] },
};

const addons = { addons: [{ id: "storage_pack_10gb", label: "+10 GB", price: 300 }] };

function fakeKv(docs: Record<string, unknown>) {
  const reads: string[] = [];
  const kv = {
    reads,
    async get(key: string, type?: string) {
      reads.push(`${key}:${type ?? "text"}`);
      return docs[key] ?? null;
    },
  };
  return kv as unknown as KVNamespace & { reads: string[] };
}

function envWith(kv: KVNamespace | undefined) {
  return kv ? { TAG_CONFIG: kv } : {};
}

function labelsOf(tiers: ReturnType<typeof projectTariffs>, index: number): string[] {
  return (tiers?.tiers[index]?.limits ?? []).map((limit) => limit.label);
}

describe("tariff projection", () => {
  it("projiziert Stufen, Free-Laufzeit, Grenzen und Erweiterungen", () => {
    const projection = projectTariffs(priceTiers, featureConfig, addons, "event", new Date("2026-12-12T09:00:00Z"));

    expect(projection?.configVersion).toBe(4);
    expect(projection?.currency).toBe("EUR");
    // minTier=standard: Starter fällt weg, Free bleibt.
    expect(projection?.tiers.map((tier) => tier.id)).toEqual(["free", "standard", "comfort"]);

    expect(projection?.tiers[0]?.term).toEqual({ unit: "days", value: 30, label: "30 Tage Test" });
    expect(projection?.tiers[0]?.priceCents).toBe(0);
    expect(projection?.tiers[1]?.term).toEqual({ unit: "months", value: 24, label: "24 Monate" });

    expect(labelsOf(projection, 1)).toEqual(
      expect.arrayContaining(["200 Bilder", "5 GB", "Video bis 5 Min.", "Download"]),
    );
    // Comfort erbt videoSeconds/download von Standard.
    expect(labelsOf(projection, 2)).toEqual(expect.arrayContaining(["500 Bilder", "20 GB", "Video bis 5 Min."]));
    expect(projection?.tiers[2]?.recommended).toBe(true);

    expect(projection?.addons).toEqual([{ id: "storage_pack_10gb", label: "+10 GB", priceCents: 300 }]);
    expect(projection?.matrix).toBeTruthy();
  });

  it("markiert ausdrücklich verbotene Funktionen", () => {
    const projection = projectTariffs(priceTiers, featureConfig, {}, "event");
    expect(projection?.tiers[0]?.unavailable).toEqual(["Gästebuch", "Download"]);
  });

  it("liefert ohne art alle Stufen ohne Free-Laufzeit", () => {
    const projection = projectTariffs(priceTiers, featureConfig, {}, undefined);
    expect(projection?.tiers.map((tier) => tier.id)).toEqual(["free", "starter", "standard", "comfort"]);
    expect(projection?.tiers[0]?.term).toBeUndefined();
  });

  it("lehnt ungültige Konfiguration ab", () => {
    expect(projectTariffs(null, featureConfig, {}, "event")).toBeNull();
    expect(projectTariffs({ tiers: [] }, featureConfig, {}, "event")).toBeNull();
    expect(projectTariffs({ configVersion: 0, tiers: [] }, featureConfig, {}, "event")).toBeNull();
    expect(projectTariffs({ configVersion: 4, tiers: [{ id: "gold", price: 100 }] }, featureConfig, {}, "event")).toBeNull();
  });

  it("übersetzt Grenzen und ignoriert Unbekanntes", () => {
    expect(limitLabels({ media: 20, storageMb: 100 })).toEqual([{ label: "20 Bilder" }, { label: "100 MB" }]);
    expect(limitLabels({ storageMb: 20000 })).toEqual([{ label: "20 GB" }]);
    expect(limitLabels({ videoSeconds: 30 })).toEqual([{ label: "Video bis 30 s" }]);
    expect(limitLabels({ geheimnis: 42 })).toEqual([]);
    expect(unavailableLabels({ chat: false, guestbook: true })).toEqual(["Chat"]);
  });

  it("erbt Grenzen von der nächstniedrigeren Stufe", () => {
    const limits = { starter: { media: 50 }, comfort: { media: 500 } };
    expect(limitsForTier(limits, "starter")).toEqual({ media: 50 });
    expect(limitsForTier(limits, "comfort")).toEqual({ media: 500 });
    expect(limitsForTier(limits, "standard")).toEqual({ media: 50 });
    expect(limitsForTier(limits, "free")).toBeUndefined();
  });
});

describe("GET /api/v1/tariffs", () => {
  const request = (path = "/api/v1/tariffs") => new Request(`https://app.example.test${path}`);

  it("antwortet ohne KV-Binding fail-closed", async () => {
    const response = await getTariffs(request(), envWith(undefined));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: { code: "config_invalid", message: "Die Tarif-Konfiguration ist nicht verfügbar." },
    });
  });

  it("liefert die Projektion öffentlich und kurz cachebar", async () => {
    const kv = fakeKv({ "price-tiers": priceTiers, "feature-config": featureConfig, addons });
    const response = await getTariffs(request("/api/v1/tariffs?art=event"), envWith(kv));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("max-age=300");
    const body = (await response.json()) as { tiers: Array<{ id: string }> };
    expect(body.tiers.map((tier) => tier.id)).toEqual(["free", "standard", "comfort"]);
    expect(kv.reads).toEqual(["price-tiers:json", "feature-config:json", "addons:json"]);
  });

  it("weist unbekannte Arten ab", async () => {
    const kv = fakeKv({ "price-tiers": priceTiers });
    const response = await getTariffs(request("/api/v1/tariffs?art=poi"), envWith(kv));
    expect(response.status).toBe(400);
  });

  it("meldet fehlende Konfiguration als 503, nicht als leere Liste", async () => {
    const kv = fakeKv({});
    const response = await getTariffs(request(), envWith(kv));
    expect(response.status).toBe(503);
    expect(kv.reads).toHaveLength(3);
  });
});

