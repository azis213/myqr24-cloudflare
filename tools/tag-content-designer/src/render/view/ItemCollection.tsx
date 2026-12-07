import { useEffect, useState } from "react";
import { ItemToolbar } from "./ItemToolbar";
import {
  actionAllowed,
  actionEnabled,
  actionEvent,
  applyFilter,
  columnsFor,
  countLabel,
  groupItems,
  itemOptions,
  itemUrl,
} from "./items";
import type {
  ViewActionEvent,
  ViewBlock,
  ViewBreakpoint,
  ViewItem,
  ViewItemFilter,
  ViewItemLayout,
  ViewItemOrder,
  ViewMediaResolver,
  ViewPrincipal,
} from "./types";

/**
 * Galerie und Dokumentenliste: Leiste (Filter/Sortierung), Darstellung als
 * Grid, Liste, Symbole oder Zeitleiste, Aktionsknöpfe je Rolle.
 *
 * Rein darstellend: Upload, Löschen und Download werden über `onAction`
 * gemeldet. Ob das echt hochlädt (Live-Ansicht) oder nur simuliert (Designer),
 * entscheidet die Hülle.
 */
export function ItemCollection({
  block,
  items,
  kind,
  breakpoint,
  mediaResolver,
  principal,
  onAction,
  emptyText,
}: {
  block: ViewBlock;
  items: ViewItem[];
  kind: "image" | "document";
  breakpoint: ViewBreakpoint;
  mediaResolver?: ViewMediaResolver;
  principal: ViewPrincipal;
  onAction?: (event: ViewActionEvent) => void;
  emptyText: string;
}) {
  const options = itemOptions(block);
  const [filter, setFilter] = useState<ViewItemFilter>(options.toolbar.defaultFilter);
  const [order, setOrder] = useState<ViewItemOrder>(options.toolbar.defaultOrder);

  // Der Autor kann Filter/Sortierung im Inspector ändern – die Ansicht folgt.
  useEffect(() => {
    setFilter(options.toolbar.defaultFilter);
    setOrder(options.toolbar.defaultOrder);
  }, [options.toolbar.defaultFilter, options.toolbar.defaultOrder]);

  const canUpload = actionEnabled(block.actions?.upload, principal);
  // Grundsätzlich erlaubt? Den Eigenbesitz prüft `canDeleteItem` je Item.
  const canDelete = actionEnabled(block.actions?.delete, principal);
  const groups = groupItems(applyFilter(items, filter), { layout: options.layout, groupBy: options.groupBy, order });
  const layout: ViewItemLayout = options.layout;
  const columns = columnsFor(options.columns, breakpoint);

  const canDeleteItem = (item: ViewItem) =>
    canDelete && actionAllowed(block.actions?.delete, principal, { isOwn: item.contributor?.isOwn });

  const uploadButton = canUpload ? (
    <button
      type="button"
      className="tcv-btn tcv-btn-primary"
      data-action="upload"
      onClick={() => onAction?.(actionEvent(block, "upload"))}
    >
      {kind === "image" ? "Bilder hinzufügen" : "Dokument hinzufügen"}
    </button>
  ) : null;

  const deleteButton = (item: ViewItem) =>
    canDeleteItem(item) ? (
      <button
        type="button"
        className="tcv-item-delete"
        data-action="delete"
        aria-label={kind === "image" ? "Bild löschen" : "Dokument löschen"}
        title="Löschen"
        onClick={() => onAction?.(actionEvent(block, "delete", item.id))}
      >
        ×
      </button>
    ) : null;

  if (items.length === 0) {
    return (
      <div className="tcv-collection">
        {uploadButton ? <div className="tcv-collection-actions">{uploadButton}</div> : null}
        <p className="tcv-empty">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="tcv-collection" data-layout={layout}>
      <ItemToolbar
        options={options}
        items={items}
        filter={filter}
        order={order}
        onFilter={setFilter}
        onOrder={setOrder}
        kind={kind}
        actions={uploadButton}
      />
      {groups.length === 0 ? (
        <p className="tcv-empty">
          {filter === "mine" ? "Noch keine eigenen Beiträge." : "Keine Einträge in dieser Ansicht."}
        </p>
      ) : (
        groups.map((group) => (
          <section className="tcv-item-group" key={group.key}>
            {group.label ? (
              <header className="tcv-item-group-head">
                <span className="tcv-item-group-label">{group.label}</span>
                {options.showCounts ? (
                  <span className="tcv-item-group-count">{countLabel(group.items.length, kind)}</span>
                ) : null}
              </header>
            ) : null}
            {kind === "image" ? (
              <div className="tcv-item-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                {group.items.map((item) => {
                  const url = itemUrl(item, mediaResolver);
                  const pending = item.contributor?.state === "pending";
                  return (
                    <figure className={pending ? "tcv-media is-pending" : "tcv-media"} key={item.id}>
                      {url ? (
                        <img src={url} alt={item.alt ?? item.caption ?? ""} loading="lazy" />
                      ) : (
                        <span className="tcv-media-missing" aria-hidden="true">
                          ▧
                        </span>
                      )}
                      {pending ? <span className="tcv-badge">wartet auf Freigabe</span> : null}
                      {deleteButton(item)}
                      {item.caption || item.contributor?.label ? (
                        <figcaption>
                          {item.caption ? <span>{item.caption}</span> : null}
                          {item.contributor?.label ? <span className="tcv-credit">{item.contributor.label}</span> : null}
                        </figcaption>
                      ) : null}
                    </figure>
                  );
                })}
              </div>
            ) : (
              <ul className={layout === "icons" ? "tcv-doc-list tcv-doc-icons" : "tcv-doc-list"}>
                {group.items.map((item) => {
                  const href = itemUrl(item, mediaResolver);
                  const pending = item.contributor?.state === "pending";
                  return (
                    <li className={pending ? "tcv-doc-row is-pending" : "tcv-doc-row"} key={item.id}>
                      <span className="tcv-doc-mark" aria-hidden="true">
                        ▤
                      </span>
                      <span className="tcv-doc-main">
                        <span className="tcv-doc-title">{item.title ?? item.id}</span>
                        <span className="tcv-doc-meta">
                          {[item.description, item.contributor?.label, item.availableLabel].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {href ? (
                        <a className="tcv-doc-open" href={href} target="_blank" rel="noreferrer">
                          Öffnen
                        </a>
                      ) : (
                        <span className="tcv-doc-open" aria-disabled="true">
                          Öffnen
                        </span>
                      )}
                      {deleteButton(item)}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))
      )}
    </div>
  );
}
