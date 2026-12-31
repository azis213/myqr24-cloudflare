import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ClaimTagForm } from "./ClaimTagForm";

const render = (variant: "claim" | "id") =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ClaimTagForm variant={variant} />
    </MemoryRouter>,
  );

describe("ClaimTagForm", () => {
  it("zeigt Kennung und Claim-PIN", () => {
    const html = render("claim");

    expect(html).toContain("TAG übernehmen");
    expect(html).toContain("TAG-Kennung");
    expect(html).toContain("Claim-PIN");
    expect(html).toContain('type="password"');
    expect(html.toLowerCase()).toContain('inputmode="numeric"');
    expect(html).toContain("Die Claim-PIN steht auf der Karte oder der Verpackung.");
  });

  it("nutzt bei der Kennung denselben Claim-Weg mit „TAG-Übernehmen“", () => {
    const html = render("id");

    expect(html).toContain("TAG hinzufügen");
    expect(html).toContain("TAG-Kennung");
    expect(html).toContain("TAG-Übernehmen");
    expect(html).toContain("Ohne Claim-PIN lässt sich kein TAG übernehmen.");
  });
});
