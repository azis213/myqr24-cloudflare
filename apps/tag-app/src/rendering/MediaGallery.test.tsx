import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MediaGallery } from "./MediaGallery";
import { TagRenderContext } from "./TagRenderContext";
import type { TagRenderElement } from "./types";

function element(overrides: Partial<TagRenderElement> = {}): TagRenderElement {
  return {
    elementId: "cel_gallery",
    elementType: "gallery",
    blockType: "gallery",
    displayMode: "all",
    visibility: "public",
    displayOrder: 0,
    slots: [{ accepts: ["image"], max: 6 }],
    options: {},
    items: [],
    images: [],
    documents: [],
    maintenance: [],
    ...overrides,
  };
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    contentId: "1850000000000001",
    type: "image" as const,
    altText: "Foto vom Fest",
    displayOrder: 0,
    createdAt: "2026-12-01T10:00:00.000Z",
    visibility: "public",
    mediaUrl: "/api/v1/tags/ab12cd/items/1850000000000001/media",
    variants: {
      small: "/api/v1/tags/ab12cd/items/1850000000000001/media?variant=small",
      medium: "/api/v1/tags/ab12cd/items/1850000000000001/media?variant=medium",
    },
    ...overrides,
  };
}

function render(target: TagRenderElement) {
  return renderToStaticMarkup(
    <TagRenderContext.Provider value={{ tagId: "ab12cd", refreshItems: async () => undefined }}>
      <MediaGallery element={target} />
    </TagRenderContext.Provider>,
  );
}

describe("MediaGallery – Fähigkeiten und Varianten", () => {
  it("zeigt ohne Serverfähigkeit keinen Upload-Knopf", () => {
    const markup = render(element());
    expect(markup).toContain("Noch keine Bilder");
    expect(markup).not.toContain("Bilder hinzufügen");
  });

  it("zeigt den Upload-Knopf nur mit actions.upload.allowed und lädt Mehrfachauswahl", () => {
    const markup = render(element({
      actions: { upload: { allowed: true, afterUpload: "quarantine" }, delete: { allowed: true, ownOnly: true } },
    }));
    expect(markup).toContain("Bilder hinzufügen");
    expect(markup).toContain('type="file"');
    expect(markup).toContain("multiple");
    expect(markup).toContain("accept=\"image/jpeg,image/png,image/webp,image/gif\"");
    expect(markup).toContain("Beiträge werden vor der Veröffentlichung geprüft.");
  });

  it("nutzt small als src, srcSet mit medium und kennzeichnet ausstehende eigene Beiträge", () => {
    const markup = render(element({
      items: [item({ contributor: { isOwn: true, state: "pending" }, title: "Mein Bild" })],
      actions: { upload: { allowed: true, afterUpload: "quarantine" }, moderate: { allowed: true } },
    }));

    expect(markup).toContain('src="/api/v1/tags/ab12cd/items/1850000000000001/media?variant=small"');
    expect(markup).toContain("variant=small 480w");
    expect(markup).toContain("variant=medium 1600w");
    expect(markup).toContain("Wartet auf Freigabe");
    expect(markup).toContain("Dein Beitrag");
    expect(markup).toContain("Freigeben");
    expect(markup).toContain("Ablehnen");
  });

  it("blendet Löschen für fremde Beiträge bei ownOnly aus", () => {
    const foreign = render(element({
      items: [item({ contributor: { isOwn: false, state: "approved" } })],
      actions: { delete: { allowed: true, ownOnly: true } },
    }));
    expect(foreign).not.toContain(">Löschen</button>");

    const own = render(element({
      items: [item({ contributor: { isOwn: true, state: "approved" } })],
      actions: { delete: { allowed: true, ownOnly: true } },
    }));
    expect(own).toContain(">Löschen</button>");
  });
});
