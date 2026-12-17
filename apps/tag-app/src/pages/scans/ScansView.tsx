import { displayScanUrl } from "../../config/scanOrigin";
import {
  filterScanRows,
  parseScanRowSort,
  parseScanScope,
  scanRowOpenTarget,
  sortScanRows,
  type ScanRow,
  type ScanRowSort,
  type ScanScope,
} from "../../features/scans/scanRows";

/**
 * „Meine Scans" im Konto (Spezifikation 1.6, §3.7): Account zuerst, Cache
 * ergänzt. Eine Zeile kann ausschließlich im Account liegen – dann bleiben
 * „Zuletzt gescannt" und „Zuletzt geöffnet" leer, weil es dafür keinen
 * Gerätebeleg gibt.
 */

export type ScansState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: ScanRow[] };

export interface ScansViewProps {
  state: ScansState;
  scope: ScanScope;
  sort: ScanRowSort;
  pending: string[];
  onScopeChange: (scope: ScanScope) => void;
  onSortChange: (sort: ScanRowSort) => void;
  onOpen: (tagId: string) => void;
  onToggle: (row: ScanRow) => void;
  onRemoveFromCache: (tagId: string) => void;
  onRetry: () => void;
  onLogin?: () => void;
  /** Nur für Tests: fester „Jetzt"-Wert. */
  now?: number;
}

function formatDate(value: string | undefined, locale = "de-DE"): string | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return undefined;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(parsed));
}

