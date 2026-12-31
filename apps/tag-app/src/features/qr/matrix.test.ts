import { describe, expect, it } from "vitest";
import {
  QR_MARGIN,
  qrDownloadName,
  qrExtent,
  qrPngDataUrl,
  qrRuns,
  qrSvgDataUrl,
  qrSvgMarkup,
  triggerDownload,
  type QrMatrix,
} from "./matrix";

/**
 * QR-Geometrie: Läufe, SVG und Download-Bausteine. Die Erzeugung der Matrix
 * selbst prüft `tagQr.test.ts` (dort mit Rückweg über jsQR).
 */

/** 3×3-Testmatrix: zwei Läufe (Zeile 0: 2 Module, Zeile 2: 2 Module). */
const matrix: QrMatrix = {
  size: 3,
  data: Uint8Array.from([
    1, 1, 0,
    0, 0, 0,
    0, 1, 1,
  ]),
};

describe("qrRuns", () => {
  it("fasst waagerechte Module zu Läufen zusammen", () => {
    expect(qrRuns(matrix)).toEqual([
      { row: 0, start: 0, length: 2 },
      { row: 2, start: 1, length: 2 },
    ]);
  });

  it("liefert für ein leeres Raster keine Läufe", () => {
    expect(qrRuns({ size: 2, data: Uint8Array.from([0, 0, 0, 0]) })).toEqual([]);
  });
});

describe("qrExtent", () => {
  it("rechnet die Ruhezone beidseitig hinzu", () => {
    expect(QR_MARGIN).toBe(4);
    expect(qrExtent(matrix)).toBe(11);
    expect(qrExtent(matrix, 1)).toBe(5);
  });
});

describe("qrSvgMarkup", () => {
  it("zeichnet Hintergrund und Module mit Ruhezone", () => {
    const svg = qrSvgMarkup(matrix);

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('viewBox="0 0 11 11"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#0A2540"');
    // Ruhezone 4: Zeile 0 beginnt bei y=4, Zeile 2 bei y=6.
    expect(svg).toContain('<rect x="4" y="4" width="2" height="1"/>');
    expect(svg).toContain('<rect x="5" y="6" width="2" height="1"/>');
  });

  it("liefert eine Data-URL mit demselben SVG", () => {
    const dataUrl = qrSvgDataUrl(matrix);

    expect(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(dataUrl.split(",")[1] ?? "")).toBe(qrSvgMarkup(matrix));
  });
});

describe("Download-Bausteine", () => {
  it("benennt die Datei nach der TAG-ID", () => {
    expect(qrDownloadName("4F7K2M", "png")).toBe("myqr24-4f7k2m.png");
    expect(qrDownloadName(" 4f7k2m ", "svg")).toBe("myqr24-4f7k2m.svg");
  });

  it("erzeugt ohne Browser kein PNG", () => {
    // Node-Umgebung: kein `document` → bewusst leer statt Absturz.
    expect(qrPngDataUrl(matrix)).toBe("");
  });

  it("tut ohne Browser beim Download nichts", () => {
    expect(() => triggerDownload("data:image/png;base64,AAAA", "x.png")).not.toThrow();
    expect(() => triggerDownload("", "x.png")).not.toThrow();
  });
});