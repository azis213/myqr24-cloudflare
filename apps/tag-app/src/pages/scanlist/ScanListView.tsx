import { groupScans, sortScans, type ScanEntry, type ScanGrouping, type ScanSort } from "../../features/tagAccess/scanStore";
import { scanOpenTarget } from "../../features/tagAccess/scanOpen";
import { displayScanUrl } from "../../config/scanOrigin";
import type { ScanCapture } from "../../features/scanner/captureStore";
import { formatLocation, mapUrl } from "../../features/scanner/location";

/**
 * Scanlist (Spezifikation 1.4, §3.6): geräteseitige Übersicht der gespeicherten
 * Scans. Sortierung nach Datum, optionale Gruppierung nach Features. Öffnen
 * nutzt die gültige Session (kein erneuter PIN), sonst Quittung oder Scan-Link.
 * Enthält keine Inhalte und keine Tokens.
 */

export type ScanListState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; entries: ScanEntry[] };

export interface ScanListViewProps {
  state: ScanListState;
  sort: ScanSort;
  group: ScanGrouping;
  /** Weitere Scans (Link/Text/WLAN) aus dem Geräte-Cache. */
  captures: ScanCapture[];
  /** Zeile über der Liste: „Scans verwalten: <Label>". */
  manageLabel: string;
  onManage: () => void;
  onSaveCapture: (capture: ScanCapture) => void;
  onRemoveCapture: (id: string) => void;
  onSortChange: (sort: ScanSort) => void;
  onGroupChange: (group: ScanGrouping) => void;
  onOpen: (tagId: string) => void;
  onRemove: (tagId: string) => void;
  onClearAll: () => void;
  onRetry: () => void;
  /** Nur für Tests: fester „Jetzt"-Wert. */
  now?: number;
}

function formatDate(value: string | undefined, locale = "de-DE"): string | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return undefined;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(parsed));
}

