import { describe, expect, it } from "vitest";
import {
  acceptFor,
  actionAllowed,
  actionEvent,
  applyFilter,
  availableFilters,
  columnsFor,
  countLabel,
  groupItems,
  isUploadCandidate,
  itemOptions,
  itemUrl,
  sortByLatest,
  visibleActions,
} from "./items";
import type { ViewActions, ViewBlock, ViewItem } from "./types";

const gallery = (payload: Record<string, unknown>, actions?: ViewBlock["actions"]): ViewBlock => ({
  elementId: "cel_gallery",
  type: "gallery",
  payload,
  ...(actions ? { actions } : {}),
});

const item = (id: string, createdAt?: string, extra: Partial<ViewItem> = {}): ViewItem => ({
  id,
  kind: "image",
  ...(createdAt ? { createdAt } : {}),
  ...extra,
});

describe("itemOptions", () => {
  it("setzt Defaults ohne payload", () => {
    const options = itemOptions(gallery({}));
    expect(options.layout).toBe("grid");
    expect(options.groupBy).toBe("day");
    expect(options.toolbar).toEqual({ filters: ["all"], orders: ["latest"], defaultFilter: "all", defaultOrder: "latest" });
    expect(options.showCounts).toBe(true);
    expect(itemOptions({ elementId: "cel_docs", type: "documents" }).layout).toBe("list");
  });

  it("übernimmt gültige Werte und verwirft unbekannte", () => {
    const options = itemOptions(
      gallery({
        toolbar: { filters: ["all", "mine"], orders: ["latest", "person"], defaultFilter: "mine", defaultOrder: "person" },
        layout: "timeline",
        groupBy: "hour",
        columns: { mobile: 1, tablet: 2, desktop: 9 },
        showCounts: false,
      }),
    );
    expect(options.layout).toBe("timeline");
    expect(options.groupBy).toBe("hour");
    expect(options.toolbar.defaultFilter).toBe("mine");
    expect(options.columns).toEqual({ mobile: 1, tablet: 2 });
    expect(options.showCounts).toBe(false);
    // Ungültige Werte fallen auf den Element-Default zurück.
    expect(itemOptions(gallery({ layout: "karussell" })).layout).toBe("grid");
    expect(itemOptions(gallery({ groupBy: "week" })).groupBy).toBe("day");
  });

  it("lässt einen Default außerhalb der Auswahl auf den ersten Eintrag fallen", () => {
    const options = itemOptions(gallery({ toolbar: { filters: ["all"], defaultFilter: "mine" } }));
    expect(options.toolbar.defaultFilter).toBe("all");
  });
});

describe("Aktionen", () => {
  const rules: ViewActions = {
    upload: { enabled: true, principals: ["guest", "owner"] },
    delete: { enabled: true, principals: ["guest", "owner"], guestScope: "ownOnly" },
    download: { enabled: true },
  };

  it("prüft enabled, Rollen und Eigenbesitz", () => {
    expect(actionAllowed(rules.upload, "guest")).toBe(true);
    expect(actionAllowed(rules.upload, "scanner")).toBe(false);
    expect(actionAllowed({ enabled: false, principals: ["owner"] }, "owner")).toBe(false);
    expect(actionAllowed({ principals: ["owner"] }, "owner")).toBe(false);
    // Fehlende principals = alle Rollen.
    expect(actionAllowed(rules.download, "scanner")).toBe(true);
    // guestScope "ownOnly" nur für eigene Items.
    expect(actionAllowed(rules.delete, "guest", { isOwn: true })).toBe(true);
    expect(actionAllowed(rules.delete, "guest", { isOwn: false })).toBe(false);
  });

  it("listet die sichtbaren Aktionen", () => {
    expect(visibleActions(rules, "owner")).toEqual(["upload", "download", "delete"]);
    expect(visibleActions(rules, "scanner")).toEqual(["download"]);
    expect(visibleActions(undefined, "owner")).toEqual([]);
  });

  it("reicht Grenzen aus der Regel ins Ereignis", () => {
    const block: ViewBlock = {
      elementId: "cel_gallery",
      type: "gallery",
      actions: { upload: { enabled: true, acceptedTypes: ["image"], maxItemsPerPrincipal: 12, maxFileSizeMb: 10 } },
    };
    expect(actionEvent(block, "upload")).toEqual({
      kind: "upload",
      elementId: "cel_gallery",
      acceptedTypes: ["image"],
      maxItemsPerPrincipal: 12,
      maxFileSizeMb: 10,
    });
    expect(actionEvent(block, "delete", "7")).toEqual({ kind: "delete", elementId: "cel_gallery", contentId: "7" });
  });
});

