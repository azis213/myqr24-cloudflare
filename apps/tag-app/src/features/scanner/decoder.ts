/**
 * QR-Decoder des Scanners (Spezifikation 1.9, §3.9).
 *
 * Schnellpfad ist der native `BarcodeDetector` (Chromium). Fehlt er – etwa in
 * Safari –, wird `jsqr` **dynamisch** nachgeladen; der Code landet dadurch in
 * einem eigenen Chunk und wird erst beim ersten Scan benötigt.
 */
export type DecoderName = "native" | "jsqr";

export interface ScanDecoder {
  name: DecoderName;
  decode(video: HTMLVideoElement): Promise<string | null>;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue?: string }[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

type GlobalWithBarcodeDetector = typeof globalThis & { BarcodeDetector?: BarcodeDetectorConstructor };

async function nativeDecoder(): Promise<ScanDecoder | null> {
  const ctor = (globalThis as GlobalWithBarcodeDetector).BarcodeDetector;
  if (!ctor) return null;
  try {
    const formats = await ctor.getSupportedFormats?.();
    if (formats && !formats.includes("qr_code")) return null;
    const detector = new ctor({ formats: ["qr_code"] });
    return {
      name: "native",
      async decode(video) {
        if (!video.videoWidth || !video.videoHeight) return null;
        const codes = await detector.detect(video);
        return codes.find((code) => typeof code.rawValue === "string" && code.rawValue.length > 0)?.rawValue ?? null;
      },
    };
  } catch {
    return null;
  }
}

async function jsqrModule() {
  try {
    const module = await import("jsqr");
    return module.default;
  } catch {
    return null;
  }
}

async function jsqrDecoder(): Promise<ScanDecoder | null> {
  if (typeof document === "undefined") return null;
  const jsQR = await jsqrModule();
  if (!jsQR) return null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;

  return {
    name: "jsqr",
    async decode(video) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return null;
      // Auf 640 px verkleinern: schneller und für QR-Codes ausreichend.
      const scale = Math.min(1, 640 / width);
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
      return result?.data && result.data.length > 0 ? result.data : null;
    },
  };
}

export async function createScanDecoder(prefer: "auto" | "jsqr" = "auto"): Promise<ScanDecoder> {
  if (prefer === "auto") {
    const native = await nativeDecoder();
    if (native) return native;
  }
  const fallback = await jsqrDecoder();
  if (fallback) return fallback;
  throw new Error("Kein QR-Decoder verfügbar.");
}

/** Foto-Fallback: ein Bild aus der Kamera-App decodieren (immer über `jsqr`). */
export async function decodeImageFile(file: Blob): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const jsQR = await jsqrModule();
  if (!jsQR) return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const result = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
    return result?.data && result.data.length > 0 ? result.data : null;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
