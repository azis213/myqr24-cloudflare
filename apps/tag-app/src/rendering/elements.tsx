import type { ReactNode } from "react";
import type { TagRenderElement } from "./types";
import { RichText } from "./RichText";
import { MediaGallery } from "./MediaGallery";
import { DocumentList } from "./DocumentList";
import { elementSurfaceStyle, headingStyle } from "./theme";
import { selectItems } from "./items";
import { asArray, asText, asTrimmedText, externalUrl, mediaUrl } from "./values";

/**
 * Element-Renderer des TAG-Dokuments.
 *
 * Jede Komponente bekommt genau ein normalisiertes Element und gibt ein
 * eigenständiges Panel zurück. Damit ist ein Element auch einzeln
 * wiederverwendbar (Startseite, Vorschau, kuenftige Detailseiten).
 */
export interface ElementProps {
  element: TagRenderElement;
}

/** Klartext-Absätze der API-Projektion als Fallback ohne RichText. */
function plainParagraphs(element: TagRenderElement): string[] {
  return asArray<unknown>((element as Record<string, unknown>).paragraphs)
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

function richTextFallback(element: TagRenderElement, fallback?: ReactNode): ReactNode {
  const paragraphs = plainParagraphs(element);
  if (paragraphs.length > 0) return <>{paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</>;
  const text = element.text ?? element.description ?? element.subtitle;
  if (text) return <p>{text}</p>;
  return fallback ?? null;
}

function rootClassName(element: TagRenderElement, base: string): string {
  return `${base} tag-element tag-element-${element.blockType}`;
}

export function HeroElement({ element }: ElementProps) {
  const image = mediaUrl(element.imageUrl) ?? mediaUrl(element.items?.[0]?.mediaUrl);
  const heading = asTrimmedText(element.title);
  const style = elementSurfaceStyle(element.style);

  return (
    <section className={rootClassName(element, "vault-hero")} style={style} data-element-id={element.elementId}>
      {image && <img src={image} alt="" className="hero-image" loading="lazy" />}
      <div className="hero-overlay">
        <p className="eyebrow">myQR24 TAG</p>
        {heading && <h1 style={headingStyle(element.style)}>{heading}</h1>}
        <RichText content={element.content} fallback={richTextFallback(element)} />
      </div>
    </section>
  );
}

export function TextElement({ element }: ElementProps) {
  const heading = asTrimmedText(element.title);
  return (
    <section className={rootClassName(element, "content-card text-block")} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      {heading && <h2 style={headingStyle(element.style)}>{heading}</h2>}
      <RichText content={element.content} fallback={richTextFallback(element)} />
    </section>
  );
}

export function CalloutElement({ element }: ElementProps) {
  const tone = element.tone === "notice" || element.tone === "safety" ? element.tone : "info";
  const heading = asTrimmedText(element.title);
  return (
    <aside className={`callout callout-${tone} tag-element tag-element-${element.blockType}`} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      {heading && <h2 style={headingStyle(element.style)}>{heading}</h2>}
      <RichText content={element.content} fallback={richTextFallback(element)} />
    </aside>
  );
}

export function GalleryElement({ element }: ElementProps) {
  return <div className="tag-element" data-element-id={element.elementId}><MediaGallery element={element} /></div>;
}

export function DocumentsElement({ element }: ElementProps) {
  const heading = asTrimmedText(element.title);
  return (
    <section className={rootClassName(element, "content-card document-block")} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      {heading && <h2 style={headingStyle(element.style)}>{heading}</h2>}
      {asTrimmedText(element.description) && <p>{element.description}</p>}
      <DocumentList element={element} />
    </section>
  );
}

export function ExternalLinkElement({ element }: ElementProps) {
  const href = externalUrl(element.url);
  const label = asTrimmedText(element.label) ?? asTrimmedText(element.title) ?? "Weitere Informationen";
  return (
    <section className={rootClassName(element, "content-card external-link-block")} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      <p className="eyebrow">Externer Inhalt</p>
      <h2 style={headingStyle(element.style)}>{label}</h2>
      {asTrimmedText(element.description) && <p>{element.description}</p>}
      {href && <a className="button button-secondary" href={href} rel="noreferrer" target="_blank">Link öffnen <span aria-hidden="true">↗</span></a>}
    </section>
  );
}import type { RenderMaintenanceEntry } from "./types";

export function ImageElement({ element }: ElementProps) {
  const [item] = selectItems(element.items, "image", "single");
  const url = mediaUrl(item?.mediaUrl) ?? mediaUrl(element.imageUrl);
  const heading = asTrimmedText(element.title);
  const caption = asTrimmedText(item?.title) ?? asTrimmedText(element.description);

  return (
    <section className={rootClassName(element, "content-card item-block")} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      {heading && <h2 style={headingStyle(element.style)}>{heading}</h2>}
      {url ? (
        <figure className="single-media">
          <img src={url} alt={asTrimmedText(item?.altText) ?? heading ?? "Bild aus diesem TAG"} loading="lazy" />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      ) : (
        <div className="slot-placeholder" aria-label="Bild folgt. Ein Bild möglich.">
          <p className="empty-state">Bild folgt <small>(Bild: max. 1)</small></p>
          <div className="item-skeletons"><span className="item-skeleton" aria-hidden="true">+</span></div>
        </div>
      )}
    </section>
  );
}

export function DocumentElement({ element }: ElementProps) {
  const heading = asTrimmedText(element.title);
  return (
    <section className={rootClassName(element, "content-card document-block")} style={elementSurfaceStyle(element.style)} data-element-id={element.elementId}>
      <h2 style={headingStyle(element.style)}>{heading ?? "Dokument"}</h2>
      {asTrimmedText(element.description) && <p>{element.description}</p>}
      <DocumentList element={element} />
    </section>
  );
}

export function DividerElement({ element }: ElementProps) {
  return (
    <hr
      aria-label={asTrimmedText(element.title) ?? "Abschnittstrenner"}
      className={rootClassName(element, "block-divider")}
      data-element-id={element.elementId}
    />
  );
}

export function NoticeElement({ element }: ElementProps) {
  const urgency = asText(element.options.urgency, "normal");
  const heading = asTrimmedText(element.title);
  return (
    <aside
      className={rootClassName(element, "content-card notice-block")}
      data-element-id={element.elementId}
      data-urgency={urgency}
      style={elementSurfaceStyle(element.style)}
    >
      <p className="eyebrow">Hinweis</p>
      {heading && <h2 style={headingStyle(element.style)}>{heading}</h2>}
      <RichText content={element.content} fallback={richTextFallback(element, <p>Weitere Hinweise folgen.</p>)} />
    </aside>
  );
}

export function FinderFormElement({ element }: ElementProps) {
  const channel = asText(element.options.channel, "server-mediated");
  const heading = asTrimmedText(element.title);
  return (
    <section className={rootClassName(element, "content-card notice-block")} data-element-id={element.elementId} data-channel={channel}>
      <h2 style={headingStyle(element.style)}>{heading ?? "Fund melden"}</h2>
      <p>{asTrimmedText(element.description) ?? "Die sichere Meldung wird über den myQR24-Dienst bereitgestellt."}</p>
      <span className="slot-status">Meldungsformular wird serverseitig bereitgestellt · Kanal: {channel}</span>
    </section>
  );
}

export function ContactElement({ element }: ElementProps) {
  const method = asText(element.options.method, "form");
  const heading = asTrimmedText(element.title);
  return (
    <section className={rootClassName(element, "content-card notice-block")} data-element-id={element.elementId} data-method={method}>
      <h2 style={headingStyle(element.style)}>{heading ?? "Kontakt"}</h2>
      <p>{asTrimmedText(element.description) ?? "Kontaktdaten werden nur nach Berechtigungsprüfung bereitgestellt."}</p>
      <span className="slot-status">Kontaktweg: {method === "form" ? "Formular" : method}</span>
    </section>
  );
}

function formatDate(value: string, locale: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(parsed));
  } catch {
    return value;
  }
}

