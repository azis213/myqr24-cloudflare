import type { ReactNode } from "react";
import { RichText } from "./RichTextView";
import { headingText } from "./richtext";
import type { ViewBlock, ViewContent, ViewDocument, ViewItem, ViewMediaResolver, ViewSlot } from "./types";

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" && value.length > 0 ? value : fallback;

const safeHttps = (value: unknown): string | undefined =>
  typeof value === "string" && /^https:\/\//i.test(value) ? value : undefined;

const safeMediaUrl = (value: unknown): string | undefined =>
  typeof value === "string" && (/^https:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//")))
    ? value
    : undefined;

const urlOf = (item: ViewItem, resolver?: ViewMediaResolver): string | undefined =>
  safeMediaUrl(resolver?.(item)) ?? safeMediaUrl(item.url);

function slotCapacity(slots: ViewSlot[] | undefined, accepts: string): number | undefined {
  const slot = (slots ?? []).find((entry) => (entry.accepts ?? []).includes(accepts));
  return typeof slot?.max === "number" && slot.max > 0 ? Math.min(12, Math.round(slot.max)) : undefined;
}

/** Deterministische Datumsanzeige (`JJJJ-MM-TT` → `TT.MM.JJJJ`). */
const formatIsoDate = (iso: string): string => iso.split("-").reverse().join(".");

/** Überschrift nur, wenn der RichText keine eigene mitbringt (kein doppelter Titel). */
function Title({ content, fallback }: { content?: ViewContent; fallback: string }) {
  if (headingText(content)) return null;
  return <h2 className="tcv-title">{fallback}</h2>;
}

export function Figure({
  item,
  mediaResolver,
  className,
}: {
  item: ViewItem;
  mediaResolver?: ViewMediaResolver;
  className?: string;
}) {
  const url = urlOf(item, mediaResolver);
  if (!url) return null;
  return (
    <figure className={className ?? "tcv-media"}>
      <img src={url} alt={item.alt ?? item.caption ?? ""} loading="lazy" />
      {item.caption || item.downloadable ? (
        <figcaption>
          {item.caption ? <span>{item.caption}</span> : null}
          {item.downloadable ? (
            <a href={url} download rel="noreferrer">
              Bild öffnen
            </a>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

export function BlockBody({
  block,
  document,
  items,
  mediaResolver,
}: {
  block: ViewBlock;
  document: ViewDocument;
  items: ViewItem[];
  mediaResolver?: ViewMediaResolver;
}): ReactNode {
  const payload = block.payload ?? {};
  const content = block.content;

  switch (block.type) {
    case "hero":
      return (
        <div className="tcv-hero">
          {items[0] ? <Figure item={items[0]} mediaResolver={mediaResolver} className="tcv-hero-image" /> : null}
          {content ? <RichText content={content} /> : <h1 className="tcv-title">{text(document.tag?.displayName)}</h1>}
        </div>
      );
    case "callout": {
      const tone = text(payload.tone, "info");
      const safeTone = tone === "notice" || tone === "safety" ? tone : "info";
      return (
        <div className={`tcv-callout tcv-callout-${safeTone}`}>
          <RichText content={content} />
        </div>
      );
    }
    case "notice":
      return (
        <aside className="tcv-notice">
          <p className="tcv-eyebrow">Hinweis</p>
          <RichText content={content} />
        </aside>
      );
    case "gallery":
      return <GalleryBlock block={block} items={items} mediaResolver={mediaResolver} />;
    case "documents":
      return <DocumentsBlock block={block} items={items} mediaResolver={mediaResolver} />;
    case "external-link":
      return <ExternalLinkBlock block={block} />;
    case "image":
      return <SingleMediaBlock block={block} items={items} mediaResolver={mediaResolver} kind="image" />;
    case "document":
      return <SingleMediaBlock block={block} items={items} mediaResolver={mediaResolver} kind="document" />;
    case "finder-form":
      return (
        <FeatureBlock
          block={block}
          items={items}
          mediaResolver={mediaResolver}
          label="Fund melden"
          hint="Die Meldung wird über den myQR24-Dienst bereitgestellt."
        />
      );
    case "contact":
      return (
        <FeatureBlock
          block={block}
          items={items}
          mediaResolver={mediaResolver}
          label="Kontakt"
          hint="Der Kontakt erfolgt über eine serverseitige Vermittlung."
        />
      );
    case "maintenance":
      return <MaintenanceBlock block={block} items={items} />;
    default:
      return <RichText content={content} />;
  }
}

function GalleryBlock({
  block,
  items,
  mediaResolver,
}: {
  block: ViewBlock;
  items: ViewItem[];
  mediaResolver?: ViewMediaResolver;
}) {
  const name = headingText(block.content) ?? text(block.payload?.name, "Galerie");
  const capacity = slotCapacity(block.slots, "image");
  return (
    <section className="tcv-section">
      {headingText(block.content) ? null : <h2 className="tcv-title">{name}</h2>}
      <RichText content={block.content} />
      {items.length === 0 ? (
        <p className="tcv-empty">Noch keine Bilder{capacity ? ` · max. ${capacity}` : ""}</p>
      ) : (
        <div className="tcv-gallery">
          {items.map((item) => (
            <Figure key={item.id} item={item} mediaResolver={mediaResolver} />
          ))}
        </div>
      )}
    </section>
  );
}

function DocumentsBlock({
  block,
  items,
  mediaResolver,
}: {
  block: ViewBlock;
  items: ViewItem[];
  mediaResolver?: ViewMediaResolver;
}) {
  const layout = text(block.payload?.view, "list") === "icons" ? "icons" : "list";
  return (
    <section className="tcv-section">
      <Title content={block.content} fallback="Dokumente" />
      <RichText content={block.content} />
      {items.length === 0 ? (
        <p className="tcv-empty">Noch keine Dokumente</p>
      ) : (
        <ul className={`tcv-doc-list tcv-doc-${layout}`}>
          {items.map((item) => {
            const href = safeHttps(item.url) ?? safeHttps(mediaResolver?.(item));
            const body = (
              <>
                <span className="tcv-doc-kind">{text(item.description, "Dokument")}</span>
                <strong>{item.title ?? item.id}</strong>
                <small>{item.availableLabel ?? "Öffnen"}</small>
              </>
            );
            return (
              <li key={item.id}>
                {href ? (
                  <a className="tcv-doc" href={href} target="_blank" rel="noreferrer">
                    {body}
                  </a>
                ) : (
                  <span className="tcv-doc" aria-disabled="true">
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ExternalLinkBlock({ block }: { block: ViewBlock }) {
  const payload = block.payload ?? {};
  const href = safeHttps(payload.url);
  const label = text(payload.label) || headingText(block.content) || "Weitere Informationen";
  return (
    <section className="tcv-section">
      <p className="tcv-eyebrow">Externer Inhalt</p>
      <h2 className="tcv-title">{label}</h2>
      <RichText content={block.content} />
      {href ? (
        <a className="tcv-button" href={href} target="_blank" rel="noreferrer">
          Link öffnen <span aria-hidden="true">↗</span>
        </a>
      ) : (
        <p className="tcv-empty">Kein Link hinterlegt.</p>
      )}
    </section>
  );
}

function SingleMediaBlock({
  block,
  items,
  mediaResolver,
  kind,
}: {
  block: ViewBlock;
  items: ViewItem[];
  mediaResolver?: ViewMediaResolver;
  kind: "image" | "document";
}) {
  const first = items[0];
  if (!first) {
    return (
      <section className="tcv-section">
        <RichText content={block.content} />
        <p className="tcv-empty">{kind === "image" ? "Bild folgt" : "Dokument folgt"}</p>
      </section>
    );
  }
  return (
    <section className="tcv-section">
      <RichText content={block.content} />
      {kind === "image" ? (
        urlOf(first, mediaResolver) ? (
          <Figure item={first} mediaResolver={mediaResolver} />
        ) : (
          <p className="tcv-empty">Bild nicht verfügbar.</p>
        )
      ) : (
        <div className="tcv-doc-card">
          <span className="tcv-doc-kind">{text(first.description, "Dokument")}</span>
          <strong>{first.title ?? first.id}</strong>
          {first.availableLabel ? <small>{first.availableLabel}</small> : null}
        </div>
      )}
    </section>
  );
}

function FeatureBlock({
  block,
  items,
  mediaResolver,
  label,
  hint,
}: {
  block: ViewBlock;
  items: ViewItem[];
  mediaResolver?: ViewMediaResolver;
  label: string;
  hint: string;
}) {
  return (
    <section className="tcv-section">
      <Title content={block.content} fallback={label} />
      <RichText content={block.content} />
      <p className="tcv-hint" role="note">
        {hint}
      </p>
      {items.length > 0 ? (
        <div className="tcv-gallery">
          {items.map((item) => (
            <Figure key={item.id} item={item} mediaResolver={mediaResolver} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function MaintenanceBlock({ block, items }: { block: ViewBlock; items: ViewItem[] }) {
  const byYear = text(block.payload?.groupBy, "none") === "year";
  const groups = byYear
    ? items.reduce<Array<{ year: string; entries: ViewItem[] }>>((accumulator, item) => {
        const year = (item.date ?? "").slice(0, 4);
        const group = accumulator.find((entry) => entry.year === year);
        if (group) group.entries.push(item);
        else accumulator.push({ year, entries: [item] });
        return accumulator;
      }, [])
    : [{ year: "", entries: items }];

  return (
    <section className="tcv-section">
      <Title content={block.content} fallback="Wartungshistorie" />
      <RichText content={block.content} />
      {items.length === 0 ? (
        <p className="tcv-empty">Noch keine Wartungseinträge</p>
      ) : (
        groups.map((group) => (
          <section className="tcv-maint-group" key={group.year || "all"}>
            {group.year ? <h3 className="tcv-maint-year">{group.year}</h3> : null}
            <ul className="tcv-maint-list">
              {group.entries.map((entry) => (
                <li className={`tcv-maint-entry status-${entry.status ?? "done"}`} key={entry.id}>
                  <time dateTime={entry.date}>{entry.date ? formatIsoDate(entry.date) : ""}</time>
                  <span className="tcv-maint-title">{entry.title ?? entry.id}</span>
                  {entry.technician ? <span className="tcv-credit">{entry.technician}</span> : null}
                  {entry.summary ? <p>{entry.summary}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}
