import type { ViewItem, ViewItemFilter, ViewItemOrder } from "./types";
import { availableFilters, countLabel, type ResolvedItemOptions } from "./items";

const FILTER_LABELS: Record<ViewItemFilter, string> = { all: "Alle", mine: "Meine" };
const ORDER_LABELS: Record<ViewItemOrder, string> = { latest: "Neueste", person: "Nach Person" };

/**
 * Leiste über Galerie/Dokumentenliste: Filter-Chips links (mit Zählern),
 * Sortier-Umschalter rechts – wie in der Vorlage („Alle 13 · Neueste | Nach
 * Person"). Sie erscheint nur, wenn es tatsächlich etwas zu wählen gibt.
 */
export function ItemToolbar({
  options,
  items,
  filter,
  order,
  onFilter,
  onOrder,
  kind,
  actions,
}: {
  options: ResolvedItemOptions;
  items: ViewItem[];
  filter: ViewItemFilter;
  order: ViewItemOrder;
  onFilter: (filter: ViewItemFilter) => void;
  onOrder: (order: ViewItemOrder) => void;
  kind: "image" | "document";
  actions?: React.ReactNode;
}) {
  const filters = availableFilters(options.toolbar.filters, items);
  const orders = options.toolbar.orders;
  const mineCount = items.filter((item) => item.contributor?.isOwn === true).length;

  return (
    <div className="tcv-toolbar">
      {filters.length > 1 ? (
        <div className="tcv-chips" role="tablist" aria-label="Filter">
          {filters.map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={filter === entry}
              className={filter === entry ? "tcv-chip is-active" : "tcv-chip"}
              onClick={() => onFilter(entry)}
            >
              {FILTER_LABELS[entry]}
              {options.showCounts ? (
                <span className="tcv-chip-count">
                  {entry === "mine" ? mineCount : items.length}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : (
        <span className="tcv-toolbar-title">{countLabel(items.length, kind)}</span>
      )}

      <div className="tcv-toolbar-right">
        {actions}
        {orders.length > 1 ? (
          <div className="tcv-orders" role="group" aria-label="Sortierung">
            {orders.map((entry) => (
              <button
                key={entry}
                type="button"
                aria-pressed={order === entry}
                className={order === entry ? "tcv-order is-active" : "tcv-order"}
                onClick={() => onOrder(entry)}
              >
                {ORDER_LABELS[entry]}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
