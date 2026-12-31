import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { TagDashboard, TagDetail } from "../../../api/types";
import { TagOverview } from "./TagOverview";

const detail: TagDetail = {
  tagId: "4f7k2m",
  tagType: "event",
  displayName: "Sylvester 2026",
  subtitle: "Familie und Freunde",
  status: "active",
  tier: "comfort",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
  validUntil: "2028-12-12T09:00:00Z",
  daysToExpiry: 731,
};

const dashboard: TagDashboard = {
  photos: 25,
  videos: 2,
  mediaCount: 27,
  storageBytes: 9_437_184,
  storageLimitBytes: 20_000_000_000,
  participants: 9,
};

const render = (props: { detail?: TagDetail; dashboard?: TagDashboard } = {}) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/tags/4f7k2m"]}>
      <TagOverview dashboard={props.dashboard ?? dashboard} detail={props.detail ?? detail} />
    </MemoryRouter>,
  );

describe("TagOverview", () => {
  it("rendert alle Struktur-Panels der Art, ohne Inhalte zu laden", () => {
    const html = render();

    for (const panel of ["hero", "metrics", "window", "gallery", "documents", "checklist", "activity", "participants", "storage"]) {
      expect(html).toContain(`data-panel="${panel}"`);
    }
    expect((html.match(/data-structure="true"/g) ?? []).length).toBe(9);
    expect(html).toContain("Struktur");
    expect(html).toContain("Struktur, Inhalte folgen.");
    // Keine Bilder und kein Inhaltsabruf: reine CSS-Platzhalter.
    expect(html).not.toContain("<img");
  });

  it("zeigt echte Kennzahlen und den Speicherbalken", () => {
    const html = render();
    expect(html).toContain(">25<");
    expect(html).toContain("9,4 MB von 20 GB");
    expect(html).toContain("width:0%");
  });

  it("zeigt das QR-Panel, rendert den Code aber nicht automatisch", () => {
    const html = render();

    expect(html).toContain('data-panel="qr"');
    expect(html).toContain("QR-Code anzeigen");
    expect(html).toContain("s.myqr24.com/t/4f7k2m");
    // Erst der Klick erzeugt den Code – die Übersicht bleibt leicht.
    expect(html).not.toContain("<svg");
  });

  it("nennt bei einem Entwurf den Gruppenzustand", () => {
    const html = render({ detail: { ...detail, status: "draft", validUntil: undefined, daysToExpiry: undefined } });
    expect(html).toContain("Entwurf");
  });

  it("zeigt die Ziel-URL bei einem Dynamic Link", () => {
    const html = render({
      detail: {
        ...detail,
        tagType: "redirect",
        tier: "starter",
        displayName: "Hundehalsband",
        targetUrl: "https://example.com/profil",
        subtitle: undefined,
      },
    });

    expect(html).toContain("https://example.com/profil");
    expect(html).toContain('data-panel="target"');
    expect(html).not.toContain('data-panel="gallery"');
  });
});
