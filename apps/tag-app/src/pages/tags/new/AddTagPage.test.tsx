import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AddTagPage, CreateTagSection } from "./AddTagPage";

const render = (path = "/accounts/tags/new") =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <AddTagPage />
    </MemoryRouter>,
  );

describe("AddTagPage", () => {
  it("zeigt die vier Eingänge mit dem Claim zuerst", () => {
    const html = render();

    expect(html).toContain("Wie möchtest du das TAG hinzufügen?");
    for (const label of ["Claim per PIN", "TAG per Kennung", "TAG scannen", "TAG anlegen"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("wizard-art-grid");
  });

  it("öffnet mit ?claim= direkt das Claim-Formular", () => {
    const html = render("/accounts/tags/new?claim=56cvus01p4");

    expect(html).toContain("TAG übernehmen");
    expect(html).toContain("56cvus01p4");
  });

  it("legt in einem Schritt an: Name, Typ, kein Assistent", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CreateTagSection create={async () => ({ tagId: "abc123", status: "draft", tier: "free", tagType: "event", region: "eu" })} onCancel={() => {}} />
      </MemoryRouter>,
    );

    expect(html).toContain('id="new-tag-name"');
    expect(html).toContain("Name (optional)");
    expect(html).toContain('role="radiogroup"');
    for (const label of ["Veranstaltung", "Inhalte", "Lost &amp; Found", "Weiterleitung", "Text"]) {
      expect(html).toContain(label);
    }
    // Der Standardtyp ist markiert.
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("TAG erstellen");

    // Kein Assistent: kein Tarifschritt, keine Zahlung, kein „Weiter".
    expect(html).not.toContain("Zahlung");
    expect(html).not.toContain("Tarif wählen");
    expect(html).not.toContain(">Weiter<");
  });
});
