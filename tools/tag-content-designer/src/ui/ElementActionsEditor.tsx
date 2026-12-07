import type { ActionRule, ElementActions, Principal, TemplateElement } from "../domain/types";
import { ITEM_FILTERS, ITEM_GROUPINGS, ITEM_ORDERS } from "../domain/types";

/**
 * Editor für `element.actions`: welche Rolle darf hochladen, löschen – und wie.
 *
 * Die Regeln sind reine Autoren-Daten (Template-Feld `actions`); die
 * Durchsetzung passiert in der tag-api, die Anzeige im Renderer.
 */

const PRINCIPAL_LABELS: Record<Principal, string> = { scanner: "Öffentlich", guest: "Gast", owner: "Owner" };

const DEFAULT_RULE: Record<"image" | "document", ActionRule> = {
  image: {
    enabled: true,
    principals: ["guest", "owner"],
    acceptedTypes: ["image"],
    maxItemsPerPrincipal: 12,
    maxFileSizeMb: 10,
    afterUpload: "quarantine",
  },
  document: {
    enabled: true,
    principals: ["owner"],
    acceptedTypes: ["document"],
    maxItemsPerPrincipal: 16,
    maxFileSizeMb: 25,
    afterUpload: "ready",
  },
};

function kindOf(element: TemplateElement): "image" | "document" {
  return element.elementType === "image" || element.elementType === "gallery" ? "image" : "document";
}

