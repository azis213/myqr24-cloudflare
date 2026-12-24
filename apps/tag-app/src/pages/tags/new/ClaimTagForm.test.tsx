import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ClaimTagForm } from "./ClaimTagForm";

const render = (variant: "claim" | "add") =>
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
  });

  it("nutzt bei der Kennung denselben Claim-Weg", () => {
    const html = render("add");

    expect(html).toContain("TAG hinzufügen");
    expect(html).toContain("TAG-Kennung");
  });
});
