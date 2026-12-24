import type {
  TagDashboard,
  TagDetail,
  TagListResponse,
  TariffModel,
} from "../api/types";

/**
 * Fixtures der TAG-Verwaltung.
 *
 * Sie dienen ausschließlich der lokalen Entwicklung und den Markup-Tests
 * (`VITE_TAG_APP_DATA_SOURCE=fixtures`, im Testmodus immer aktiv). Sie
 * enthalten keine Preise als Wahrheit: die Tarif-Fixture bildet nur die Form
 * der API-Antwort ab, damit Renderer-Tests stabil laufen.
 */

export const fixtureTagList: TagListResponse = {
  items: [
    {
      tagId: "4f7k2m",
      tagType: "event",
      displayName: "Sylvester 2026",
      status: "active",
      tier: "comfort",
      region: "eu",
      createdAt: "2026-12-12T09:00:00Z",
      validUntil: "2028-12-12T09:00:00Z",
      daysToExpiry: 731,
      mediaCount: 25,
      storageBytes: 9_437_184,
      storageLimitBytes: 20_000_000_000,
      thumbs: [],
      action: "open",
      group: "active",
    },
    {
      tagId: "8b2k9p",
      tagType: "lost-found",
      displayName: "Koffer Felix",
      status: "active",
      tier: "free",
      region: "eu",
      createdAt: "2026-12-10T09:00:00Z",
      validUntil: "2026-12-13T09:00:00Z",
      daysToExpiry: 1,
      mediaCount: 1,
      storageBytes: 204_800,
      storageLimitBytes: 104_857_600,
      thumbs: [],
      action: "open",
      group: "freeTest",
    },
    {
      tagId: "2c8x1r",
      tagType: "redirect",
      displayName: "Hundehalsband",
      status: "draft",
      tier: "starter",
      region: "eu",
      createdAt: "2026-12-12T10:00:00Z",
      mediaCount: 0,
      storageBytes: 0,
      thumbs: [],
      action: "pay",
      group: "draft",
    },
  ],
  counts: { limit: 0, freeTest: 1, active: 1, draft: 1, expired: 0, suspended: 0 },
  nextCursor: null,
};

export const fixtureTagDetail: TagDetail = {
  tagId: "4f7k2m",
  tagType: "event",
  displayName: "Sylvester 2026",
  status: "active",
  tier: "comfort",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
  validUntil: "2028-12-12T09:00:00Z",
  daysToExpiry: 731,
};

export const fixtureDashboard: TagDashboard = {
  daysToExpiry: 731,
  mediaCount: 25,
  photos: 25,
  videos: 0,
  audio: 0,
  storageBytes: 9_437_184,
  storageLimitBytes: 20_000_000_000,
  views7d: 12,
  participants: 9,
  quota: [{ feature: "media", used: 25, limit: 500 }],
};

export const fixtureTariffs: TariffModel = {
  configVersion: 4,
  currency: "EUR",
  updatedAt: "2026-12-12T09:00:00Z",
  tiers: [
    {
      id: "free",
      label: "Free",
      priceCents: 0,
      order: 1,
      termMonths: null,
      renewalMonths: 0,
      freeOnly: true,
      term: { unit: "days", value: 30, label: "30 Tage Test" },
      limits: [{ label: "20 Bilder / 100 MB" }, { label: "Video bis 30 s" }],
      unavailable: ["Download", "Gästebuch"],
    },
    {
      id: "starter",
      label: "Starter",
      priceCents: 500,
      order: 2,
      termMonths: 24,
      renewalMonths: 36,
      term: { unit: "months", value: 24, label: "24 Monate" },
      limits: [{ label: "50 Bilder / 1 GB" }],
      unavailable: [],
    },
    {
      id: "comfort",
      label: "Comfort",
      priceCents: 1500,
      order: 4,
      termMonths: 24,
      renewalMonths: 36,
      recommended: true,
      term: { unit: "months", value: 24, label: "24 Monate" },
      limits: [{ label: "500 Bilder / 20 GB" }, { label: "Gästebuch" }],
      unavailable: [],
    },
  ],
  addons: [
    { id: "storage_pack_10gb", label: "+10 GB", priceCents: 300 },
    { id: "duration_36m", label: "+36 Monate", priceCents: 300 },
    { id: "event_boost", label: "Event-Boost (7 Tage)", priceCents: 200 },
  ],
  matrix: {
    groups: [
      {
        label: "UPLOADS & GÄSTE",
        rows: [
          { feature: "Bilder", values: { free: "20", starter: "50", comfort: "500" } },
          { feature: "Gäste", values: { free: "unbegrenzt", starter: "unbegrenzt", comfort: "unbegrenzt" } },
        ],
      },
    ],
  },
};
