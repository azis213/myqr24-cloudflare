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
  it("zeigt die drei Eingänge: Scannen, Freies TAG, Kennung", () => {
    const html = render();

    expect(html).toContain("Wie möchtest du das TAG hinzufügen?");
    for (const label of ["TAG scannen", "Freies TAG", "TAG per Kennung"]) {
      expect(html).toContain(label);
    }
    // Vierter Weg entfällt: Anlegen ist jetzt „Freies TAG" ohne Typwahl.
    expect(html).not.toContain("<strong>TAG anlegen</strong>");
    expect(html).toContain("wizard-art-grid");
  });

  it("öffnet mit ?claim= direkt das Claim-Formular", () => {
    const html = render("/accounts/tags/new?claim=56cvus01p4");

    expect(html).toContain("TAG übernehmen");
    expect(html).toContain("56cvus01p4");
  });

  it("legt ein freies TAG ohne Typwahl an", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CreateTagSection
          create={async () => ({ tagId: "abc123", status: "draft", tier: "free", tagType: "event", region: "eu" })}
          issuance={async () => ({ available: true, tagType: "event", minTier: "standard", freeDays: 30, testSlotFree: true })}
          onCancel={() => {}}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('id="new-tag-name"');
    expect(html).toContain("Name (optional)");
    // Der Typ kommt aus der Free-Range, nicht aus einer Kartenwahl.
    expect(html).not.toContain('role="radiogroup"');
    expect(html).toContain("TAG-Typ aus der Range");
    expect(html).toContain("TAG aus Free-Range anlegen");
    expect(html).not.toContain("TAG erstellen");

    // Kein Assistent: kein Tarifschritt, keine Zahlung, kein „Weiter".
    expect(html).not.toContain("Zahlung");
    expect(html).not.toContain("Tarif wählen");
    expect(html).not.toContain(">Weiter<");
  });
});
