import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fixtureTariffs } from "../mocks/adminFixtures";
import { applicableTiers } from "./model";
import { TariffGrid } from "./TariffGrid";

const tiers = applicableTiers(fixtureTariffs);

const render = (props: Partial<Parameters<typeof TariffGrid>[0]> = {}) =>
  renderToStaticMarkup(<TariffGrid model={fixtureTariffs} tiers={tiers} {...props} />);

describe("TariffGrid", () => {
  it("zeigt Preis, Laufzeit und Grenzen je Karte", () => {
    const html = render();

    expect(html).toContain('data-tier="free"');
    expect(html).toContain('data-tier="comfort"');
    expect(html).toContain('data-tiers="3"');
    // Preis mit geschütztem Leerzeichen (Intl) – deshalb nicht auf "15 €" prüfen.
    expect(html).toMatch(/data value="1500">15[\s\u00a0]€<\/data>/);
    expect(html).toContain("24 Monate");
    expect(html).toContain("500 Bilder / 20 GB");
    expect(html).toContain("Gästebuch");
    expect(html).toContain("kein Download");
  });

  it("markiert die empfohlene Stufe und „Alles inklusive\"", () => {
    const withAll = {
      ...fixtureTariffs,
      tiers: [
        ...fixtureTariffs.tiers,
        { id: "all" as const, label: "All Inclusive", priceCents: 5000, order: 6, termMonths: 24, renewalMonths: 36 },
      ],
    };
    const html = renderToStaticMarkup(<TariffGrid model={withAll} tiers={applicableTiers(withAll)} />);

    expect(html).toContain('data-recommended="true"');
    expect(html).toContain("Empfohlen");
    expect(html).toContain("Alles inklusive");
  });

  it("zeigt die Auswahl als Zustand, nicht nur als Farbe", () => {
    const html = render({ selected: "comfort", onSelect: () => undefined });
    expect(html).toContain('data-selected="true"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Ausgewählt");
  });

  it("rendert Links, wenn ein Ziel übergeben wird", () => {
    const html = render({ hrefFor: (tier) => `/accounts/tags/new?tier=${tier.id}` });
    expect(html).toContain('href="/accounts/tags/new?tier=comfort"');
    expect(html).not.toContain("<button");
  });

  it("zeigt die Matrix nur auf Wunsch", () => {
    expect(render()).not.toContain("Alle Funktionen vergleichen");

    const html = render({ showMatrix: true });
    expect(html).toContain("Alle Funktionen vergleichen");
    expect(html).toContain("UPLOADS &amp; GÄSTE");
    // Fehlende Stufe in der Matrix erscheint als „–", nicht leer.
    expect(html).toContain("–");
  });

  it("nennt die Zahlungsregel unter den Karten", () => {
    expect(render()).toContain("Zahlung einmalig · kein Abo");
  });
});
