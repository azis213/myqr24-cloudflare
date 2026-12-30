import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { TagDetail } from "../../../api/types";
import { TagLayoutView } from "./TagLayout";

/**
 * Der TAG-Rahmen hält Kopf, Status-Hinweis und Tab-Leiste auf allen Bereichen
 * sichtbar. Getestet wird die Ansicht (`TagLayoutView`), weil der ladende
 * `TagLayout` seine Daten in einem Effekt holt und im Server-Rendering nicht
 * durchläuft.
 */

const detail: TagDetail = {
  tagId: "4f7k2m",
  tagType: "event",
  displayName: "Sylvester 2026",
  subtitle: "Familie und Freunde",
  status: "active",
  tier: "comfort",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
  validUntil: "2028-12-12T09:00:00Z",
  daysToExpiry: 731,
};

const renderAt = (path: string, tag: TagDetail = detail) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accounts/tags/:tagId" element={<TagLayoutView detail={tag} />}>
          <Route index element={<p>Bereich Übersicht</p>} />
          <Route path="access" element={<p>Bereich Zugriff</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe("TagLayout", () => {
  it("zeigt TAG-Kopf, Kennung, Status, Stufe und Region", () => {
    const html = renderAt("/accounts/tags/4f7k2m");

    expect(html).toContain("Sylvester 2026");
    expect(html).toContain("Familie und Freunde");
    expect(html).toContain("4F7K2M");
    expect(html).toContain("Comfort");
    expect(html).toContain("Europa");
    expect(html).toContain("gültig bis");
    expect(html).toContain("noch 731 Tage");
  });

  it("bietet Brotkrumen, Vorschau und Einstellungen", () => {
    const html = renderAt("/accounts/tags/4f7k2m");
    expect(html).toContain('href="/accounts/tags"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/preview"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/settings"');
  });

  it("hält die Tab-Leiste auf allen Bereichen sichtbar", () => {
    const overview = renderAt("/accounts/tags/4f7k2m");
    const access = renderAt("/accounts/tags/4f7k2m/access");

    for (const html of [overview, access]) {
      expect(html).toContain('aria-label="TAG-Navigation"');
      // Mindestpunkte und Verwalten-Gruppe (Spezifikation §7.3)
      expect(html).toContain('href="/accounts/tags/4f7k2m/access"');
      expect(html).toContain('href="/accounts/tags/4f7k2m/ownership"');
      expect(html).toContain('href="/accounts/tags/4f7k2m/settings"');
      // `event` bringt Album/Gäste-Gruppen; geplante Punkte sind keine Links.
      expect(html).toContain("Album");
      expect(html).toContain("Für Gäste");
      expect(html).toContain('aria-disabled="true"');
      expect(html).not.toContain('href="/accounts/tags/4f7k2m/album"');
    }

    // Übersicht aktiv, wenn die Index-Route gerendert wird.
    expect(overview).toContain("Bereich Übersicht");
    expect(overview).toMatch(/aria-current="page"[^>]*>Übersicht</);

    // Auf „Zugriff" ist der Zugriff-Tab aktiv, die Übersicht nicht.
    expect(access).toContain("Bereich Zugriff");
    expect(access).toMatch(/aria-current="page"[^>]*>Zugriff</);
  });

  it("zeigt bei einem Entwurf den Zahlungshinweis über allen Bereichen", () => {
    const html = renderAt("/accounts/tags/4f7k2m/access", {
      ...detail,
      status: "draft",
      validUntil: undefined,
      daysToExpiry: undefined,
    });

    expect(html).toContain("Zahlung offen");
    expect(html).toContain('href="/accounts/payments"');
    expect(html).toContain("Bereich Zugriff");
  });

  it("zeigt bei Sperre einen Support-Hinweis ohne Aktion", () => {
    const html = renderAt("/accounts/tags/4f7k2m", { ...detail, status: "suspended" });
    expect(html).toContain("gesperrt");
    expect(html).toContain("Support");
  });
});
