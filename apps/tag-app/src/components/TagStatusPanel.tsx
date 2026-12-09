import type { TagRenderDocument, TagRenderSummary } from "../rendering/types";
import type { TagBootstrap } from "../services/tagAccessService";

/** Ein API-Aufruf der aktuellen Ansicht, wie er im Diagnosebereich erscheint. */
export interface StatusRequest {
  label: string;
  method: string;
  url: string;
  /** HTTP-Status, `offen`, `uebersprungen` oder eine Fehlerkennung. */
  status: string;
}

export interface TagStatusPanelProps {
  tagId: string;
  /** Signatur-Parameter des Edge-Redirects, sofern die URL sie enthielt. */
  bootstrap: TagBootstrap | null;
  accessMode: "offen" | "public" | "pin";
  requests: StatusRequest[];
  document?: TagRenderDocument;
  summary?: TagRenderSummary;
  fixture?: boolean;
}

function formatTimestamp(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "-";
  return new Date(value).toISOString().replace(".000Z", "Z");
}

/** Restlaufzeit der Scan-Signatur in Minuten (negativ = abgelaufen). */
export function remainingMinutes(bootstrap: TagBootstrap, now = Date.now()): number {
  return Math.round((bootstrap.expiresAt - now) / 60000);
}

function shorten(value: string, keep = 8): string {
  return value.length <= keep * 2 + 1 ? value : `${value.slice(0, keep)}...${value.slice(-keep)}`;
}

/**
 * Diagnosebereich unter dem TAG-Panel (nur Staging). Zeigt die internen Daten
 * der Weiterleitung: Signatur-Parameter, Ablauf, Sitzungsart, Dokumentkennzahlen
 * und die tatsaechlich aufgerufenen Endpunkte mit HTTP-Status.
 */
export function TagStatusPanel({ tagId, bootstrap, accessMode, requests, document, summary, fixture }: TagStatusPanelProps) {
  const minutes = bootstrap ? remainingMinutes(bootstrap) : undefined;

  return (
    <section className="tag-diagnostics" aria-label="Diagnose der TAG-Weiterleitung">
      <header className="tag-diagnostics-head">
        <h2>Diagnose (Staging)</h2>
        <span className={`status-pill ${bootstrap ? "is-ok" : "is-warn"}`}>
          {fixture ? "Fixture-Daten" : bootstrap ? "Edge-Signatur vorhanden" : "keine Signatur"}
        </span>
      </header>

      <dl className="tag-diagnostics-grid">
        <div><dt>TAG-ID</dt><dd><code>{tagId || "-"}</code></dd></div>
        <div><dt>Sitzung</dt><dd>{accessMode === "pin" ? "PIN bestaetigt" : accessMode === "public" ? "oeffentlich bestaetigt" : "offen"}</dd></div>
        <div><dt>Modus der Signatur</dt><dd>{bootstrap?.mode ?? "-"}</dd></div>
        <div><dt>Access-Version</dt><dd>{bootstrap?.accessVersion ?? "-"}</dd></div>
        <div><dt>Content-Revision</dt><dd>{bootstrap?.revision ?? "-"}</dd></div>
        <div><dt>Nonce</dt><dd><code>{bootstrap ? shorten(bootstrap.nonce, 6) : "-"}</code></dd></div>
        <div><dt>Ablauf</dt><dd>{bootstrap ? `${formatTimestamp(bootstrap.expiresAt)} (${minutes} min)` : "-"}</dd></div>
        <div><dt>Signatur</dt><dd><code>{bootstrap ? `${bootstrap.signature.length} Zeichen` : "-"}</code></dd></div>
        <div><dt>Dokument-Schema</dt><dd>{document?.schema ?? summary?.schema ?? "-"}</dd></div>
        <div><dt>Elemente / Dateien</dt><dd>{summary ? `${summary.elementCount} / ${summary.itemCount}` : "-"}</dd></div>
        <div><dt>Nicht angezeigte Elemente</dt><dd>{summary ? summary.hiddenElementCount : "-"}</dd></div>
        <div><dt>Darstellung</dt><dd>{summary?.presentation ?? "-"}</dd></div>
        <div><dt>Elementtypen</dt><dd>{summary && summary.elementTypes.length > 0 ? summary.elementTypes.join(", ") : "-"}</dd></div>
        <div><dt>Funktionen</dt><dd>{summary && summary.enabledFeatures.length > 0 ? summary.enabledFeatures.join(", ") : "-"}</dd></div>
      </dl>

      <div className="tag-diagnostics-requests">
        <h3>Aufrufe</h3>
        {requests.length === 0 ? (
          <p>Kein API-Aufruf in dieser Ansicht.</p>
        ) : (
          <ul>
            {requests.map((request, index) => (
              <li key={`${request.url}-${index}`}>
                <span className="request-status" data-status={request.status}>{request.status}</span>
                <code>{request.method} {request.url}</code>
                <small>{request.label}</small>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="tag-diagnostics-hint">
        Die Sitzung liegt ausschliesslich in einem HttpOnly-Cookie (<code>myqr24_tag_access</code>,
        Path=/api, SameSite=Strict). Die App kann sie nicht lesen und speichert keinen Token.
      </p>
    </section>
  );
}