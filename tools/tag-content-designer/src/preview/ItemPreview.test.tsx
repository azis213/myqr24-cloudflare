// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateElement } from "../domain/types";
import type { ViewItem } from "../render/view/types";
import { ItemPreview, PreviewActionBar, previewActionEnabled, ruleAudience } from "./ItemPreview";

const element = (overrides: Partial<TemplateElement> = {}): TemplateElement => ({
  elementId: "cel_gallery",
  elementType: "gallery",
  displayOrder: 10,
  visibility: "public",
  items: { mode: "dynamic", slotIds: ["images"] },
  payload: {
    name: "Galerie",
    toolbar: { filters: ["all", "mine"], orders: ["latest"], defaultFilter: "all", defaultOrder: "latest" },
    layout: "grid",
    groupBy: "none",
    columns: { mobile: 2, tablet: 3, desktop: 4 },
    showCounts: true,
  },
  slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 48, required: false }],
  actions: {
    upload: {
      enabled: true,
      principals: ["guest", "owner"],
      acceptedTypes: ["image"],
      maxItemsPerPrincipal: 12,
      afterUpload: "quarantine",
    },
    delete: { enabled: true, principals: ["owner"] },
  },
  ...overrides,
});

const image = (id: string, label?: string): ViewItem => ({
  id,
  kind: "image",
  url: `https://example.com/${id}.jpg`,
  alt: id,
  createdAt: "2026-06-13T18:00:00Z",
  ...(label ? { contributor: { label } } : {}),
});

const file = (name: string, type = "image/jpeg") => new File(["x"], name, { type });

const uploadField = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[type="file"]')!;

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", {
    value: vi.fn(() => `blob:sim-${Math.random().toString(36).slice(2)}`),
    writable: true,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), writable: true, configurable: true });
});

afterEach(cleanup);

describe("ItemPreview", () => {
  it("zeigt Upload und Löschen, ohne nach der Rolle zu filtern", () => {
    const { container, getByRole } = render(
      <ItemPreview element={element()} items={[image("a")]} kind="image" emptyLabel="leer" />,
    );
    expect(getByRole("button", { name: "Bilder hinzufügen" })).toBeTruthy();
    expect(container.querySelectorAll(".tcp-item-delete")).toHaveLength(1);
    expect(getByRole("button", { name: "Bilder hinzufügen" }).getAttribute("title")).toContain("Gast + Owner");
  });

  it("zeigt ohne Aktionen keine Knöpfe", () => {
    const { container, queryByRole } = render(
      <ItemPreview element={element({ actions: undefined })} items={[image("a")]} kind="image" emptyLabel="leer" />,
    );
    expect(queryByRole("button", { name: "Bilder hinzufügen" })).toBeNull();
    expect(container.querySelectorAll(".tcp-item-delete")).toHaveLength(0);
  });

  it("zeigt den Upload-Knopf auch bei leerer Liste", () => {
    const { getByRole, container } = render(
      <ItemPreview element={element()} items={[]} kind="image" emptyLabel="Noch keine Bilder" />,
    );
    expect(getByRole("button", { name: "Bilder hinzufügen" })).toBeTruthy();
    expect(container.textContent).toContain("Noch keine Bilder");
  });

  it("nimmt eine Bilddatei als simuliertes Item auf und entfernt sie wieder", () => {
    const { container, getByRole } = render(
      <ItemPreview element={element()} items={[image("a")]} kind="image" emptyLabel="leer" />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);

    fireEvent.change(uploadField(container), { target: { files: [file("urlaub.jpg")] } });

    expect(container.querySelectorAll("img")).toHaveLength(2);
    expect(container.textContent).toContain("nur in dieser Vorschau simuliert");
    // `afterUpload: "quarantine"` macht den neuen Beitrag sichtbar als wartend.
    expect(container.textContent).toContain("wartet auf Freigabe");

    fireEvent.click(container.querySelectorAll(".tcp-item-delete")[0]);

    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(getByRole("button", { name: "Bilder hinzufügen" })).toBeTruthy();
  });

  it("weist Dateien mit falschem Typ ab", () => {
    const { container } = render(
      <ItemPreview element={element()} items={[image("a")]} kind="image" emptyLabel="leer" />,
    );

    fireEvent.change(uploadField(container), { target: { files: [file("notiz.txt", "text/plain")] } });

    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector(".tcp-sim-note")).toBeNull();
  });

  it("zeigt Dokumente mit Löschen je Zeile und nimmt PDFs auf", () => {
    const documents = element({
      elementId: "cel_docs",
      elementType: "documents",
      items: { mode: "dynamic", slotIds: ["documents"] },
      slots: [{ slotId: "documents", accepts: ["document"], min: 0, max: 32, required: false }],
      payload: { layout: "list", showCounts: true, toolbar: { filters: ["all"], orders: ["latest"] } },
      actions: {
        upload: { enabled: true, principals: ["owner"], acceptedTypes: ["document"], maxItemsPerPrincipal: 16 },
        delete: { enabled: true, principals: ["owner"] },
      },
    });
    const items: ViewItem[] = [
      { id: "d1", kind: "document", title: "Einladung", url: "https://example.com/a.pdf", availableLabel: "Öffnen" },
    ];

    const { container, getByRole } = render(
      <ItemPreview element={documents} items={items} kind="document" emptyLabel="leer" />,
    );
    expect(getByRole("button", { name: "Dokument hinzufügen" })).toBeTruthy();
    expect(container.querySelectorAll(".tcp-doc-row")).toHaveLength(1);
    expect(container.querySelectorAll(".tcp-item-delete")).toHaveLength(1);

    fireEvent.change(uploadField(container), { target: { files: [file("anleitung.pdf", "application/pdf")] } });

    expect(container.querySelectorAll(".tcp-doc-row")).toHaveLength(2);
    expect(container.textContent).toContain("anleitung.pdf");
  });
});

