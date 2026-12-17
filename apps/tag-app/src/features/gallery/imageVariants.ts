/**
 * Clientseitige Bildvarianten (Spezifikation §8.4).
 *
 * Cloudflare-Workers können Bilder nicht skalieren (kein Sharp, kein WASM zur
 * Laufzeit). Deshalb erzeugt der Browser `small` (Kachel) und `medium`
 * (Großansicht) und lädt beide zusammen mit dem Original hoch.
 *
 * Alle Maße sind reine Mathematik und separat testbar; nur `prepareImage`
 * braucht DOM/Canvas.
 */

export interface VariantSpec {
  maxEdge: number;
  quality: number;
}

/** Kachel in der Galerie. */
export const SMALL_VARIANT: VariantSpec = { maxEdge: 480, quality: 0.72 };
/** Großansicht/Hero. */
export const MEDIUM_VARIANT: VariantSpec = { maxEdge: 1600, quality: 0.82 };
/** Obergrenze für ein re-encodiertes Original (nicht unterstützte Formate). */
export const ORIGINAL_MAX_EDGE = 2560;

/** Formate, die die API annimmt (Endung und Content-Type müssen passen). */
const SUPPORTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export interface PreparedImage {
  /** Original (unverändert oder als JPEG re-encodiert). */
  original: File;
  small: Blob;
  medium: Blob;
}

/** Skaliert proportional in die Grenze; nie vergrößern. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function isSupportedImage(file: File): boolean {
  return SUPPORTED_TYPES.has(file.type.split(";", 1)[0].trim().toLowerCase());
}

function dimensionsOf(source: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  return "naturalWidth" in source
    ? { width: source.naturalWidth, height: source.naturalHeight }
    : { width: source.width, height: source.height };
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      // EXIF-Orientierung anwenden, sonst stehen Handyfotos auf dem Kopf.
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* Fallback unten */
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Das Bild konnte nicht gelesen werden."));
    };
    image.src = url;
  });
}

async function encode(source: ImageBitmap | HTMLImageElement, spec: VariantSpec): Promise<Blob> {
  const size = dimensionsOf(source);
  const target = fitWithin(size.width, size.height, spec.maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Das Bild konnte nicht verarbeitet werden.");
  context.drawImage(source as CanvasImageSource, 0, 0, target.width, target.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", spec.quality));
  if (!blob) throw new Error("Das Bild konnte nicht verarbeitet werden.");
  return blob;
}

function fileNameWithoutExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.replace(/[^\w.-]+/g, "_").slice(0, 80) || "bild";
}

/**
 * Erzeugt `small` und `medium`. Das Original bleibt unverändert, sofern die API
 * das Format annimmt; sonst wird es als JPEG (max. 2560 px) re-encodiert, damit
 * der Upload nicht an der Endung scheitert (z. B. HEIC vom iPhone).
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const source = await decode(file);
  try {
    const [small, medium] = [await encode(source, SMALL_VARIANT), await encode(source, MEDIUM_VARIANT)];
    let original = file;
    if (!isSupportedImage(file)) {
      const size = dimensionsOf(source);
      const target = fitWithin(size.width, size.height, ORIGINAL_MAX_EDGE);
      const canvas = document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Das Bild konnte nicht verarbeitet werden.");
      context.drawImage(source as CanvasImageSource, 0, 0, target.width, target.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("Das Bild konnte nicht verarbeitet werden.");
      original = new File([blob], `${fileNameWithoutExtension(file.name)}.jpg`, { type: "image/jpeg" });
    }
    return { original, small, medium };
  } finally {
    const closeable = source as ImageBitmap;
    if (typeof closeable.close === "function") closeable.close();
  }
}
