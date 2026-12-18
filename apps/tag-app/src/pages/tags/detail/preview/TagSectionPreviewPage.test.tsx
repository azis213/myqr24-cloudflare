import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TagSectionPreviewPage, type TagSectionKey } from "./TagSectionPreviewPage";

/**
 * Die vier TAG-Bereiche sind Platzhalter: Sie müssen die TAG-ID aus der Route
 * anzeigen, den geplanten Umfang nennen und zum TAG zurückführen. Geladen oder
 * gespeichert wird nichts.
 */

const CASES: Array<{ section: TagSectionKey; path: string; title: string; etappe: string }> = [
  { section: "settings", path: "/accounts/tags/4f7k2m/settings", title: "Einstellungen (Vorschau)", etappe: "T8" },
  { section: "content", path: "/accounts/tags/4f7k2m/content", title: "Inhalte (Vorschau)", etappe: "T6" },
  { section: "ownership", path: "/accounts/tags/4f7k2m/ownership", title: "Besitz & Übergabe (Vorschau)", etappe: "T6" },
  { section: "dashboard", path: "/accounts/tags/4f7k2m/dashboard", title: "Dashboard (Vorschau)", etappe: "T6" },
];

const renderSection = (section: TagSectionKey, path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accounts/tags/:tagId/:section" element={<TagSectionPreviewPage section={section} />} />
      </Routes>
    </MemoryRouter>,
  );

describe("TagSectionPreviewPage", () => {
  for (const testCase of CASES) {
    it(`zeigt die Vorschau für ${testCase.section}`, () => {
      const html = renderSection(testCase.section, testCase.path);

      expect(html).toContain(`<h2>${testCase.title.replace(/&/g, "&amp;")}</h2>`);
      expect(html).toContain("4F7K2M");
      expect(html).toContain(`Etappe <strong>${testCase.etappe}</strong>`);
      expect(html).toContain('data-placeholder="true"');
      expect(html).toContain('href="/accounts/tags/4f7k2m"');
      expect(html).toContain("← Zum TAG");
    });
  }
});