describe("Vorschau-Aktionen", () => {
  it("gelten unabhängig von der Rolle", () => {
    expect(previewActionEnabled(undefined)).toBe(false);
    expect(previewActionEnabled({ enabled: false })).toBe(false);
    expect(previewActionEnabled({ enabled: true, principals: ["owner"] })).toBe(true);
    expect(ruleAudience({ enabled: true, principals: ["guest", "owner"] })).toBe("Gast + Owner");
    expect(ruleAudience({ enabled: true })).toBe("alle Rollen");
  });
});

describe("PreviewActionBar (Einzelbild/Einzeldokument)", () => {
  const single = (kind: "image" | "document") =>
    element({
      elementId: kind === "image" ? "cel_photo" : "cel_pdf",
      elementType: kind,
      items: { mode: "dynamic", slotIds: [kind] },
      slots: [{ slotId: kind, accepts: [kind], min: 0, max: 12, required: false }],
      payload: {},
      actions: {
        upload: { enabled: true, principals: ["owner"], acceptedTypes: [kind] },
        delete: { enabled: true, principals: ["owner"] },
      },
    });

  it("zeigt Ersetzen und Löschen auch bei Owner-only-Regeln", () => {
    const onDelete = vi.fn();
    const { getByRole } = render(
      <PreviewActionBar element={single("image")} kind="image" hasItem onFiles={vi.fn()} onDelete={onDelete} />,
    );
    expect(getByRole("button", { name: "Bild ersetzen" })).toBeTruthy();
    fireEvent.click(getByRole("button", { name: "Löschen" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("bietet Löschen nur an, wenn ein Dokument da ist", () => {
    const { queryByRole, getByRole } = render(
      <PreviewActionBar
        element={single("document")}
        kind="document"
        hasItem={false}
        onFiles={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(getByRole("button", { name: "Dokument hochladen" })).toBeTruthy();
    expect(queryByRole("button", { name: "Löschen" })).toBeNull();
  });
});