function ScanRowCard({
  row,
  pending,
  now,
  onOpen,
  onToggle,
  onRemoveFromCache,
}: {
  row: ScanRow;
  pending: boolean;
  now: number;
  onOpen: (tagId: string) => void;
  onToggle: (row: ScanRow) => void;
  onRemoveFromCache: (tagId: string) => void;
}) {
  const target = scanRowOpenTarget(row, now);
  const name = row.displayName?.trim() || `TAG ${row.tagId}`;

  return (
    <li className="scan-item" data-tag-id={row.tagId}>
      <div className="scan-item-main">
        <h3>{name}</h3>
        <p className="scan-item-meta">
          <code>{row.tagId}</code>
          <span className={row.inAccount ? "scan-badge scan-badge-account" : "scan-badge"}>
            {row.inAccount ? "Im Konto" : "Nur im Cache"}
          </span>
          {row.mode && <span className="scan-badge">{row.mode === "pin" ? "PIN" : "öffentlich"}</span>}
          {row.enabledFeatures.slice(0, 2).map((feature) => (
            <span className="scan-badge" key={feature}>{feature}</span>
          ))}
        </p>
        {row.scanUrl && (
          <p className="scan-item-url">
            Scan-Link: <a href={row.scanUrl} rel="noreferrer">{displayScanUrl(row.scanUrl)}</a>
          </p>
        )}
        {!row.inCache && (
          <p className="scan-item-status">
            Nicht im Cache dieses Geräts – Zeiten stammen aus dem Konto.
          </p>
        )}
        <dl className="scan-item-times">
          <div>
            <dt>Hinzugefügt</dt>
            <dd>{formatDate(row.addedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt gescannt</dt>
            <dd>{formatDate(row.scannedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt geöffnet</dt>
            <dd>{formatDate(row.lastOpenedAt) ?? "–"}</dd>
          </div>
        </dl>
      </div>
      <div className="scan-item-actions">
        {target.kind === "scan" ? (
          <a className="button button-primary" href={target.url} rel="noreferrer">Über Scan-Link öffnen</a>
        ) : (
          <button
            className="button button-primary"
            disabled={target.kind === "unavailable"}
            onClick={() => onOpen(row.tagId)}
            type="button"
          >
            {target.kind === "receipt" ? "PIN eingeben" : "Öffnen"}
          </button>
        )}
        <label className="scan-collect">
          <input
            aria-label={`${name} im Konto gespeichert`}
            checked={row.inAccount}
            disabled={pending}
            onChange={() => onToggle(row)}
            role="switch"
            type="checkbox"
          />
          <span>
            {pending ? "Speichern …" : row.inAccount ? "Im Konto gespeichert" : "Im Konto speichern"}
          </span>
        </label>
        {row.inCache && (
          <button className="button button-secondary" onClick={() => onRemoveFromCache(row.tagId)} type="button">
            Aus Cache entfernen
          </button>
        )}
      </div>
    </li>
  );
}

export function ScansView({
  state,
  scope,
  sort,
  pending,
  onScopeChange,
  onSortChange,
  onOpen,
  onToggle,
  onRemoveFromCache,
  onRetry,
  onLogin,
  now = Date.now(),
}: ScansViewProps) {
  const allRows = state.kind === "ready" ? state.rows : [];
  const accountCount = allRows.filter((row) => row.inAccount).length;
  const cacheOnlyCount = allRows.filter((row) => !row.inAccount).length;
  const rows = sortScanRows(filterScanRows(allRows, scope), sort);

  return (
    <main className="scanlist-page">
      <header className="scanlist-head">
        <p className="eyebrow">In deinem Konto</p>
        <p className="scanlist-hint">
          Im Konto liegen nur der Scan-Link und das erste Scan-Datum. „Zuletzt gescannt“ und
          „Zuletzt geöffnet“ stammen aus dem Cache dieses Geräts und fehlen, wenn der TAG hier
          nie gescannt wurde. Einträge lassen sich einzeln entfernen; der Cache bleibt unberührt.
        </p>
        <p className="scanlist-counts">
          {accountCount} im Konto · {cacheOnlyCount} nur im Cache
        </p>
        <div className="scanlist-controls">
          <label>
            Filter
            <select
              aria-label="Filter"
              onChange={(event) => onScopeChange(parseScanScope(event.target.value))}
              value={scope}
            >
              <option value="all">Alle</option>
              <option value="account">Im Konto</option>
              <option value="cache">Nur im Cache</option>
            </select>
          </label>
          <label>
            Sortierung
            <select
              aria-label="Sortierung"
              onChange={(event) => onSortChange(parseScanRowSort(event.target.value))}
              value={sort}
            >
              <option value="added">Hinzugefügt</option>
              <option value="scanned">Zuletzt gescannt</option>
              <option value="opened">Zuletzt geöffnet</option>
            </select>
          </label>
        </div>
      </header>

      {state.kind === "loading" && <p className="empty-state">Scans werden geladen …</p>}

      {state.kind === "error" && (
        <section className="content-card">
          <h2>Die Merkliste konnte nicht geladen werden.</h2>
          <p>{state.message}</p>
          <div className="scan-item-actions">
            <button className="button button-secondary" onClick={onRetry} type="button">Erneut versuchen</button>
            {onLogin && (
              <button className="button button-secondary" onClick={onLogin} type="button">Anmelden</button>
            )}
          </div>
        </section>
      )}

      {state.kind === "ready" && allRows.length === 0 && (
        <section className="content-card">
          <h2>Noch keine Scans im Konto</h2>
          <p>
            Öffne die Scanlist und schalte bei einem TAG „Im Konto speichern“ ein – danach
            erscheint er hier, auch auf anderen Geräten.
          </p>
        </section>
      )}

      {state.kind === "ready" && allRows.length > 0 && rows.length === 0 && (
        <section className="content-card">
          <h2>Kein Eintrag in diesem Filter</h2>
          <p>Wechsle den Filter, um die andere Quelle zu sehen.</p>
        </section>
      )}

      {state.kind === "ready" && rows.length > 0 && (
        <ul className="scan-list">
          {rows.map((row) => (
            <ScanRowCard
              key={row.tagId}
              now={now}
              onOpen={onOpen}
              onRemoveFromCache={onRemoveFromCache}
              onToggle={onToggle}
              pending={pending.includes(row.tagId)}
              row={row}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
