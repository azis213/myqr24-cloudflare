import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { scanTagUrl } from "../../../../config/scanOrigin";
import { createQrMatrix } from "../../../../features/qr/tagQr";
import { TagQrPanel, type TagQrState } from "./TagQrPanel";

/**
 * Panel „QR & Link": geschlossen wird nichts gerendert (kein Auto-QR), offen
 * erscheinen SVG, Scan-URL und die Downloads. Der offene Zustand kommt über
 * `initial` – so bleibt der Test ohne Effekte und ohne Browser.
 */

const render = (initial?: TagQrState) =>
  renderToStaticMarkup(<TagQrPanel displayName="Sylvester 2026" initial={initial} tagId="4f7k2m" />);

const url = scanTagUrl("4f7k2m", { hostname: "app-staging.myqr24.com", protocol: "https:" });

const ready: TagQrState = { kind: "ready", url, matrix: createQrMatrix(url) };

describe("TagQrPanel", () => {
  it("zeigt im Ausgangszustand nur den Button und die Scan-Adresse", () => {
    const html = render();

    expect(html).toContain("QR &amp; Link");
    expect(html).toContain('data-panel="qr"');
    expect(html).toContain("Scan-Adresse:");
    expect(html).toContain("s.myqr24.com/t/4f7k2m");
    expect(html).toContain("QR-Code anzeigen");
    expect(html).toContain('aria-expanded="false"');
    // Kein Auto-Rendern: der Code entsteht erst auf Klick.
    expect(html).not.toContain("<svg");
  });

  it("zeigt den fertigen QR mit URL und Downloads", () => {
    const html = render(ready);

    expect(html).toContain("<svg");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="QR-Code für Sylvester 2026 (TAG 4F7K2M)');
    expect(html).toContain("https://s.myqr24.com/t/4f7k2m");
    expect(html).toContain("PNG herunterladen");
    expect(html).toContain("SVG herunterladen");
    expect(html).toContain("Link kopieren");
    expect(html).toContain("QR-Code ausblenden");
    expect(html).toContain('aria-expanded="true"');
  });

  it("meldet Fehler und bietet den Button weiter an", () => {
    const html = render({ kind: "error", message: "Der QR-Code konnte nicht erzeugt werden." });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Der QR-Code konnte nicht erzeugt werden.");
    expect(html).toContain("QR-Code anzeigen");
    expect(html).not.toContain("<svg");
  });
});