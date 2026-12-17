import { displayScanUrl } from "../../config/scanOrigin";
import { formatLocation, mapUrl } from "../../features/scanner/location";
import {
  filterScanRows,
  isLinkUrl,
  parseScanRowSort,
  parseScanScope,
  scanRowLabel,
  scanRowOpenTarget,
  sortScanRows,
  type ScanRow,
  type ScanRowSort,
  type ScanScope,
} from "../../features/scans/scanRows";

/**
 * „Meine Scans" in der Sammlung (Spezifikation 1.8, §3.7).
 *
 * Die Sammlung ist eine Favoritenliste: beliebige URLs, fremde QR-Codes nur mit
 * URL und Zeitpunkt. Der Cache ergänzt Name, Scan- und Öffnungszeit nur dort,
 * wo derselbe TAG auf diesem Gerät gescannt wurde. `reachable === false` heißt
 * „TAG gelöscht/deaktiviert" – der Eintrag bleibt sichtbar.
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
  used: number;
  limit: number;
  onScopeChange: (scope: ScanScope) => void;
  onSortChange: (sort: ScanRowSort) => void;
  onOpen: (row: ScanRow) => void;
  onToggle: (row: ScanRow) => void;
  onRemoveFromCache: (tagId: string) => void;
  /** Entfernt einen Capture (Link/Text/WLAN) aus dem Geräte-Cache. */
  onRemoveCapture?: (id: string) => void;
  onAdd: () => void;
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
  onRemoveCapture,
}: {
  row: ScanRow;
  pending: boolean;
  now: number;
  onOpen: (row: ScanRow) => void;
  onToggle: (row: ScanRow) => void;
  onRemoveFromCache: (tagId: string) => void;
  onRemoveCapture?: (id: string) => void;
}) {
  const target = scanRowOpenTarget(row, now);
  const name = scanRowLabel(row);
  const unreachable = row.inAccount && row.reachable === false;
  const link = isLinkUrl(row.url);

  return (
    <li className="scan-item" data-entry={row.key}>
      <div className="scan-item-main">
        <h3>{name}</h3>
        <p className="scan-item-meta">
          {row.tagId && <code>{row.tagId}</code>}
          {row.captureKind && (
            <span className={`scan-badge scan-badge-${row.captureKind}`}>
              {row.captureKind === "wlan" ? "WLAN" : row.captureKind === "link" ? "Link" : "Text"}
            </span>
          )}
          <span
            className={
              unreachable
                ? "scan-badge scan-badge-warning"
                : row.inAccount
                  ? "scan-badge scan-badge-account"
                  : "scan-badge"
            }
          >
            {unreachable ? "Nicht erreichbar" : row.inAccount ? "Im Konto" : "Nur im Cache"}
          </span>
          {row.mode && <span className="scan-badge">{row.mode === "pin" ? "PIN" : "öffentlich"}</span>}
          {row.enabledFeatures.slice(0, 2).map((feature) => (
            <span className="scan-badge" key={feature}>{feature}</span>
          ))}
        </p>
        {row.url && (
          <p className="scan-item-url">
            {link ? (
              <>Link: <a href={row.url} rel="noreferrer">{displayScanUrl(row.url)}</a></>
            ) : (
              <>Text: <span className="scan-item-text">{row.url}</span></>
            )}
          </p>
        )}
        {row.location && (
          <p className="scan-item-position">
            Position:{" "}
            <a href={mapUrl(row.location)} rel="noreferrer" target="_blank">
              {formatLocation(row.location)}
            </a>
          </p>
        )}
        {unreachable && (
          <p className="scan-item-status">
            Das TAG wurde gelöscht oder deaktiviert – der Eintrag bleibt in deiner Sammlung.
          </p>
        )}
        {row.inAccount && !row.inCache && row.tagId && (
          <p className="scan-item-status">
            Nicht im Cache dieses Geräts – Zeiten stammen aus der Sammlung.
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
          <a className="button button-primary" href={target.url} rel="noreferrer">
            {row.tagId ? "Über Scan-Link öffnen" : "Link öffnen"}
          </a>
        ) : (
          <button
            className="button button-primary"
            disabled={target.kind === "unavailable"}
            onClick={() => onOpen(row)}
            type="button"
          >
            {target.kind === "receipt" ? "PIN eingeben" : "Öffnen"}
          </button>
        )}
        <label className="scan-collect">
          <input
            aria-label={`${name} in der Sammlung`}
            checked={row.inAccount}
            disabled={pending || row.collectionText === null}
            onChange={() => onToggle(row)}
            role="switch"
            type="checkbox"
          />
          <span>
            {pending ? "Speichern …" : row.inAccount ? "In Sammlung" : "In Sammlung speichern"}
          </span>
        </label>
        {row.collectionText === null && (
          <p className="scan-item-status">Zu lang für die Sammlung (max. 255 Zeichen).</p>
        )}
        {row.inCache && (
          row.captureKind ? (
            <button className="button button-secondary" onClick={() => onRemoveCapture?.(row.id ?? "")} type="button">
              Aus Cache entfernen
            </button>
          ) : (
            <button className="button button-secondary" onClick={() => onRemoveFromCache(row.tagId ?? "")} type="button">
              Aus Cache entfernen
            </button>
          )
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
  used,
  limit,
  onScopeChange,
  onSortChange,
  onOpen,
  onToggle,
  onRemoveFromCache,
  onRemoveCapture,
  onAdd,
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
          In der Sammlung liegen URL und Zeitpunkt – keine Inhalte. Fremde QR-Codes haben nur die
          URL; bei eigenen TAGs ergänzt der Cache „Zuletzt gescannt“ und „Zuletzt geöffnet“, wenn du
          sie auf diesem Gerät gescannt hast. Gelöschte TAGs bleiben als „Nicht erreichbar“ stehen.
        </p>
        <p className="scanlist-counts">
          {used} von {limit} Einträgen · {accountCount} im Konto · {cacheOnlyCount} nur im Cache
        </p>
        <div className="scanlist-account">
          <button className="button button-primary" onClick={onAdd} type="button">
            Scan hinzufügen
          </button>
        </div>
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

      {state.kind === "loading" && <p className="empty-state">Sammlung wird geladen …</p>}

      {state.kind === "error" && (
        <section className="content-card">
          <h2>Die Sammlung konnte nicht geladen werden.</h2>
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
          <h2>Noch keine Einträge in deiner Sammlung</h2>
          <p>Füge eine URL hinzu oder übernimm einen Scan aus dem Cache dieses Geräts.</p>
          <div className="scan-item-actions">
            <button className="button button-primary" onClick={onAdd} type="button">Scan hinzufügen</button>
          </div>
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
              key={row.key}
              now={now}
              onOpen={onOpen}
              onRemoveCapture={onRemoveCapture}
              onRemoveFromCache={onRemoveFromCache}
              onToggle={onToggle}
              pending={pending.includes(row.key) || pending.includes(row.url)}
              row={row}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
