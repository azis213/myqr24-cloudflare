import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SCAN_ORIGIN } from "../config/scanOrigin";
import { stagingTestTags } from "../data/testTags";
import { TestsPage } from "./TestsPage";

const render = () =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/tests"]}>
      <TestsPage />
    </MemoryRouter>,
  );

/**
 * Die Testseite ist der einzige Ort, an dem die Staging-Testfaelle erreichbar
 * sind. Entscheidend ist, wohin die Karten zeigen: nur die Scan-Domain stellt
 * die Signatur aus.
 */
describe("TestsPage", () => {
  it("verlinkt jeden Testfall auf die Scan-Domain", () => {
    const html = render();

    for (const entry of stagingTestTags) {
      expect(html).toContain(`href="${SCAN_ORIGIN.staging}/t/${entry.tagId}"`);
    }
  });

  it("enthaelt keinen internen /tag-Link", () => {
    // Ein interner Link waere der Fehlerpfad: ohne Signatur zeigt die App
    // "Diese Ansicht kann nicht geladen werden."
    expect(render()).not.toContain('href="/tag/');
  });

  it("zeigt je Testfall eine Karte", () => {
    const html = render();

    expect(html.match(/class="tag-card"/g)).toHaveLength(stagingTestTags.length);
  });

  it("bietet den Rueckweg zur Startseite", () => {
    const html = render();

    expect(html).toContain('href="/"');
    expect(html).toContain("Zur Startseite");
  });

  it("nennt das Ziel der Karte sichtbar ohne Protokoll", () => {
    const html = render();

    expect(html).toContain("s.myqr24.com/t/g3brcxowbb");
    expect(html).not.toContain("https://s.myqr24.com/t/g3brcxowbb<");
  });
});