export function MaintenanceElement({ element }: ElementProps) {
  const entries = asArray<RenderMaintenanceEntry>(element.maintenance)
    .filter((entry) => entry && typeof entry === "object");
  const locale = asText(element.options.dateFormat, "de-DE");
  const heading = asTrimmedText(element.title);

  return (
    <section className={rootClassName(element, "content-card maintenance-block")} data-element-id={element.elementId} style={elementSurfaceStyle(element.style)}>
      <h2 style={headingStyle(element.style)}>{heading ?? "Wartungshistorie"}</h2>
      {asTrimmedText(element.description) && <p>{element.description}</p>}
      {entries.length > 0 ? (
        <ul className="maintenance-list">
          {entries.map((entry, index) => (
            <li key={entry.contentId ?? `entry-${index}`}>
              <strong>{asTrimmedText(entry.title) ?? asTrimmedText(entry.summary) ?? "Wartung"}</strong>
              <span>
                {asTrimmedText(entry.date) && formatDate(String(entry.date), locale)}
                {asTrimmedText(entry.technician) && ` · ${entry.technician}`}
              </span>
              {asTrimmedText(entry.summary) && <p>{entry.summary}</p>}
              {asTrimmedText(entry.status) && <small>{entry.status}</small>}
            </li>
          ))}
        </ul>
      ) : (
        <p>Es sind noch keine öffentlichen Wartungseinträge verfügbar.</p>
      )}
    </section>
  );
}