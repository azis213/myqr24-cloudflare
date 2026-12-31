/**
 * QR-Geometrie ohne Bibliothek: dunkle Module, SVG, PNG und Download.
 *
 * Der QR wird **vollständig im Client** erzeugt. `tagQr.ts` (mit `qrcode`)
 * liefert nur die Matrix; alles Weitere — SVG für die Anzeige, SVG/PNG für den
 * Download — entsteht hier ohne Laufzeit-Abhängigkeit. So bleibt der Startbundle
 * klein und die Bibliothek kommt erst mit dem Klick „QR-Code anzeigen".
 */

export interface QrMatrix {
  /** Kantenlänge in Modulen (ohne Ruhezone). */
  size: number;
  /** `data[row * size + col] === 1` → dunkles Modul. */
  data: Uint8Array;
}

export interface QrRenderOptions {
  /** Ruhezone in Modulen; für Druck mindestens 4 (QR-Standard). */
  margin?: number;
  /** Farbe der Module. */
  dark?: string;
  /** Hintergrundfarbe. */
  light?: string;
}

/** Ein waagerechter Lauf dunkler Module – ein Rechteck statt n Einzelmodule. */
export interface QrRun {
  row: number;
  start: number;
  length: number;
}

export const QR_MARGIN = 4;
export const QR_DARK = "#0A2540";
export const QR_LIGHT = "#ffffff";
/** Kantenlänge des PNG-Downloads in Pixeln. */
export const QR_PNG_SIZE = 1024;

function isDark(matrix: QrMatrix, row: number, col: number): boolean {
  return matrix.data[row * matrix.size + col] === 1;
}

/** Fasst dunkle Module je Zeile zu Rechtecken zusammen (weniger SVG-Knoten). */
export function qrRuns(matrix: QrMatrix): QrRun[] {
  const runs: QrRun[] = [];

  for (let row = 0; row < matrix.size; row += 1) {
    let start = -1;
    for (let col = 0; col <= matrix.size; col += 1) {
      const dark = col < matrix.size && isDark(matrix, row, col);
      if (dark && start < 0) start = col;
      else if (!dark && start >= 0) {
        runs.push({ row, start, length: col - start });
        start = -1;
      }
    }
  }

  return runs;
}

/** Kantenlänge inklusive Ruhezone (Einheit: Module). */
export function qrExtent(matrix: QrMatrix, margin: number = QR_MARGIN): number {
  return matrix.size + margin * 2;
}

/** SVG als String – Grundlage für den Datei-Download. */
export function qrSvgMarkup(matrix: QrMatrix, options: QrRenderOptions = {}): string {
  const margin = options.margin ?? QR_MARGIN;
  const dark = options.dark ?? QR_DARK;
  const light = options.light ?? QR_LIGHT;
  const extent = qrExtent(matrix, margin);

  const rects = qrRuns(matrix)
    .map((run) => `<rect x="${margin + run.start}" y="${margin + run.row}" width="${run.length}" height="1"/>`)
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${extent} ${extent}" shape-rendering="crispEdges">`,
    `<rect width="${extent}" height="${extent}" fill="${light}"/>`,
    `<g fill="${dark}">${rects}</g>`,
    "</svg>",
  ].join("");
}

/** Dieselbe Grafik als Data-URL (Download ohne Blob-Verwaltung). */
export function qrSvgDataUrl(matrix: QrMatrix, options: QrRenderOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvgMarkup(matrix, options))}`;
}

/**
 * PNG als Data-URL, auf der Leinwand gezeichnet (nur Browser).
 * Ohne `document` (Tests, Server) gibt es bewusst keinen Wert.
 */
export function qrPngDataUrl(
  matrix: QrMatrix,
  options: QrRenderOptions & { pixelSize?: number } = {},
): string {
  if (typeof document === "undefined") return "";

  const margin = options.margin ?? QR_MARGIN;
  const extent = qrExtent(matrix, margin);
  const pixelSize = options.pixelSize ?? QR_PNG_SIZE;
  const scale = Math.max(1, Math.floor(pixelSize / extent));
  const side = extent * scale;

  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) return "";

  context.fillStyle = options.light ?? QR_LIGHT;
  context.fillRect(0, 0, side, side);
  context.fillStyle = options.dark ?? QR_DARK;
  for (const run of qrRuns(matrix)) {
    context.fillRect((margin + run.start) * scale, (margin + run.row) * scale, run.length * scale, scale);
  }

  return canvas.toDataURL("image/png");
}

/** Dateiname des Downloads: `myqr24-<tagId>.png|.svg`. */
export function qrDownloadName(tagId: string, extension: "png" | "svg"): string {
  return `myqr24-${tagId.trim().toLowerCase()}.${extension}`;
}

/** Startet den Download einer Data-URL über einen unsichtbaren Link. */
export function triggerDownload(dataUrl: string, fileName: string): void {
  if (!dataUrl || typeof document === "undefined") return;

  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}