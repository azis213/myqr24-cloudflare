import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { handoverDateLabel, TagOwnershipPage } from "./TagOwnershipPage";

/**
 * „Besitz & Übergabe" (Spec §7.3): Der Owner gibt den TAG frei und erhält eine
 * einmalige Claim-PIN. Der statische Test prüft den Rahmen; Netzwerk und
 * Effekte laufen hier nicht.
 */

const render = () =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/tags/56cvus01p4/ownership"]}>
      <Routes>
        <Route path="/accounts/tags/:tagId/ownership" element={<TagOwnershipPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("TagOwnershipPage", () => {
  it("zeigt den Bereich Besitz & Übergabe mit Ladezustand", () => {
    const html = render();

    expect(html).toContain("Besitz &amp; Übergabe");
    expect(html).toContain('data-panel="ownership"');
    expect(html).toContain("Übergabe wird geladen …");
  });

  it("formatiert den Ablauf der PIN lesbar", () => {
    expect(handoverDateLabel("2027-01-12T12:00:00.000Z")).toMatch(/2027/);
    expect(handoverDateLabel("keine-zeit")).toBe("keine-zeit");
  });
});