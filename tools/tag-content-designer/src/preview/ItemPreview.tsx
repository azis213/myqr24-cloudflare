import { useRef, useState } from "react";
import type { TemplateElement } from "../domain/types";
import {
  applyFilter,
  columnsFor,
  countLabel,
  groupItems,
  isUploadCandidate,
  itemOptions,
  type ResolvedItemOptions,
} from "../render/view/items";
import type {
  ViewActionRule,
  ViewItem,
  ViewItemFilter,
  ViewItemOrder,
  ViewPrincipal,
} from "../render/view/types";

const FILTER_LABELS: Record<ViewItemFilter, string> = { all: "Alle", mine: "Meine" };
const ORDER_LABELS: Record<ViewItemOrder, string> = { latest: "Neueste", person: "Nach Person" };
const PRINCIPAL_LABELS: Record<ViewPrincipal, string> = { scanner: "Scanner", guest: "Gast", owner: "Owner" };

/** Übersetzt ein Template-Element in die Form, die die Renderer-Logik erwartet. */
function asBlock(element: TemplateElement) {
  return {
    elementId: element.elementId,
    type: element.elementType,
    payload: element.payload,
    ...(element.actions ? { actions: element.actions } : {}),
  };
}

/**
 * Design-Vorschau: Ein Knopf erscheint, sobald die Regel **aktiv** ist – unabhängig
 * von der simulierten Rolle. So sieht der Autor das vollständige Layout; welche
 * Rolle den Knopf später wirklich erhält, steht im Tooltip.
 */
export function previewActionEnabled(rule?: ViewActionRule): boolean {
  return !!rule && rule.enabled === true;
}

/** „Gast + Owner" bzw. „alle Rollen" für den Tooltip. */
export function ruleAudience(rule?: ViewActionRule): string {
  const principals = rule?.principals;
  if (!principals || principals.length === 0) return "alle Rollen";
  return principals.map((entry) => PRINCIPAL_LABELS[entry] ?? entry).join(" + ");
}

/** Tooltip für simulierte Knöpfe: nennt Rolle, Grenze und Freigabezustand. */
function simulationTitle(rule: ViewActionRule | undefined, action: string): string {
  const limit = rule?.maxItemsPerPrincipal;
  const quarantine = rule?.afterUpload === "quarantine" ? " · erscheint als „wartet auf Freigabe“" : "";
  return `${action} (Simulation – nur in der Vorschau) · Rolle: ${ruleAudience(rule)}${limit ? ` · max. ${limit} je Person` : ""}${quarantine}`;
}

/** Vorschau-Item aus einer gewählten Datei; die Objekt-URL lebt nur in dieser Sitzung. */
export function simulatedItem(file: File, kind: "image" | "document", rule?: ViewActionRule): ViewItem {
  const url = URL.createObjectURL(file);
  const contributor = {
    label: "Simuliert (Vorschau)",
    isOwn: true,
    ...(rule?.afterUpload === "quarantine" ? { state: "pending" as const } : { state: "ready" as const }),
  };
  const createdAt = new Date().toISOString();
  return kind === "image"
    ? { id: `sim-${url}`, kind: "image", url, alt: file.name, createdAt, contributor }
    : {
        id: `sim-${url}`,
        kind: "document",
        url,
        title: file.name,
        description: "Simuliert (Vorschau)",
        availableLabel: "Öffnen",
        createdAt,
        contributor,
      };
}

/** Gibt die Objekt-URL eines simulierten Items frei (kein Speicherleck beim Entfernen). */
export function releaseItem(item: ViewItem): void {
  if (item.url && item.url.startsWith("blob:")) URL.revokeObjectURL(item.url);
}