export function ActionsEditor({
  element,
  onPatch,
}: {
  element: TemplateElement;
  onPatch: (values: Partial<TemplateElement>) => void;
}) {
  const actions: ElementActions = element.actions ?? {};

  const setRule = (key: "upload" | "delete", next: ActionRule | undefined) => {
    const copy: ElementActions = { ...actions };
    if (next) copy[key] = next;
    else delete copy[key];
    const empty = Object.keys(copy).length === 0;
    onPatch({ actions: empty ? undefined : copy });
  };

  const togglePrincipal = (key: "upload" | "delete", rule: ActionRule, principal: Principal) => {
    const current = rule.principals ?? [];
    const next = current.includes(principal)
      ? current.filter((entry) => entry !== principal)
      : [...current, principal];
    setRule(key, { ...rule, principals: next, enabled: next.length > 0 ? true : rule.enabled });
  };

  const renderRulen = (key: "upload" | "delete", label: string, rule: ActionRule | undefined) => (
    <div className="field-row action-rule" key={key}>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={!!rule?.enabled}
          onChange={(event) =>
            event.target.checked
              ? setRule(key, { ...DEFAULT_RULE[kindOf(element)], principals: DEFAULT_RULE[kindOf(element)].principals, ...(rule ?? {}) })
              : setRule(key, undefined)
          }
        />
        {label}
      </label>
      {rule?.enabled ? (
        <>
          <div className="checkbox-row principals">
            {(Object.keys(PRINCIPAL_LABELS) as Principal[]).map((principal) => (
              <label key={principal}>
                <input
                  type="checkbox"
                  checked={(rule.principals ?? []).includes(principal)}
                  onChange={() => togglePrincipal(key, rule, principal)}
                />
                {PRINCIPAL_LABELS[principal]}
              </label>
            ))}
          </div>
          {(rule.principals ?? []).length === 0 ? (
            <p className="field-hint">Ohne Rolle erscheint der Knopf für niemanden.</p>
          ) : null}
          {key === "delete" && (rule.principals ?? []).includes("guest") ? (
            <p className="field-hint">
              Gast-Löschung ist nur mit Eigentumsbindung durchsetzbar; die tag-api hat sie noch nicht
              (Warnung <code>ACTIONS_OWNERSHIP_UNPROVEN</code>).
            </p>
          ) : null}
          {key === "upload" ? (
            <>
              <label className="inline-field">
                Max. je Person
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={rule.maxItemsPerPrincipal ?? 12}
                  onChange={(event) =>
                    setRule(key, { ...rule, maxItemsPerPrincipal: Math.max(1, Number(event.target.value) || 1) })
                  }
                />
              </label>
              <label className="inline-field">
                Nach dem Upload
                <select
                  value={rule.afterUpload ?? "ready"}
                  onChange={(event) => setRule(key, { ...rule, afterUpload: event.target.value as "quarantine" | "ready" })}
                >
                  <option value="quarantine">warten auf Freigabe</option>
                  <option value="ready">sofort sichtbar</option>
                </select>
              </label>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );

  return (
    <div className="actions-editor">
      {renderRulen("upload", kindOf(element) === "image" ? "Hochladen erlauben" : "Dokument-Upload erlauben", actions.upload)}
      {renderRulen("delete", "Löschen erlauben", actions.delete)}
      <p className="field-hint">
        Die Rollen gelten für die Buttons in der Benutzeransicht. Hochladen/Ersetzen erscheint für die gewählten Rollen,
        Löschen nur für eigene Beiträge, wenn „nur eigene“ gesetzt ist.
      </p>
    </div>
  );
}

const FILTER_LABELS: Record<string, string> = { all: "Alle", mine: "Meine" };
const ORDER_LABELS: Record<string, string> = { latest: "Neueste", person: "Nach Person" };

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/**
 * Editor für die Item-Optionen der Galerie/Dokumentenliste: Werkzeugleiste,
 * Darstellung, Gruppierung und Spalten. Alles landet in `element.payload`.
 */
export function ItemOptionsEditor({
  element,
  onPatch,
}: {
  element: TemplateElement;
  onPatch: (values: Partial<TemplateElement>) => void;
}) {
  const payload = element.payload;
  const toolbar = isObject(payload.toolbar) ? payload.toolbar : {};
  const isGallery = element.elementType === "gallery";
  const layouts = isGallery ? ["grid", "timeline"] : ["list", "icons", "timeline"];

  const filters = Array.isArray(toolbar.filters) ? toolbar.filters.map(String) : ["all"];
  const orders = Array.isArray(toolbar.orders) ? toolbar.orders.map(String) : ["latest"];
  const columns = isObject(payload.columns) ? payload.columns : {};

  const setPayload = (patch: Record<string, unknown>) => onPatch({ payload: { ...payload, ...patch } });
  const setToolbar = (patch: Record<string, unknown>) =>
    onPatch({ payload: { ...payload, toolbar: { ...toolbar, ...patch } } });

  const toggleList = (values: string[], entry: string, allowed: readonly string[], key: "filters" | "orders") => {
    const next = values.includes(entry) ? values.filter((value) => value !== entry) : [...values, entry];
    if (next.length === 0) return; // mindestens ein Eintrag bleibt
    setToolbar({ [key]: allowed.filter((value) => next.includes(value)) });
  };

  return (
    <div className="item-options-editor">
      <div className="field-row">
        <span className="field-label">Filter (Chips)</span>
        <div className="checkbox-row">
          {ITEM_FILTERS.map((entry) => (
            <label key={entry}>
              <input
                type="checkbox"
                checked={filters.includes(entry)}
                onChange={() => toggleList(filters, entry, ITEM_FILTERS, "filters")}
              />
              {FILTER_LABELS[entry]}
            </label>
          ))}
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">Sortierung</span>
        <div className="checkbox-row">
          {ITEM_ORDERS.map((entry) => (
            <label key={entry}>
              <input
                type="checkbox"
                checked={orders.includes(entry)}
                onChange={() => toggleList(orders, entry, ITEM_ORDERS, "orders")}
              />
              {ORDER_LABELS[entry]}
            </label>
          ))}
        </div>
      </div>
      <div className="field-row">
        <label className="inline-field">
          Darstellung
          <select value={String(payload.layout ?? layouts[0])} onChange={(event) => setPayload({ layout: event.target.value })}>
            {layouts.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Gruppierung
          <select value={String(payload.groupBy ?? "day")} onChange={(event) => setPayload({ groupBy: event.target.value })}>
            {ITEM_GROUPINGS.map((entry) => (
              <option key={entry} value={entry}>
                {entry === "hour" ? "nach Stunde" : entry === "day" ? "nach Tag" : "keine"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {isGallery ? (
        <div className="field-row">
          <span className="field-label">Spalten</span>
          {(["mobile", "tablet", "desktop"] as const).map((breakpoint) => (
            <label className="inline-field" key={breakpoint}>
              {breakpoint}
              <input
                type="number"
                min={1}
                max={6}
                value={Number(columns[breakpoint] ?? (breakpoint === "mobile" ? 2 : 3))}
                onChange={(event) =>
                  setPayload({
                    columns: { ...columns, [breakpoint]: Math.min(6, Math.max(1, Number(event.target.value) || 1)) },
                  })
                }
              />
            </label>
          ))}
        </div>
      ) : null}
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={payload.showCounts !== false}
          onChange={(event) => setPayload({ showCounts: event.target.checked })}
        />
        Zähler anzeigen
      </label>
      <p className="field-hint">
        Gruppierung wirkt in der Zeitleiste; „Nach Person“ gruppiert unabhängig davon nach Beitragenden.
      </p>
    </div>
  );
}
