import type { TagRenderElement } from "./types";
import { selectItems, slotCapacity } from "./items";
import { mediaUrl } from "./values";

/** Ein gerendertes Bild: aus einem Upload-Item oder aus dem Template-Payload. */
export interface GalleryEntry {
  key: string;
  url: string;
  alt: string;
  caption?: string;
  downloadable: boolean;
}

/**
 * Bilder eines Elements in Anzeigereihenfolge. Hochgeladene Items stehen vor
 * statischen Template-Bildern; unbrauchbare URLs werden verworfen.
 */
export function mediaEntries(element: TagRenderElement): GalleryEntry[] {
  const uploaded = selectItems(element.items, "image", element.displayMode).flatMap((item) => {
    const url = mediaUrl(item.mediaUrl);
    if (!url) return [];
    const alt = item.altText || item.title || "Bild aus diesem TAG";
    return [{ key: `item-${item.contentId}`, url, alt, ...(item.title ? { caption: item.title } : {}), downloadable: true }];
  });

  const staticImages = element.images.flatMap((media, index) => {
    const url = mediaUrl(media.url);
    if (!url) return [];
    return [{
      key: media.id ?? `media-${index}`,
      url,
      alt: media.alt || "Bild aus diesem TAG",
      ...(media.caption ? { caption: media.caption } : {}),
      downloadable: media.downloadable === true,
    }];
  });

  return [...uploaded, ...staticImages];
}

export interface MediaGalleryProps {
  element: TagRenderElement;
  /** Ueberschrift entfaellt, wenn das Element selbst schon eine zeigt. */
  showHeading?: boolean;
}

/** Bildraster eines Elements inklusive Leerzustand mit Slot-Kapazitaet. */
export function MediaGallery({ element, showHeading = true }: MediaGalleryProps) {
  const entries = mediaEntries(element);
  const capacity = slotCapacity(element.slots, "image", 6);

  return (
    <section className="content-card gallery-block">
      {showHeading && element.title && <h2>{element.title}</h2>}
      {entries.length > 0 ? (
        <div className="gallery-grid">
          {entries.map((entry) => (
            <figure key={entry.key}>
              <img src={entry.url} alt={entry.alt} loading="lazy" />
              {(entry.caption || entry.downloadable) && (
                <figcaption>
                  {entry.caption && <span>{entry.caption}</span>}
                  {entry.downloadable && (
                    <a href={entry.url} download rel="noreferrer" target="_blank">Bild öffnen / herunterladen</a>
                  )}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      ) : (
        <div className="slot-placeholder" aria-label={`Noch keine Bilder. ${capacity} Bilder möglich.`}>
          <p className="empty-state">Noch keine Bilder <small>(Bilder: max. {capacity})</small></p>
          <div className="item-skeletons">
            {Array.from({ length: Math.min(capacity, 6) }, (_, index) => (
              <span className="item-skeleton" key={index} aria-hidden="true">+</span>
            ))}
          </div>
          <small className="slot-status">Inhalt folgt</small>
        </div>
      )}
    </section>
  );
}