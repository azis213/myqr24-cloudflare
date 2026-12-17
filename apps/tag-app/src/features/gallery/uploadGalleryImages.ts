import { prepareImage, type PreparedImage } from "./imageVariants";

/**
 * Upload in eine Galerie (Spezifikation §8.4): Der Client bereitet je Bild
 * `small`/`medium` vor und lädt alle drei Varianten in **einem** Multipart-Request.
 * Sequenziell, damit der Speicher auf dem Gerät nicht überläuft und der
 * Fortschritt ehrlich bleibt.
 */

const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

export interface GalleryUploadProgress {
  index: number;
  total: number;
  filename: string;
  phase: "preparing" | "uploading" | "uploaded" | "failed";
  message?: string;
}

export interface GalleryUploadFailure {
  filename: string;
  message: string;
}

export interface GalleryUploadResult {
  uploaded: number;
  failed: GalleryUploadFailure[];
  aborted: boolean;
}

export interface GalleryUploadOptions {
  tagId: string;
  elementId: string;
  files: File[];
  /** Freiwilliger Anzeigename; landet im Header, nicht im Formular. */
  contributorLabel?: string;
  signal?: AbortSignal;
  /** Nur für Tests: Vorbereitung und fetch ersetzen. */
  prepare?: (file: File) => Promise<PreparedImage>;
  fetchImpl?: typeof fetch;
  onProgress?: (progress: GalleryUploadProgress) => void;
}

/** Multipart-Body mit Original und den beiden Varianten. */
export function buildVariantForm(prepared: PreparedImage): FormData {
  const form = new FormData();
  form.append("original", prepared.original, prepared.original.name);
  form.append("small", prepared.small, "small.jpg");
  form.append("medium", prepared.medium, "medium.jpg");
  return form;
}

function neutralMessage(status: number, code?: string): string {
  if (status === 413) return "Das Bild ist zu groß.";
  if (status === 409 && code === "slot_full") return "Die Galerie ist voll.";
  if (status === 409 && code === "principal_limit_reached") return "Du hast bereits die maximale Zahl an Beiträgen erreicht.";
  if (status === 415) return "Dieses Bildformat wird nicht unterstützt.";
  if (status === 403) return "Für dieses Element darfst du nichts hochladen.";
  if (status === 404) return "Der Zugang ist abgelaufen. Bitte den TAG erneut scannen.";
  return "Das Bild konnte nicht hochgeladen werden.";
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Das Bild konnte nicht verarbeitet werden.";
}

export async function uploadGalleryImages(options: GalleryUploadOptions): Promise<GalleryUploadResult> {
  const prepare = options.prepare ?? prepareImage;
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = `/api/v1/tags/${encodeURIComponent(options.tagId)}/elements/${encodeURIComponent(options.elementId)}/items`;
  const total = options.files.length;
  const failed: GalleryUploadFailure[] = [];
  let uploaded = 0;

  for (let index = 0; index < total; index += 1) {
    const file = options.files[index];
    if (options.signal?.aborted) return { uploaded, failed, aborted: true };

    options.onProgress?.({ index, total, filename: file.name, phase: "preparing" });
    let prepared: PreparedImage;
    try {
      prepared = await prepare(file);
      if (prepared.original.size > MAX_ORIGINAL_BYTES) throw new Error("Das Bild ist größer als 25 MB.");
    } catch (error) {
      const message = errorMessageOf(error);
      failed.push({ filename: file.name, message });
      options.onProgress?.({ index, total, filename: file.name, phase: "failed", message });
      continue;
    }

    options.onProgress?.({ index, total, filename: file.name, phase: "uploading" });
    try {
      const headers: Record<string, string> = {};
      const label = options.contributorLabel?.trim();
      if (label) headers["x-contributor-label"] = label.slice(0, 40);
      const response = await fetchImpl(url, {
        method: "POST",
        credentials: "include",
        headers,
        body: buildVariantForm(prepared),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as { error?: { code?: string } } | undefined;
        const message = neutralMessage(response.status, body?.error?.code);
        failed.push({ filename: file.name, message });
        options.onProgress?.({ index, total, filename: file.name, phase: "failed", message });
        continue;
      }
      uploaded += 1;
      options.onProgress?.({ index, total, filename: file.name, phase: "uploaded" });
    } catch {
      if (options.signal?.aborted) return { uploaded, failed, aborted: true };
      const message = "Das Bild konnte nicht hochgeladen werden.";
      failed.push({ filename: file.name, message });
      options.onProgress?.({ index, total, filename: file.name, phase: "failed", message });
    }
  }

  return { uploaded, failed, aborted: options.signal?.aborted === true };
}

/** Eigenen Beitrag löschen (Owner darf alle löschen; die API prüft das). */
export async function deleteGalleryItem(
  tagId: string,
  contentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(
      `/api/v1/tags/${encodeURIComponent(tagId)}/items/${encodeURIComponent(contentId)}`,
      { method: "DELETE", credentials: "include" },
    );
    return response.ok;
  } catch {
    return false;
  }
}

/** Freigeben oder ablehnen (nur Owner; die API prüft die Fähigkeit). */
export async function moderateGalleryItem(
  tagId: string,
  contentId: string,
  decision: "approve" | "reject",
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(
      `/api/v1/tags/${encodeURIComponent(tagId)}/items/${encodeURIComponent(contentId)}/moderate`,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}
