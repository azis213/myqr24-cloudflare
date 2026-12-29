import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureTariffs } from "../../../mocks/adminFixtures";
import { NewTagWizard } from "./NewTagWizard";

const render = (path = "/accounts/tags/new") =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <NewTagWizard loadTariffs={async () => fixtureTariffs} />
    </MemoryRouter>,
  );

beforeEach(() => {
  // Kein Entwurf im Test: `localStorage` fehlt in der Node-Umgebung, deshalb
  // liefert `loadDraft` immer `null`.
  vi.stubGlobal("window", {});
});

describe("NewTagWizard", () => {
  it("startet mit der Artenauswahl und vier Schritten", () => {
    const html = render();

    expect(html).toContain("Neuen TAG anlegen");
    expect(html).toContain("1. Typ");
    expect(html).toContain("2. Details");
    expect(html).toContain("3. Tarif");
    expect(html).toContain("4. Prüfen");

    for (const art of ["Veranstaltung", "Inhalte", "Lost &amp; Found", "Weiterleitung"]) {
      expect(html).toContain(art);
    }
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-checked="false"');
    // Ohne Auswahl ist „Weiter" gesperrt.
    expect(html).toMatch(/disabled=""[^>]*>Weiter/);
  });

  it("springt über die URL direkt in die Details einer Art", () => {
    const html = render("/accounts/tags/new?art=event&step=2");

    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Veranstaltungsdatum");
    expect(html).toContain("Galerie");
    expect(html).toContain("Gästebuch aktivieren");
    expect(html).not.toContain("Inhalte</strong>");
  });

  it("zeigt die artfremden Felder nicht", () => {
    const html = render("/accounts/tags/new?art=redirect&step=2");

    expect(html).toContain("Ziel-URL");
    expect(html).not.toContain("Veranstaltungsdatum");
    expect(html).not.toContain("Rückgabehinweis");
  });

  it("fasst im letzten Schritt alles zusammen", () => {
    const html = render("/accounts/tags/new?art=event&tier=comfort&step=4");

    expect(html).toContain("TAG-ART");
    expect(html).toContain("Veranstaltung");
    expect(html).toContain("TARIF");
    expect(html).toContain("REGION");
    expect(html).toContain("aus deinem Konto");
    // Einstieg heisst „TAG hinzufuegen", der abschliessende Knopf bleibt „TAG erstellen".
    expect(html).toContain("TAG hinzufügen");
    expect(html).toContain("TAG erstellen");
    expect(html).toContain("Abbrechen");
  });
});