describe("Filter und Reihenfolge", () => {
  const items = [
    item("1", "2026-06-13T16:00:00Z"),
    item("2", "2026-06-13T18:00:00Z", { contributor: { label: "Clara", isOwn: false } }),
    item("3", "2026-06-13T18:30:00Z", { contributor: { label: "Du", isOwn: true, state: "pending" } }),
  ];

  it("bietet „Meine“ nur mit eigenen Beiträgen an", () => {
    expect(availableFilters(["all", "mine"], items)).toEqual(["all", "mine"]);
    expect(availableFilters(["all", "mine"], [items[0]])).toEqual(["all"]);
  });

  it("filtert und sortiert", () => {
    expect(applyFilter(items, "mine").map((entry) => entry.id)).toEqual(["3"]);
    expect(sortByLatest(items).map((entry) => entry.id)).toEqual(["3", "2", "1"]);
  });
});

describe("groupItems", () => {
  const items = [
    item("a", "2026-06-13T16:10:00Z"),
    item("b", "2026-06-13T16:50:00Z"),
    item("c", "2026-06-13T18:05:00Z", { contributor: { label: "Clara" } }),
    item("d", undefined, { contributor: { label: "Clara" } }),
  ];

  it("gruppiert nach Stunde und zählt", () => {
    const groups = groupItems(items, { layout: "timeline", groupBy: "hour", order: "latest" });
    expect(groups.map((group) => group.items.map((entry) => entry.id))).toEqual([["c"], ["b", "a"], ["d"]]);
    // Schlüssel sind lokale Stundenschlüssel – die Zone des Testrechners darf variieren.
    expect(groups[0].key).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}$/u);
    expect(groups[0].label).toContain("·");
    expect(countLabel(groups[1].items.length, "image")).toBe("2 Fotos");
    expect(groups[2].label).toBe("Ohne Datum");
  });

  it("gruppiert nach Tag", () => {
    const groups = groupItems(items.slice(0, 3), { layout: "timeline", groupBy: "day", order: "latest" });
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(groups[0].label).not.toContain("·");
  });

  it("gruppiert nach Person, unabhängig vom Layout", () => {
    const groups = groupItems(items, { layout: "grid", groupBy: "hour", order: "person" });
    expect(groups.map((group) => group.label)).toEqual(["Clara", "Ohne Angabe"]);
    expect(groups[0].items.map((entry) => entry.id)).toEqual(["c", "d"]);
  });

  it("liefert ohne Gruppierung eine Gruppe ohne Kopf", () => {
    const groups = groupItems(items, { layout: "grid", groupBy: "hour", order: "latest" });
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe("");
    expect(countLabel(1, "document")).toBe("1 Dokument");
    expect(groupItems([], { layout: "timeline", groupBy: "hour", order: "latest" })).toEqual([]);
  });
});

describe("Medien und Upload", () => {
  it("nimmt Resolver vor gespeicherter URL und blockt fremde Schemata", () => {
    expect(itemUrl({ id: "1", kind: "image", url: "/a.jpg" })).toBe("/a.jpg");
    expect(itemUrl({ id: "1", kind: "image", url: "/a.jpg" }, () => "https://signed.example/1")).toBe(
      "https://signed.example/1",
    );
    expect(itemUrl({ id: "1", kind: "image", url: "javascript:alert(1)" })).toBeUndefined();
    expect(itemUrl({ id: "1", kind: "image", url: "//evil.example/x" })).toBeUndefined();
  });

  it("prüft Endungen gegen die Allowlist der API", () => {
    expect(isUploadCandidate("foto.JPG", ["image"])).toBe(true);
    expect(isUploadCandidate("scan.pdf", ["document"])).toBe(true);
    expect(isUploadCandidate("scan.pdf", ["image"])).toBe(false);
    expect(isUploadCandidate("notiz.docx")).toBe(false);
    expect(acceptFor(["image"])).toContain("image/webp");
    expect(acceptFor(undefined)).toBeUndefined();
  });

  it("wählt Spalten je Breakpoint", () => {
    expect(columnsFor({ mobile: 1 }, "mobile")).toBe(1);
    expect(columnsFor({ mobile: 1 }, "desktop")).toBe(4);
  });
});
