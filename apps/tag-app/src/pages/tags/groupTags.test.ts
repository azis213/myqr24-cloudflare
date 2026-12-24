import { describe, expect, it } from "vitest";
import type { TagListItem } from "../../api/types";
import { GROUP_LABELS, groupKeyFor, groupTags } from "./groupTags";

function item(overrides: Partial<TagListItem> & Pick<TagListItem, "tagId">): TagListItem {
  return {
    tagType: "event",
    displayName: `TAG ${overrides.tagId}`,
    status: "active",
    tier: "comfort",
    region: "eu",
    createdAt: "2026-12-12T09:00:00Z",
    ...overrides,
  };
}

describe("groupTags", () => {
  it("nutzt die Gruppe der API, wenn sie mitkommt", () => {
    expect(groupKeyFor(item({ tagId: "aaaaaa", status: "active", group: "limit" }))).toBe("limit");
    expect(groupKeyFor(item({ tagId: "bbbbbb", status: "active", group: "freeTest" }))).toBe("freeTest");
  });

  it("fällt ohne Gruppenziffer auf den Status zurück", () => {
    expect(groupKeyFor(item({ tagId: "aaaaaa", status: "draft" }))).toBe("draft");
    expect(groupKeyFor(item({ tagId: "bbbbbb", status: "dormant" }))).toBe("draft");
    expect(groupKeyFor(item({ tagId: "cccccc", status: "limited" }))).toBe("expired");
    expect(groupKeyFor(item({ tagId: "dddddd", status: "deletion_pending" }))).toBe("expired");
    expect(groupKeyFor(item({ tagId: "eeeeee", status: "suspended" }))).toBe("suspended");
    expect(groupKeyFor(item({ tagId: "ffffff", status: "active", tier: "free" }))).toBe("active");
  });

  it("gruppiert in fester Reihenfolge und lässt leere Gruppen weg", () => {
    const groups = groupTags([
      item({ tagId: "aaaaaa", group: "draft", status: "draft" }),
      item({ tagId: "bbbbbb", group: "active" }),
      item({ tagId: "cccccc", group: "freeTest", tier: "free" }),
      item({ tagId: "dddddd", group: "active" }),
    ]);

    expect(groups.map((group) => group.key)).toEqual(["freeTest", "active", "draft"]);
    expect(groups.map((group) => group.label)).toEqual([
      GROUP_LABELS.freeTest,
      GROUP_LABELS.active,
      GROUP_LABELS.draft,
    ]);
    expect(groups[1]?.items.map((entry) => entry.tagId)).toEqual(["bbbbbb", "dddddd"]);
  });

  it("liefert für eine leere Liste keine Gruppen", () => {
    expect(groupTags([])).toEqual([]);
  });
});
