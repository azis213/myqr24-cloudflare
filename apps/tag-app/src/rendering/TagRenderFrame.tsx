import type { ReactNode } from "react";
import type { RenderLayout, TagRenderDocument, TagRenderSummary } from "./types";
import { themeVariables } from "./theme";
import { containerMaxWidth } from "./layout";

const FEATURE_LABELS: Record<string, string> = {
  vault: "Archiv",
  "lost-found": "Fund melden",
  guestbook: "Gästebuch",
  "check-in": "Check-in",
};

const PRESENTATION_LABELS: Record<string, string> = {
  standard: "Standard",
  gallery: "Galerie",
  "public-page": "Öffentliche Seite",
  "museum-exhibit": "Ausstellungsobjekt",
  "summit-guide": "POI & Gipfel",
  wedding: "Hochzeit",
};

export function presentationLabel(presentation: string | undefined): string {
  return (presentation && PRESENTATION_LABELS[presentation]) ?? "Standard";
}

export function featureLabel(feature: string): string {
  return FEATURE_LABELS[feature] ?? feature;
}

export interface TagRenderFrameProps {
  document: TagRenderDocument;
  summary: TagRenderSummary;
  layout?: RenderLayout;
  children: ReactNode;
  /** Diagnosebereich unterhalb des Panels (Redirect- und Session-Status). */
  statusSlot?: ReactNode;
}

/**
 * Panel-Rahmen der TAG-Ansicht: TAG-Kontext, Kopfzeile, Inhalt, Funktionsleiste
 * und öffentlicher Hinweis. Der Rahmen setzt die Theme-Variablen des Dokuments,
 * damit ein TAG-Theme die App-Farben ueberschreibt, ohne das Stylesheet zu
 * aendern.
 */
export function TagRenderFrame({ document, summary, layout, children, statusSlot }: TagRenderFrameProps) {
  const tag = document.view?.tag;
  const tagId = typeof tag?.id === "string" ? tag.id : document.tagId;
  const title = summary.displayName ?? tag?.displayName ?? "myQR24 TAG";

  return (
    <main
      className="tag-panel"
      data-theme={document.view?.theme?.colorMode === "dark" ? "dark" : "light"}
      style={{ ...themeVariables(document.view?.theme), maxWidth: containerMaxWidth(layout), marginInline: "auto" }}
    >
      <section className="tag-context" aria-label="TAG-Kontext">
        <span>TAG</span>
        <strong>{tagId.toUpperCase()}</strong>
        <span className="presentation-badge">{presentationLabel(summary.presentation ?? tag?.presentation)}</span>
      </section>

      <header className="tag-panel-header">
        <h1>{title}</h1>
        <dl className="tag-panel-meta">
          <div><dt>Revision</dt><dd>{summary.revision ?? "–"}</dd></div>
          <div><dt>Elemente</dt><dd>{summary.elementCount}</dd></div>
          <div><dt>Dateien</dt><dd>{summary.itemCount}</dd></div>
        </dl>
      </header>

      <div className="tag-panel-body">{children}</div>

      {summary.enabledFeatures.length > 0 && (
        <section className="feature-bar" aria-label="Aktivierte Funktionen">
          <p>Für dieses TAG aktiv</p>
          <div>
            {summary.enabledFeatures.map((feature) => <span key={feature}>{featureLabel(feature)}</span>)}
          </div>
        </section>
      )}

      <p className="public-notice">Öffentliche Ansicht · Private Inhalte und Kontaktdaten werden nicht angezeigt.</p>

      {statusSlot ? <div className="tag-panel-status">{statusSlot}</div> : null}
    </main>
  );
}