function ScanCard({
  entry,
  now,
  onOpen,
  onRemove,
}: {
  entry: ScanEntry;
  now: number;
  onOpen: (tagId: string) => void;
  onRemove: (tagId: string) => void;
}) {
  const target = scanOpenTarget(entry, now);
  const scanUrl = entry.scanUrl;
  const name = entry.displayName?.trim() || `TAG ${entry.tagId}`;
  const validUntil = formatDate(entry.sessionExpiresAt);
  const extraFeatures = entry.enabledFeatures.slice(1);
  const status = target.kind === "session"
    ? `Zugang gültig${validUntil ? ` bis ${validUntil}` : ""} – Öffnen ohne PIN`
    : target.kind === "receipt"
      ? "Zugangscode erneut eingeben – kein neuer Scan nötig"
      : target.kind === "scan"
        ? "Scan-Link öffnet den TAG mit frischer Signatur"
        : "Der Zugang ist abgelaufen – TAG erneut scannen";

  return (
    <li className="scan-item" data-tag-id={entry.tagId}>
      <div className="scan-item-main">
        <h3>{name}</h3>
        <p className="scan-item-meta">
          <code>{entry.tagId}</code>
          <span className="scan-badge">{entry.mode === "pin" ? "PIN" : entry.mode === "public" ? "öffentlich" : "unbekannt"}</span>
          {entry.enabledFeatures[0] && <span className="scan-badge">{entry.enabledFeatures[0]}</span>}
          {extraFeatures.map((feature) => (
            <span className="scan-badge" key={feature}>{feature}</span>
          ))}
        </p>
        {scanUrl && (
          <p className="scan-item-url">
            Scan-Link:{" "}
            <a href={scanUrl} rel="noreferrer">{displayScanUrl(scanUrl)}</a>
          </p>
        )}
        <p className="scan-item-status">{status}</p>
        {entry.location && (
          <p className="scan-item-position">
            Position:{" "}
            <a href={mapUrl(entry.location)} rel="noreferrer" target="_blank">
              {formatLocation(entry.location)}
            </a>
          </p>
        )}
        <dl className="scan-item-times">
          <div>
            <dt>Hinzugefügt</dt>
            <dd>{formatDate(entry.addedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt gescannt</dt>
            <dd>{formatDate(entry.scannedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt geöffnet</dt>
            <dd>{formatDate(entry.lastOpenedAt) ?? "–"}</dd>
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
            onClick={() => onOpen(entry.tagId)}
            type="button"
          >
            {target.kind === "receipt" ? "PIN eingeben" : "Öffnen"}
          </button>
        )}
        <button className="button button-secondary" onClick={() => onRemove(entry.tagId)} type="button">
          Entfernen
        </button>
      </div>
    </li>
  );
}

function ScanRows({
  entries,
  now,
  onOpen,
  onRemove,
}: {
  entries: ScanEntry[];
  now: number;
  onOpen: (tagId: string) => void;
  onRemove: (tagId: string) => void;
}) {
  return (
    <ul className="scan-list">
      {entries.map((entry) => (
        <ScanCard entry={entry} key={entry.tagId} now={now} onOpen={onOpen} onRemove={onRemove} />
      ))}
    </ul>
  );
}

const CAPTURE_LABEL: Record<ScanCapture["kind"], string> = {
  link: "Link",
  text: "Text",
  wlan: "WLAN",
};

function CaptureCard({
  capture,
  onSave,
  onRemove,
}: {
  capture: ScanCapture;
  onSave: (capture: ScanCapture) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <li className="scan-item" data-capture-id={capture.id}>
      <div className="scan-item-main">
        <h3>{capture.label}</h3>
        <p className="scan-item-meta">
          <span className={`scan-badge scan-badge-${capture.kind}`}>{CAPTURE_LABEL[capture.kind]}</span>
          {capture.host && <span className="scan-badge">{capture.host}</span>}
        </p>
        {capture.kind === "link" && capture.url && (
          <p className="scan-item-url">
            Link: <a href={capture.url} rel="noreferrer">{displayScanUrl(capture.url)}</a>
          </p>
        )}
        {capture.kind === "wlan" && capture.wlan && (
          <p className="scan-item-status">
            Sicherheit: {capture.wlan.security === "nopass" ? "offen" : capture.wlan.security}
            {capture.wlan.hasPassword ? " · Passwort im Code (nicht gespeichert)" : " · ohne Passwort"}
            {capture.wlan.hidden ? " · versteckt" : ""}
          </p>
        )}
        {capture.kind === "text" && capture.value && (
          <p className="scan-item-text">{capture.value}</p>
        )}
        {capture.location && (
          <p className="scan-item-position">
            Position:{" "}
            <a href={mapUrl(capture.location)} rel="noreferrer" target="_blank">
              {formatLocation(capture.location)}
            </a>
          </p>
        )}
        <dl className="scan-item-times">
          <div>
            <dt>Hinzugefügt</dt>
            <dd>{formatDate(capture.addedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt gescannt</dt>
            <dd>{formatDate(capture.scannedAt) ?? "–"}</dd>
          </div>
          <div>
            <dt>Zuletzt geöffnet</dt>
            <dd>{formatDate(capture.lastOpenedAt) ?? "–"}</dd>
          </div>
        </dl>
      </div>
      <div className="scan-item-actions">
        {capture.kind === "link" && capture.url && (
          <a className="button button-primary" href={capture.url} rel="noreferrer" target="_blank">
            Öffnen
          </a>
        )}
        <button className="button button-secondary" onClick={() => onSave(capture)} type="button">
          TAG speichern
        </button>
        <button className="button button-secondary" onClick={() => onRemove(capture.id)} type="button">
          Entfernen
        </button>
      </div>
    </li>
  );
}

export function ScanListView({
  state,
  sort,
  group,
  captures,
  manageLabel,
  onManage,
  onSaveCapture,
  onRemoveCapture,
  onSortChange,
  onGroupChange,
  onOpen,
  onRemove,
  onClearAll,
  onRetry,
  now = Date.now(),
}: ScanListViewProps) {
  const entries = state.kind === "ready" ? sortScans(state.entries, sort) : [];
  const groups = group === "feature" ? groupScans(entries) : [];

  return (
    <main className="scanlist-page">
      <header className="scanlist-head">
        <p className="eyebrow">Nur auf diesem Gerät</p>
        <h1>Scanlist</h1>
        <p className="scanlist-hint">
          Diese Liste liegt ausschließlich in deinem Browser. Gespeichert sind Name, Features und der
          Scan-Link; Inhalte und Tokens liegen nicht hier. „Öffnen“ startet den Scan-Link neu und
          stellt eine frische Signatur aus – bei PIN-TAGs bleibt der Zugangscode nötig.
        </p>
        <p className="scanlist-manage">
          Scans verwalten:{" "}
          <button className="button button-secondary" onClick={onManage} type="button">
            {manageLabel}
          </button>
        </p>
        <div className="scanlist-controls">
          <label>
            Sortierung
            <select aria-label="Sortierung" onChange={(event) => onSortChange(event.target.value === "scanned" ? "scanned" : "date")} value={sort}>
              <option value="date">Zuletzt geöffnet</option>
              <option value="scanned">Zuletzt gescannt</option>
            </select>
          </label>
          <label>
            Gruppierung
            <select aria-label="Gruppierung" onChange={(event) => onGroupChange(event.target.value === "feature" ? "feature" : "none")} value={group}>
              <option value="none">Keine</option>
              <option value="feature">Nach Features</option>
            </select>
          </label>
        </div>
      </header>

      {state.kind === "loading" && <p className="empty-state">Scans werden geladen …</p>}

      {state.kind === "error" && (
        <section className="content-card">
          <h2>Die Scanlist konnte nicht geladen werden.</h2>
          <p>{state.message}</p>
          <button className="button button-secondary" onClick={onRetry} type="button">Erneut versuchen</button>
        </section>
      )}

      {state.kind === "ready" && entries.length === 0 && captures.length === 0 && (
        <section className="content-card">
          <h2>Noch kein TAG gescannt</h2>
          <p>Scanne einen TAG – danach erscheint er hier auf diesem Gerät.</p>
        </section>
      )}

      {state.kind === "ready" && entries.length > 0 && group === "feature" && (
        <div className="scan-groups">
          {groups.map((scanGroup) => (
            <section className="scan-group" key={scanGroup.key} aria-labelledby={`scan-group-${scanGroup.key}`}>
              <h2 id={`scan-group-${scanGroup.key}`}>
                {scanGroup.label} <span className="scan-group-count">{scanGroup.entries.length}</span>
              </h2>
              <ScanRows  entries={scanGroup.entries} now={now} onOpen={onOpen} onRemove={onRemove} />
            </section>
          ))}
        </div>
      )}

      {state.kind === "ready" && entries.length > 0 && group === "none" && (
        <ScanRows  entries={entries} now={now} onOpen={onOpen} onRemove={onRemove} />
      )}

      {state.kind === "ready" && captures.length > 0 && (
        <section className="scan-group" aria-labelledby="scan-captures-heading">
          <h2 id="scan-captures-heading">
            Weitere Scans <span className="scan-group-count">{captures.length}</span>
          </h2>
          <p className="scanlist-hint">
            Fremde Links, WLAN-Codes und Texte – nur auf diesem Gerät. WLAN-Passwörter werden nicht gespeichert.
          </p>
          <ul className="scan-list">
            {captures.map((capture) => (
              <CaptureCard
                capture={capture}
                key={capture.id}
                onRemove={onRemoveCapture}
                onSave={onSaveCapture}
              />
            ))}
          </ul>
        </section>
      )}

      {state.kind === "ready" && (entries.length > 0 || captures.length > 0) && (
        <footer className="scanlist-foot">
          <button className="button button-secondary" onClick={onClearAll} type="button">
            Alle Scans von diesem Gerät entfernen
          </button>
        </footer>
      )}
    </main>
  );
}
