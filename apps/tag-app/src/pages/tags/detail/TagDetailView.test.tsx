import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { TagDashboard, TagDetail } from "../../../api/types";
import { TagDetailView } from "./TagDetailView";

const detail: TagDetail = {
  tagId: "4f7k2m",
  art: "event",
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
      <TagDetailView dashboard={props.dashboard ?? dashboard} detail={props.detail ?? detail} />
    </MemoryRouter>,
  );

describe("TagDetailView", () => {
  it("zeigt Kopf, Kennung, Status, Region und Stufe", () => {
    const html = render();

    expect(html).toContain("Sylvester 2026");
    expect(html).toContain("Familie und Freunde");
    expect(html).toContain("4F7K2M");
    expect(html).toContain("Veranstaltung · erstellt am");
    expect(html).toContain("Comfort");
    expect(html).toContain("Europa");
    expect(html).toContain("gültig bis");
    expect(html).toContain("noch 731 Tage");
  });

  it("verlinkt Vorschau und Einstellungen", () => {
    const html = render();
    expect(html).toContain('href="/accounts/tags/4f7k2m/preview"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/settings"');
    expect(html).toContain('href="/accounts/tags"');
  });

  it("markiert den Übersichts-Eintrag in der Unter-Navigation", () => {
    const html = render();
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/content"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/access"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/ownership"');
  });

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

  it("nennt bei einem Entwurf die offene Zahlung", () => {
    const html = render({ detail: { ...detail, status: "draft", validUntil: undefined, daysToExpiry: undefined } });
    expect(html).toContain("Zahlung offen");
    expect(html).toContain("Bezahlen");
    expect(html).toContain('href="/accounts/payments"');
  });

  it("zeigt bei Sperre einen Support-Hinweis ohne Aktion", () => {
    const html = render({ detail: { ...detail, status: "suspended" } });
    expect(html).toContain("gesperrt");
    expect(html).toContain("Support");
  });

  it("zeigt die Ziel-URL bei einem Dynamic Link", () => {
    const html = render({
      detail: {
        ...detail,
        art: "dynamic-link",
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
