import { Link } from "react-router-dom";
import type { TagType, TagListResponse, TagStatus } from "../../api/types";
import type { TagSort } from "../../api/tags";
import { TagCard } from "./TagCard";
import { groupTags } from "./groupTags";
import "../../styles/tags.css";

/**
 * Darstellung von „Meine Tags" (Spezifikation §5).
 *
 * Getrennt von `TagsPage`, damit das Markup ohne Effekte und ohne Netzwerk
 * getestet werden kann (`renderToStaticMarkup`, E-09).
 */

const ART_LABELS: Record<TagType, string> = {
  event: "Veranstaltung",
  content: "Inhalte",
  text: "Text",
  "lost-found": "Lost & Found",
  redirect: "Weiterleitung",
};

const STATUS_LABELS: Partial<Record<TagStatus, string>> = {
  active: "Aktiv",
  draft: "Entwurf",
  limited: "Abgelaufen",
  suspended: "Gesperrt",
};

const SORT_OPTIONS: Array<{ value: TagSort; label: string }> = [
  { value: "updated", label: "Zuletzt geändert" },
  { value: "created", label: "Erstellt" },
  { value: "expiry", label: "Ablauf" },
  { value: "name", label: "Name" },
  { value: "storage", label: "Speicher" },
];

const ART_OPTIONS = Object.entries(ART_LABELS) as Array<[TagType, string]>;
const STATUS_OPTIONS = Object.entries(STATUS_LABELS) as Array<[TagStatus, string]>;

export type TagsViewState =
  | { kind: "loading" }
  | { kind: "ready"; data: TagListResponse }
  | { kind: "error"; message: string };

export interface TagsViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  status: TagStatus[];
  sort: TagSort;
  tagType?: TagType;
  free: boolean;
  state: TagsViewState;
  activeFilters: Array<{ key: string; label: string }>;
  onSortChange: (value: string) => void;
  onArtChange: (value: string) => void;
  onToggleStatus: (value: TagStatus) => void;
  onToggleFree: () => void;
  onRemoveFilter: (key: string) => void;
  onReset: () => void;
  onRetry: () => void;
}

export function TagsView(props: TagsViewProps) {
  const {
    query,
    onQueryChange,
    status,
    sort,
    tagType,
    free,
    state,
    activeFilters,
    onSortChange,
    onArtChange,
    onToggleStatus,
    onToggleFree,
    onRemoveFilter,
    onReset,
    onRetry,
  } = props;

  const groups = state.kind === "ready" ? groupTags(state.data.items) : [];

  return (
    <section className="admin-page tags-page">
      <div className="tags-head">
        <div>
          {/* Der Seitentitel der Topbar ist kein <h1>; die Liste behaelt eine
              eigene, nur fuer Screenreader sichtbare Ueberschrift. */}
          <h1 className="visually-hidden">Meine Tags</h1>
          <p className="eyebrow">Meine Tags</p>
          <p>Jeder TAG, seine Inhalte, sein Status.</p>
        </div>
        <Link className="button button-primary" to="/accounts/tags/new">
          + TAG hinzufügen
        </Link>
      </div>

      <div className="tags-toolbar">
        <label className="tags-search">
          <span className="visually-hidden">Suche nach Name oder TAG-ID</span>
          <input
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Suche: Name oder TAG-ID"
            type="search"
            value={query}
          />
        </label>

        <label className="tags-select">
          <span className="visually-hidden">Sortierung</span>
          <select onChange={(event) => onSortChange(event.target.value)} value={sort}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="tags-select">
          <span className="visually-hidden">TAG-Art</span>
          <select onChange={(event) => onArtChange(event.target.value)} value={tagType ?? ""}>
            <option value="">Alle Arten</option>
            {ART_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <div aria-label="Status filtern" className="tags-status-filter" role="group">
          {STATUS_OPTIONS.map(([value, label]) => (
            <button
              aria-pressed={status.includes(value)}
              className={status.includes(value) ? "chip chip--active" : "chip"}
              key={value}
              onClick={() => onToggleStatus(value)}
              type="button"
            >
              {label}
            </button>
          ))}
          <button
            aria-pressed={free}
            className={free ? "chip chip--active" : "chip"}
            onClick={onToggleFree}
            type="button"
          >
            nur Free
          </button>
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="tags-active-filters">
          {activeFilters.map((filter) => (
            <button
              className="chip chip--removable"
              key={filter.key}
              onClick={() => onRemoveFilter(filter.key)}
              type="button"
            >
              {filter.label} <span aria-hidden="true">✕</span>
            </button>
          ))}
          <button className="chip chip--ghost" onClick={onReset} type="button">
            Zurücksetzen
          </button>
        </div>
      )}

      {state.kind === "loading" && (
        <div aria-busy="true" className="tag-groups">
          {[0, 1, 2].map((index) => (
            <div aria-hidden="true" className="tag-row tag-row--skeleton" key={index}>
              <span className="skeleton-block" />
              <span className="skeleton-block" />
            </div>
          ))}
        </div>
      )}

      {state.kind === "error" && (
        <div className="tags-message" role="alert">
          <p>{state.message}</p>
          <button className="button button-secondary" onClick={onRetry} type="button">
            Erneut versuchen
          </button>
        </div>
      )}

      {state.kind === "ready" && groups.length === 0 && (
        <div className="tags-empty">
          <p>Keine TAGs für diese Auswahl.</p>
          <div className="tags-empty-actions">
            <button className="button button-secondary" onClick={onReset} type="button">
              Filter zurücksetzen
            </button>
            <Link className="button button-primary" to="/accounts/tags/new">
              Ersten TAG anlegen
            </Link>
          </div>
        </div>
      )}

      {state.kind === "ready" && groups.length > 0 && (
        <div className="tag-groups">
          {groups.map((group) => (
            <details className="tag-group" key={group.key} open>
              <summary>
                {group.label.toUpperCase()} · {group.items.length}
              </summary>
              <div className="tag-group-items">
                {group.items.map((item) => (
                  <TagCard item={item} key={item.tagId} />
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

