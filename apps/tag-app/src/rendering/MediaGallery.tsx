import { useRef, useState } from "react";
import type { TagRenderElement, TagRenderItem } from "./types";
import { selectItems, slotCapacity } from "./items";
import { mediaUrl } from "./values";
import { useTagRenderContext } from "./TagRenderContext";
import { deleteGalleryItem, moderateGalleryItem, uploadGalleryImages } from "../features/gallery/uploadGalleryImages";

/** Ein gerendertes Bild: aus einem Upload-Item oder aus dem Template-Payload. */
export interface GalleryEntry {
  key: string;
  /** Original (Download und Fallback). */
  url: string;
  /** Bevorzugte Anzeigeadresse (`small`, sonst Original). */
  src?: string;
  /** Varianten für `srcset` (Spezifikation §8.1). */
  srcSet?: string;
  sizes?: string;
  alt: string;
  caption?: string;
  downloadable: boolean;
  /** Upload-Item: Adresse für Löschen/Moderation. */
  contentId?: string;
  pending: boolean;
  isOwn: boolean;
  state?: "pending" | "approved" | "rejected";
}

/**
 * Bilder eines Elements in Anzeigereihenfolge. Hochgeladene Items stehen vor
 * statischen Template-Bildern; unbrauchbare URLs werden verworfen.
 */
export function mediaEntries(element: TagRenderElement): GalleryEntry[] {
  const uploaded = selectItems(element.items, "image", element.displayMode).flatMap((item: TagRenderItem) => {
    const url = mediaUrl(item.mediaUrl);
    if (!url) return [];
    const small = mediaUrl(item.variants?.small);
    const medium = mediaUrl(item.variants?.medium);
    const srcSet = [small && `${small} 480w`, medium && `${medium} 1600w`].filter(Boolean).join(", ");
    const alt = item.altText || item.title || "Bild aus diesem TAG";
    const state = item.contributor?.state;
    return [{
      key: `item-${item.contentId}`,
      url,
      ...(small ? { src: small } : {}),
      ...(srcSet ? { srcSet } : {}),
      ...(srcSet ? { sizes: "(min-width: 48rem) 18rem, 45vw" } : {}),
      alt,
      ...(item.title ? { caption: item.title } : {}),
      downloadable: true,
      contentId: item.contentId,
      pending: state === "pending",
      isOwn: item.contributor?.isOwn === true,
      ...(state ? { state } : {}),
    }];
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
      pending: false,
      isOwn: false,
    }];
  });

  return [...uploaded, ...staticImages];
}

export interface MediaGalleryProps {
  element: TagRenderElement;
  /** Ueberschrift entfaellt, wenn das Element selbst schon eine zeigt. */
  showHeading?: boolean;
}

/**
 * Bildraster eines Elements inklusive Leerzustand und Upload.
 *
 * Der Button erscheint nur, wenn die **API** `actions.upload.allowed` liefert
 * (Template-Regel × Prinzipal × Restkapazität). Die Bildauswahl ist ein Codepfad
 * für Gerät (Fotoauswahl) und Desktop (Dateidialog): `multiple` + `accept`.
 */