/** Verstecktes Dateifeld plus sichtbarer Knopf – Upload-Simulation der Vorschau. */
export function PreviewFileButton({
  rule,
  label,
  kind,
  onFiles,
}: {
  rule?: ViewActionRule;
  label: string;
  kind: "image" | "document";
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const accept = kind === "image" ? "image/jpeg,image/png,image/gif,image/webp" : "application/pdf,text/plain";
  return (
    <>
      <button
        type="button"
        className="tcp-btn"
        title={simulationTitle(rule, label)}
        onClick={() => input.current?.click()}
      >
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={rule?.maxItemsPerPrincipal !== 1}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []).filter((file) =>
            isUploadCandidate(file.name, rule?.acceptedTypes),
          );
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}

/** Upload-Knopf in der Vorschau – sichtbar, sobald die Regel aktiv ist. */
function UploadHint({
  element,
  kind,
  onFiles,
}: {
  element: TemplateElement;
  kind: "image" | "document";
  onFiles: (files: File[]) => void;
}) {
  const rule = element.actions?.upload;
  if (!previewActionEnabled(rule)) return null;
  return (
    <PreviewFileButton
      rule={rule}
      kind={kind}
      label={kind === "image" ? "Bilder hinzufügen" : "Dokument hinzufügen"}
      onFiles={onFiles}
    />
  );
}

/**
 * Aktionszeile für Einzelbild/Einzeldokument: „hochladen/ersetzen" und „löschen"
 * erscheinen unabhängig von der Rolle, damit das Layout vollständig prüfbar ist.
 */
export function PreviewActionBar({
  element,
  kind,
  hasItem,
  onFiles,
  onDelete,
}: {
  element: TemplateElement;
  kind: "image" | "document";
  hasItem: boolean;
  onFiles: (files: File[]) => void;
  onDelete: () => void;
}) {
  const uploadRule = element.actions?.upload;
  const deleteRule = element.actions?.delete;
  const canUpload = previewActionEnabled(uploadRule);
  const canDelete = previewActionEnabled(deleteRule) && hasItem;
  if (!canUpload && !canDelete) return null;
  const label = kind === "image"
    ? hasItem ? "Bild ersetzen" : "Bild hochladen"
    : hasItem ? "Dokument ersetzen" : "Dokument hochladen";
  return (
    <div className="tcp-actions">
      {canUpload ? <PreviewFileButton rule={uploadRule} kind={kind} label={label} onFiles={onFiles} /> : null}
      {canDelete ? (
        <button
          type="button"
          className="tcp-btn tcp-btn-quiet"
          title={simulationTitle(deleteRule, "Löschen")}
          onClick={onDelete}
        >
          Löschen
        </button>
      ) : null}
    </div>
  );
}

/**
 * Galerie/Dokumentenliste in der Editor-Vorschau.
 *
 * Die **Logik** (Filter, Reihenfolge, Gruppierung, Rollenprüfung) kommt aus
 * `src/render/view/items.ts` – also exakt dieselbe wie in der Ausgabe. Nur die
 * Optik ist Tool-eigen (`tcp-*`), und die Knöpfe sind Simulation.
 */
export function ItemPreview({
  element,
  items,
  kind,
  emptyLabel,
}: {
  element: TemplateElement;
  items: ViewItem[];
  kind: "image" | "document";
  emptyLabel: string;
}) {
  const options: ResolvedItemOptions = itemOptions(asBlock(element));
  const [filter, setFilter] = useState<ViewItemFilter>(options.toolbar.defaultFilter);
  const [order, setOrder] = useState<ViewItemOrder>(options.toolbar.defaultOrder);
  /** Nur in dieser Vorschau: selbst gewählte Dateien und entfernte Einträge. */
  const [added, setAdded] = useState<ViewItem[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);

  const uploadRule = element.actions?.upload;
  const deleteRule = element.actions?.delete;
  const canUpload = previewActionEnabled(uploadRule);
  const canDelete = previewActionEnabled(deleteRule);

  const displayed = [...added, ...items].filter((item) => !removed.includes(item.id));

  const addFiles = (files: File[]) => {
    const limit = uploadRule?.maxItemsPerPrincipal;
    const chosen = typeof limit === "number" && limit > 0 ? files.slice(0, limit) : files;
    const next = chosen.map((file) => simulatedItem(file, kind, uploadRule));
    setAdded((previous) => [...next, ...previous]);
  };

  const removeItem = (item: ViewItem) => {
    releaseItem(item);
    setAdded((previous) => previous.filter((entry) => entry.id !== item.id));
    setRemoved((previous) => (previous.includes(item.id) ? previous : [...previous, item.id]));
  };

  const uploadButton = canUpload ? <UploadHint element={element} kind={kind} onFiles={addFiles} /> : null;

  const deleteButton = (item: ViewItem) => {
    if (!canDelete) return null;
    // `guestScope: "ownOnly"` gilt je Eintrag – in der Vorschau sind eigene Beiträge markiert.
    if (deleteRule?.guestScope === "ownOnly" && item.contributor?.isOwn !== true) return null;
    return (
      <button
        type="button"
        className="tcp-item-delete"
        aria-label={kind === "image" ? "Bild löschen" : "Dokument löschen"}
        title={simulationTitle(deleteRule, "Löschen")}
        onClick={() => removeItem(item)}
      >
        ×
      </button>
    );
  };

  if (displayed.length === 0) {
    return (
      <div className="tcp-collection">
        {uploadButton ? <div className="tcp-collection-actions">{uploadButton}</div> : null}
        <div className="stub">{emptyLabel}</div>
      </div>
    );
  }

  const filters = options.toolbar.filters;
  const mineCount = displayed.filter((item) => item.contributor?.isOwn === true).length;
  const groups = groupItems(applyFilter(displayed, filter), {
    layout: options.layout,
    groupBy: options.groupBy,
    order,
  });
  const columns = columnsFor(options.columns, "desktop");

  return (
    <div className="tcp-collection" data-layout={options.layout}>
      <div className="tcp-toolbar">
        {filters.length > 1 ? (
          <div className="tcp-chips" role="tablist" aria-label="Filter (Vorschau)">
            {filters.map((entry) => (
              <button
                key={entry}
                type="button"
                role="tab"
                aria-selected={filter === entry}
                className={filter === entry ? "tcp-chip is-active" : "tcp-chip"}
                onClick={() => setFilter(entry)}
              >
                {FILTER_LABELS[entry]}
                {options.showCounts ? (
                  <span className="tcp-chip-count">{entry === "mine" ? mineCount : displayed.length}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : (
          <span className="tcp-toolbar-title">{countLabel(displayed.length, kind)}</span>
        )}
        <div className="tcp-toolbar-right">
          {uploadButton}
          {options.toolbar.orders.length > 1 ? (
            <div className="tcp-orders" role="group" aria-label="Sortierung (Vorschau)">
              {options.toolbar.orders.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  aria-pressed={order === entry}
                  className={order === entry ? "tcp-order is-active" : "tcp-order"}
                  onClick={() => setOrder(entry)}
                >
                  {ORDER_LABELS[entry]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="stub">{filter === "mine" ? "Noch keine eigenen Beiträge." : "Keine Einträge."}</div>
      ) : (
        groups.map((group) => (
          <div className="tcp-item-group" key={group.key}>
            {group.label ? (
              <div className="tcp-item-group-head">
                <span className="tcp-item-group-label">{group.label}</span>
                {options.showCounts ? (
                  <span className="tcp-item-group-count">{countLabel(group.items.length, kind)}</span>
                ) : null}
              </div>
            ) : null}
            <div className="tcp-item-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {group.items.map((item) =>
                kind === "image" ? (
                  <figure
                    className={item.contributor?.state === "pending" ? "tcp-item is-pending" : "tcp-item"}
                    key={item.id}
                  >
                    <img src={item.url} alt={item.alt ?? ""} loading="lazy" />
                    {item.contributor?.state === "pending" ? <span className="tcp-badge">wartet auf Freigabe</span> : null}
                    {deleteButton(item)}
                    {item.caption || item.contributor?.label ? (
                      <figcaption>
                        {item.caption ?? ""}
                        {item.contributor?.label ? <span className="tcp-credit">{item.contributor.label}</span> : null}
                      </figcaption>
                    ) : null}
                  </figure>
                ) : (
                  <div
                    className={item.contributor?.state === "pending" ? "tcp-doc-row is-pending" : "tcp-doc-row"}
                    key={item.id}
                  >
                    <span className="doc-icon">📄</span>
                    <span>{item.title ?? item.id}</span>
                    <span className="muted">{item.description ?? "Dokument"}</span>
                    {item.contributor?.label ? <span className="tcp-credit">{item.contributor.label}</span> : null}
                    <span className="doc-available">{item.availableLabel ?? "Öffnen"}</span>
                    {deleteButton(item)}
                  </div>
                ),
              )}
            </div>
          </div>
        ))
      )}
      {added.length > 0 ? (
        <p className="tcp-sim-note" role="note">
          {added.length === 1 ? "1 Eintrag" : `${added.length} Einträge`} nur in dieser Vorschau simuliert – nichts wird
          gespeichert.
        </p>
      ) : null}
    </div>
  );
}
