import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AddTagPage } from "./AddTagPage";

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
});
