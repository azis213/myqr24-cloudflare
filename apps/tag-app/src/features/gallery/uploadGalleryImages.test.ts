import { describe, expect, it, vi } from "vitest";
import { buildVariantForm, uploadGalleryImages, type GalleryUploadProgress } from "./uploadGalleryImages";

const prepared = () => ({
  original: new File(["original"], "bild.jpg", { type: "image/jpeg" }),
  small: new Blob(["small"], { type: "image/jpeg" }),
  medium: new Blob(["medium"], { type: "image/jpeg" }),
});

const file = (name: string) => new File([name], name, { type: "image/jpeg" });

describe("Galerie-Upload", () => {
  it("baut das Multipart-Formular mit Original, small und medium", () => {
    const form = buildVariantForm(prepared());
    expect(form.get("original")).toBeInstanceOf(File);
    expect((form.get("original") as File).name).toBe("bild.jpg");
    expect((form.get("small") as File).name).toBe("small.jpg");
    expect((form.get("medium") as File).name).toBe("medium.jpg");
  });

  it("lädt sequenziell und meldet den Fortschritt", async () => {
    const progress: GalleryUploadProgress[] = [];
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ status: "created" }), { status: 201 })) as unknown as typeof fetch;

    const result = await uploadGalleryImages({
      tagId: "ab12cd",
      elementId: "cel_gallery",
      files: [file("a.jpg"), file("b.jpg")],
      contributorLabel: "Anna",
      prepare: async () => prepared(),
      fetchImpl,
      onProgress: (entry) => progress.push(entry),
    });

    expect(result).toMatchObject({ uploaded: 2, failed: [], aborted: false });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const firstCall = (fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[0];
    expect(String(firstCall[0])).toBe("/api/v1/tags/ab12cd/elements/cel_gallery/items");
    const headers = (firstCall[1] as RequestInit).headers as Record<string, string>;
    expect(headers["x-contributor-label"]).toBe("Anna");
    expect(progress.filter((entry) => entry.phase === "uploaded")).toHaveLength(2);
  });

  it("übersetzt Serverfehler neutral und bricht auf Wunsch ab", async () => {
    const fullSlot = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "slot_full" } }), { status: 409 })) as unknown as typeof fetch;

    const failed = await uploadGalleryImages({
      tagId: "ab12cd",
      elementId: "cel_gallery",
      files: [file("a.jpg")],
      prepare: async () => prepared(),
      fetchImpl: fullSlot,
    });
    expect(failed.uploaded).toBe(0);
    expect(failed.failed[0]?.message).toBe("Die Galerie ist voll.");

    const controller = new AbortController();
    controller.abort();
    const aborted = await uploadGalleryImages({
      tagId: "ab12cd",
      elementId: "cel_gallery",
      files: [file("a.jpg")],
      signal: controller.signal,
      prepare: async () => prepared(),
      fetchImpl: fullSlot,
    });
    expect(aborted).toMatchObject({ uploaded: 0, aborted: true });
    expect(fullSlot).toHaveBeenCalledTimes(1);
  });
});
