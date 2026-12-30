import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { TagDetail } from "../../../../api/types";
import { TagSettingsPage } from "./TagSettingsPage";

const detail: TagDetail = {
  tagId: "abc123",
  tagType: "redirect",
  tagText: "/info/abc123",
  displayName: "Test-TAG",
  status: "active",
  tier: "free",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
};

function renderPage(value: TagDetail): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/tags/abc123/settings"]}>
      <Routes>
        <Route path="/accounts/tags/:tagId" element={<Outlet context={{ detail: value }} />}>
          <Route path="settings" element={<TagSettingsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("TagSettingsPage", () => {
  it("zeigt fuer redirect das Weiterleitungsfeld", () => {
    const html = renderPage(detail);

    expect(html).toContain("Weiterleitung");
    expect(html).toContain('type="url"');
    expect(html).toContain("/info/abc123");
    expect(html).toContain("Standardseite wiederherstellen");
  });

  it("zeigt fuer text das Textfeld mit Zaehler", () => {
    const html = renderPage({ ...detail, tagType: "text", tagText: "Willkommen bei TAG abc123" });

    expect(html).toContain("TAG-Text");
    expect(html).toContain("<textarea");
    expect(html).toContain("Willkommen bei TAG abc123");
    expect(html).toContain("/2048 Zeichen");
  });

  it("zeigt den Typ-Block mit fuenf Karten und Speichern", () => {
    const html = renderPage(detail);

    expect(html).toContain('id="typ"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("Typ speichern");
    expect(html).toContain("Veranstaltung");
    expect(html).toContain("Lost &amp; Found");
    // Der aktuelle Typ ist markiert.
    expect(html).toContain('aria-checked="true"');
  });

  it("zeigt Profil, Betrieb, Zugang, Tarif und Gefahrenzone", () => {
    const html = renderPage(detail);

    expect(html).toContain('id="profil"');
    expect(html).toContain('id="betrieb"');
    expect(html).toContain('id="zugang"');
    expect(html).toContain('id="tarif"');
    expect(html).toContain('id="gefahrenzone"');

    // Profil ist das einzige Formular mit Speichern/Verwerfen.
    expect(html).toContain('id="profile-name"');
    expect(html).toContain('id="profile-subtitle"');
    expect(html).toContain("Verwerfen");

    // Betrieb: aktiv → Pausieren anbieten.
    expect(html).toContain("Pausieren");

    // Tarif nennt die Stufe und verweist auf die Tarifseite.
    expect(html).toContain(">free<");
    expect(html).toContain('href="/tarife"');

    // Gefahrenzone bietet Löschen an.
    expect(html).toContain("TAG löschen");
  });

  it("bietet bei pausiertem TAG das Wiedereinschalten an", () => {
    const html = renderPage({ ...detail, status: "deactivated" });

    expect(html).toContain("pausiert");
    expect(html).toContain("Wieder einschalten");
  });
});
