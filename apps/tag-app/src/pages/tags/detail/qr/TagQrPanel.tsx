import { useMemo, useState } from "react";
import { displayScanUrl, scanTagUrl } from "../../../../config/scanOrigin";
import {
  QR_DARK,
  QR_LIGHT,
  QR_MARGIN,
  qrDownloadName,
  qrExtent,
  qrPngDataUrl,
  qrRuns,
  qrSvgDataUrl,
  triggerDownload,
  type QrMatrix,
} from "../../../../features/qr/matrix";
import "../../../../styles/detail.css";

/**
 * Panel „QR & Link" der TAG-Übersicht (Spezifikation §7.4).
 *
 * Der QR entsteht **im Client** und wird nicht automatisch gerendert: Erst der
 * Button „QR-Code anzeigen" lädt die QR-Bibliothek (eigener Chunk) und baut die
 * Grafik. Angezeigt wird die kanonische Scan-URL (`scanTagUrl`: `p.`/`s.myqr24.com`
 * bzw. lokal der Edge-Port), dieselbe Adresse, die auf dem gedruckten TAG steht.
 * Download als PNG (1024 px) und SVG – beide ohne Server.
 */

export type TagQrState =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "ready"; url: string; matrix: QrMatrix }
  | { kind: "error"; message: string };

export interface TagQrPanelProps {
  tagId: string;
  displayName: string;
  /** Nur für Tests: Startzustand ohne Effekte (z. B. „ready"). */
  initial?: TagQrState;
}

/** SVG direkt aus den Modulen – keine Fremdmarkup-Injektion. */
function QrSvg({ matrix, label }: { matrix: QrMatrix; label: string }) {
  const extent = qrExtent(matrix, QR_MARGIN);
  const runs = useMemo(() => qrRuns(matrix), [matrix]);

  return (
    <svg
      aria-label={label}
      className="tag-qr-svg"
      role="img"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${extent} ${extent}`}
    >
      <rect fill={QR_LIGHT} height={extent} width={extent} />
      <g fill={QR_DARK}>
        {runs.map((run) => (
          <rect
            height={1}
            key={`${run.row}-${run.start}`}
            width={run.length}
            x={QR_MARGIN + run.start}
            y={QR_MARGIN + run.row}
          />
        ))}
      </g>
    </svg>
  );
}

export function TagQrPanel({ tagId, displayName, initial }: TagQrPanelProps) {
  const [state, setState] = useState<TagQrState>(initial ?? { kind: "closed" });
  const [notice, setNotice] = useState<string>();

  const scanHint = useMemo(() => {
    try {
      return displayScanUrl(scanTagUrl(tagId));
    } catch {
      return undefined;
    }
  }, [tagId]);

  const open = state.kind === "ready" || state.kind === "loading";

  async function show() {
    setState({ kind: "loading" });
    setNotice(undefined);
    try {
      const url = scanTagUrl(tagId);
      // Lazy: `qrcode` kommt erst mit diesem Klick in den Browser.
      const { createQrMatrix } = await import("../../../../features/qr/tagQr");
      setState({ kind: "ready", url, matrix: createQrMatrix(url) });
    } catch {
      setState({
        kind: "error",
        message: "Der QR-Code konnte nicht erzeugt werden. Bitte erneut versuchen.",
      });
    }
  }

  function hide() {
    setState({ kind: "closed" });
    setNotice(undefined);
  }

  function download(extension: "png" | "svg") {
    if (state.kind !== "ready") return;
    const name = qrDownloadName(tagId, extension);

    if (extension === "svg") {
      triggerDownload(qrSvgDataUrl(state.matrix), name);
      return;
    }

    const png = qrPngDataUrl(state.matrix);
    if (!png) {
      setNotice("PNG kann dieser Browser nicht erzeugen – nutze bitte SVG.");
      return;
    }
    triggerDownload(png, name);
  }

  async function copy() {
    if (state.kind !== "ready") return;
    try {
      await navigator.clipboard.writeText(state.url);
      setNotice("Link kopiert.");
    } catch {
      setNotice("Kopieren ist in diesem Browser nicht erlaubt.");
    }
  }

  return (
    <section className="panel" data-panel="qr">
      <header className="panel-head">
        <h2>QR &amp; Link</h2>
        <span className="chip chip--ghost">{tagId.toUpperCase()}</span>
      </header>

      {scanHint && (
        <p className="panel-hint">
          Scan-Adresse: <code className="tag-qr-url">{scanHint}</code>
        </p>
      )}

      <div className="tag-qr-actions">
        {state.kind === "ready" ? (
          <button
            aria-controls="tag-qr-view"
            aria-expanded="true"
            className="button button-secondary"
            onClick={hide}
            type="button"
          >
            QR-Code ausblenden
          </button>
        ) : (
          <button
            aria-busy={state.kind === "loading" || undefined}
            aria-controls="tag-qr-view"
            aria-expanded={open}
            className="button button-secondary"
            disabled={state.kind === "loading"}
            onClick={() => void show()}
            type="button"
          >
            {state.kind === "loading" ? "QR-Code wird erzeugt …" : "QR-Code anzeigen"}
          </button>
        )}
      </div>

      {state.kind === "error" && (
        <p className="error-text" role="alert">
          {state.message}
        </p>
      )}

      {state.kind === "ready" && (
        <div className="tag-qr" id="tag-qr-view">
          <QrSvg
            label={`QR-Code für ${displayName} (TAG ${tagId.toUpperCase()}) – führt zu ${state.url}`}
            matrix={state.matrix}
          />
          <p className="panel-hint tag-qr-url">
            <code>{state.url}</code>
          </p>
          <div className="tag-qr-actions">
            <button className="button button-primary" onClick={() => download("png")} type="button">
              PNG herunterladen
            </button>
            <button className="button button-secondary" onClick={() => download("svg")} type="button">
              SVG herunterladen
            </button>
            <button className="button button-secondary" onClick={() => void copy()} type="button">
              Link kopieren
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}