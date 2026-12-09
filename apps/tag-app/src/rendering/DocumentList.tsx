import type { RenderDocumentLink, TagRenderElement } from "./types";
import { selectItems, slotCapacity } from "./items";
import { externalUrl, mediaUrl } from "./values";

const KIND_LABELS: Record<string, string> = {
  menu: "Speisekarte",
  invitation: "Einladung",
  "thank-you": "Dankeschön",
  manual: "Anleitung",
  certificate: "Nachweis",
  other: "Dokument",
};

/** Ein Dokument-Eintrag: Upload-Item (Medien-API) oder Template-Dokument. */
export interface DocumentEntry {
  key: string;
  label: string;
  title: string;
  description?: string;
  /** `undefined` bedeutet: nicht verfügbar, es wird kein Link gerendert. */
  href?: string;
  action: string;
}

function kindLabel(kind: string | undefined): string {
  return (kind && KIND_LABELS[kind]) ?? KIND_LABELS.other;
}

export function documentEntries(element: TagRenderElement): DocumentEntry[] {
  const uploaded = selectItems(element.items, "document", element.displayMode).flatMap((item) => {
    const href = mediaUrl(item.mediaUrl);
    return [{
      key: `item-${item.contentId}`,
      label: "Datei",
      title: item.title || item.filename || "Dokument",
      ...(item.filename ? { description: item.filename } : {}),
      ...(href ? { href } : {}),
      action: "Oeffnen",
    }];
  });

  const staticDocuments = element.documents.map((entry: RenderDocumentLink) => ({
    key: entry.id,
    label: kindLabel(entry.kind),
    title: entry.title,
    ...(entry.description ? { description: entry.description } : {}),
    ...(externalUrl(entry.url) ? { href: externalUrl(entry.url) } : {}),
    action: entry.availableLabel ?? "Oeffnen",
  }));

  return [...uploaded, ...staticDocuments];
}

export function DocumentList({ element }: { element: TagRenderElement }) {
  const entries = documentEntries(element);
  const capacity = slotCapacity(element.slots, "document", 3);

  if (entries.length === 0) {
    return (
      <div className="slot-placeholder" aria-label={`Noch keine Dokumente. ${capacity} Dokumente möglich.`}>
        <p className="empty-state">Noch keine Dokumente <small>(Dokumente: max. {capacity})</small></p>
        <div className="item-skeletons">
          {Array.from({ length: Math.min(capacity, 6) }, (_, index) => (
            <span className="item-skeleton" key={index} aria-hidden="true">PDF</span>
          ))}
        </div>
        <small className="slot-status">Inhalt folgt</small>
      </div>
    );
  }

  return (
    <div className="document-list">
      {entries.map((entry) => entry.href ? (
        <a className="document-card" href={entry.href} key={entry.key} rel="noreferrer" target="_blank">
          <span className="document-kind">{entry.label}</span>
          <strong>{entry.title}</strong>
          {entry.description && <span>{entry.description}</span>}
          <small>{entry.action}</small>
        </a>
      ) : (
        <article className="document-card" key={entry.key}>
          <span className="document-kind">{entry.label}</span>
          <strong>{entry.title}</strong>
          {entry.description && <span>{entry.description}</span>}
          <small>Nicht verfügbar</small>
        </article>
      ))}
    </div>
  );
}