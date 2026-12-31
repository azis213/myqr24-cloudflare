import { describe, expect, it } from "vitest";
import { scanTagUrl } from "../../config/scanOrigin";
import { QR_MARGIN, qrExtent, qrRuns, type QrMatrix } from "./matrix";
import { createQrMatrix } from "./tagQr";

/**
 * QR-Erzeugung: Die Matrix entsteht aus der Scan-URL; der Rückweg über `jsqr`
 * beweist, dass der Code tatsächlich lesbar ist (dieselbe Bibliothek, die die
 * App als Decoder-Fallback nutzt).
 */

const staging = { hostname: "app-staging.myqr24.com", protocol: "https:" };
const production = { hostname: "app.myqr24.com", protocol: "https:" };

/** Rastert die Matrix (weiß/schwarz, 8 px je Modul) für den Decoder. */
function rasterize(matrix: QrMatrix, scale = 8): { data: Uint8ClampedArray; side: number } {
  const side = qrExtent(matrix, QR_MARGIN) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);

  for (const run of qrRuns(matrix)) {
    for (let y = (QR_MARGIN + run.row) * scale; y < (QR_MARGIN + run.row + 1) * scale; y += 1) {
      for (let x = (QR_MARGIN + run.start) * scale; x < (QR_MARGIN + run.start + run.length) * scale; x += 1) {
        const index = (y * side + x) * 4;
        data[index] = 0;
        data[index + 1] = 0;
        data[index + 2] = 0;
      }
    }
  }

  return { data, side };
}

async function decode(matrix: QrMatrix): Promise<string | null> {
  const module = await import("jsqr");
  const jsQR = module.default;
  const { data, side } = rasterize(matrix);
  return jsQR(data, side, side, { inversionAttempts: "dontInvert" })?.data ?? null;
}

describe("createQrMatrix", () => {
  it("kodiert die Staging-Scan-URL lesbar", async () => {
    const url = scanTagUrl("4f7k2m", staging);
    expect(url).toBe("https://s.myqr24.com/t/4f7k2m");

    const matrix = createQrMatrix(url);

    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.data).toHaveLength(matrix.size * matrix.size);
    expect(await decode(matrix)).toBe(url);
  });

  it("kodiert die Production-Scan-URL lesbar", async () => {
    const url = scanTagUrl("4f7k2m", production);
    expect(url).toBe("https://p.myqr24.com/t/4f7k2m");

    expect(await decode(createQrMatrix(url))).toBe(url);
  });

  it("lehnt leeren Inhalt ab", () => {
    expect(() => createQrMatrix("")).toThrow(/Leerer Inhalt/);
    expect(() => createQrMatrix("   ")).toThrow(/Leerer Inhalt/);
  });
});