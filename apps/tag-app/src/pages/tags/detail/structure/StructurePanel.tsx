import type { TagDashboard, TagDetail } from "../../../../api/types";
import { formatBytes } from "../../TagCard";
import type { StructureKind, StructurePanel as Panel } from "./structure";
import "../../../../styles/detail.css";

/**
 * Ein Struktur-Panel des TAG-Details (Umsetzungsplan §8.7).
 *
 * Es zeigt **nur das Gerüst**: gleiche Karten und Raster wie später, aber ohne
 * Inhalte. Jedes Panel trägt `data-structure="true"` und ein Badge „Struktur";
 * Platzhalter sind `aria-hidden`, für Screenreader steht ein Satz dabei.
 */

export interface StructurePanelProps {
  panel: Panel;
  detail: TagDetail;
  dashboard?: TagDashboard;
  storagePercent?: number;
}

function Slots({ count, label }: { count: number; label: string }) {
  return (
    <div aria-hidden="true" className={`structure-grid structure-grid--${label}`}>
      {Array.from({ length: count }, (_, index) => (
        <span className="structure-slot" key={index} />
      ))}
    </div>
  );
}

function rows(count: number, columns: string[]) {
  return (
    <ul aria-hidden="true" className="structure-rows">
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          {columns.map((column) => (
            <span className="structure-line" key={column} />
          ))}
        </li>
      ))}
    </ul>
  );
}

function checklist() {
  const items = ["Gästeseite eingerichtet", "Galerie freigegeben", "QR gedruckt", "Testnachricht gesendet"];
  return (
    <ul className="structure-checklist">
      {items.map((item) => (
        <li key={item}>
          <span aria-hidden="true" className="structure-check" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function body(
  kind: StructureKind,
  panel: Panel,
  detail: TagDetail,
  dashboard: TagDashboard | undefined,
  percent: number | undefined,
) {
  switch (kind) {
    case "hero":
      return <div aria-hidden="true" className="structure-hero" />;
    case "text":
      return (
        <div aria-hidden="true" className="structure-text">
          {rows(2, ["full"])}
        </div>
      );
    case "metrics":
      return (
        <dl className="structure-metrics">
          <div>
            <dt>Fotos</dt>
            <dd>{dashboard?.photos ?? 0}</dd>
          </div>
          <div>
            <dt>Videos</dt>
            <dd>{dashboard?.videos ?? 0}</dd>
          </div>
          <div>
            <dt>Tage online</dt>
            <dd>{dashboard?.daysToExpiry ?? "–"}</dd>
          </div>
          <div>
            <dt>Plätze</dt>
            <dd>{dashboard?.participants ?? 0}</dd>
          </div>
        </dl>
      );
    case "window":
      return (
        <ul className="structure-window">
          <li>
            <span>Ablauf vor dem Fest</span>
            <em>geplant</em>
          </li>
          <li>
            <span>Galerie nach dem Fest</span>
            <em>geplant</em>
          </li>
        </ul>
      );
    case "gallery":
      return <Slots count={panel.slots ?? 6} label="gallery" />;
    case "documents":
      return rows(panel.slots ?? 3, ["kind", "title"]);
    case "maintenance":
      return rows(panel.slots ?? 3, ["date", "text"]);
    case "notice":
      return (
        <div aria-hidden="true" className="structure-notice">
          <span className="structure-line" />
          <span className="structure-line" />
        </div>
      );
    case "finder-form":
      return (
        <div aria-hidden="true" className="structure-form">
          <span className="structure-line" />
          <span className="structure-line" />
          <span className="structure-button" />
        </div>
      );
    case "contact":
      return (
        <p className="structure-value">
          Kontaktweg: <strong>{detail.contactMethod ?? "Formular"}</strong>
        </p>
      );
    case "reports":
      return rows(panel.slots ?? 5, ["date", "text", "status"]);
    case "finder-preview":
      return <div aria-hidden="true" className="structure-preview" />;
    case "target":
      return (
        <p className="structure-value">
          <code>{detail.targetUrl ?? "noch keine Ziel-URL"}</code>
        </p>
      );
    case "validity":
      return (
        <p className="structure-value">
          {detail.validUntil
            ? `gültig bis ${new Date(detail.validUntil).toLocaleDateString("de-DE")}`
            : "Laufzeit wird beim Kauf gesetzt"}
        </p>
      );
    case "preview":
      return <p className="structure-value">Vorschau öffnet die öffentliche Ansicht – sie folgt mit dem Rendering.</p>;
    case "qr":
      return (
        <div aria-hidden="true" className="structure-qr">
          QR
        </div>
      );
    case "checklist":
      return checklist();
    case "activity":
      return <div aria-hidden="true" className="structure-bars" />;
    case "participants":
      return (
        <p className="structure-value">
          {dashboard?.participants ?? 0} von {dashboard?.participants ?? 0} haben etwas geteilt.
        </p>
      );
    case "storage": {
      const used = dashboard?.storageBytes ?? 0;
      const limit = dashboard?.storageLimitBytes;
      return (
        <div className="structure-storage">
          <p className="structure-value">
            {formatBytes(used)}
            {limit ? ` von ${formatBytes(limit)}` : " · Grenze folgt aus dem Tarif"}
          </p>
          <div aria-hidden="true" className="tag-row-storage">
            <span style={{ width: `${percent ?? 0}%` }} />
          </div>
        </div>
      );
    }
    default:
      return null;
  }
}

export function StructurePanel({ panel, detail, dashboard, storagePercent }: StructurePanelProps) {
  return (
    <section className="panel panel--structure" data-panel={panel.key} data-structure="true">
      <header className="panel-head">
        <h2>{panel.title}</h2>
        <span className="chip chip--ghost">Struktur</span>
      </header>
      {panel.hint && <p className="panel-hint">{panel.hint}</p>}
      {body(panel.kind, panel, detail, dashboard, storagePercent)}
      <p className="visually-hidden">Struktur, Inhalte folgen.</p>
    </section>
  );
}