export function MediaGallery({ element, showHeading = true }: MediaGalleryProps) {
  const { tagId, refreshItems } = useTagRenderContext();
  const entries = mediaEntries(element);
  const capacity = slotCapacity(element.slots, "image", 6);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();

  const upload = element.actions?.upload;
  const canUpload = upload?.allowed === true && typeof tagId === "string" && typeof refreshItems === "function";
  const remove = element.actions?.delete;
  const canModerate = element.actions?.moderate?.allowed === true;

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0 || !tagId || !refreshItems) return;
    setBusy(true);
    setError(undefined);
    setStatus("Bilder werden vorbereitet …");
    try {
      const result = await uploadGalleryImages({
        tagId,
        elementId: element.elementId,
        files: Array.from(files),
        onProgress: (progress) => {
          if (progress.phase === "preparing" || progress.phase === "uploading") {
            setStatus(`${progress.index + 1} von ${progress.total}: ${progress.filename}`);
          }
        },
      });
      if (result.failed.length > 0) setError(result.failed[0].message);
      if (result.uploaded > 0) {
        setStatus(result.uploaded === 1 ? "Bild hinzugefügt." : `${result.uploaded} Bilder hinzugefügt.`);
        await refreshItems(element.elementId);
      } else if (result.failed.length === 0) {
        setStatus(undefined);
      }
    } catch {
      setError("Die Bilder konnten nicht hochgeladen werden.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleDelete(contentId: string) {
    if (!tagId || !refreshItems) return;
    setBusy(true);
    setError(undefined);
    const ok = await deleteGalleryItem(tagId, contentId);
    if (!ok) setError("Der Beitrag konnte nicht entfernt werden.");
    else await refreshItems(element.elementId);
    setBusy(false);
  }

  async function handleModerate(contentId: string, decision: "approve" | "reject") {
    if (!tagId || !refreshItems) return;
    setBusy(true);
    setError(undefined);
    const ok = await moderateGalleryItem(tagId, contentId, decision);
    if (!ok) setError("Die Moderation ist fehlgeschlagen.");
    else await refreshItems(element.elementId);
    setBusy(false);
  }

  return (
    <section className="content-card gallery-block">
      {showHeading && element.title && <h2>{element.title}</h2>}

      {entries.length > 0 ? (
        <div className="gallery-grid">
          {entries.map((entry) => {
            const deletable = Boolean(entry.contentId)
              && remove?.allowed === true
              && (!remove.ownOnly || entry.isOwn || canModerate);
            return (
              <figure className={entry.pending ? "gallery-item is-pending" : "gallery-item"} key={entry.key}>
                <img
                  alt={entry.alt}
                  decoding="async"
                  loading="lazy"
                  {...(entry.sizes ? { sizes: entry.sizes } : {})}
                  {...(entry.srcSet ? { srcSet: entry.srcSet } : {})}
                  src={entry.src ?? entry.url}
                />
                <figcaption>
                  {entry.caption && <span>{entry.caption}</span>}
                  {entry.state === "pending" && <span className="gallery-badge">Wartet auf Freigabe</span>}
                  {entry.isOwn && <span className="gallery-badge">Dein Beitrag</span>}
                  {entry.downloadable && (
                    <a href={entry.url} download rel="noreferrer" target="_blank">Bild öffnen / herunterladen</a>
                  )}
                  {(deletable || (canModerate && entry.pending && entry.contentId)) && (
                    <span className="gallery-item-actions">
                      {canModerate && entry.pending && entry.contentId && (
                        <>
                          <button disabled={busy} onClick={() => void handleModerate(entry.contentId!, "approve")} type="button">Freigeben</button>
                          <button disabled={busy} onClick={() => void handleModerate(entry.contentId!, "reject")} type="button">Ablehnen</button>
                        </>
                      )}
                      {deletable && (
                        <button disabled={busy} onClick={() => void handleDelete(entry.contentId!)} type="button">Löschen</button>
                      )}
                    </span>
                  )}
                </figcaption>
              </figure>
            );
          })}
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

      {canUpload && (
        <div className="gallery-actions">
          <input
            accept="image/jpeg,image/png,image/webp,image/gif"
            aria-label="Bilder auswählen"
            hidden
            multiple
            onChange={(event) => void handleFiles(event.target.files)}
            ref={inputRef}
            type="file"
          />
          <button
            className="button button-primary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            type="button"
          >
            {busy ? "Upload läuft …" : "Bilder hinzufügen"}
          </button>
          {upload?.afterUpload === "quarantine" && (
            <p className="gallery-hint">Beiträge werden vor der Veröffentlichung geprüft.</p>
          )}
        </div>
      )}

      {(status || error) && (
        <p className={error ? "error-text" : "slot-status"} role={error ? "alert" : "status"}>
          {error ?? status}
        </p>
      )}
    </section>
  );
}