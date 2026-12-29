import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { TagListItem } from "../../api/types";
import { TagCard, formatBytes, statusText, storagePercent } from "./TagCard";

const base: TagListItem = {
  tagId: "4f7k2m",
  tagType: "event",
  displayName: "Sylvester 2026",
  status: "active",
  tier: "comfort",
  region: "eu",
  createdAt: "2026-12-12T09:00:00Z",
  validUntil: "2028-12-12T09:00:00Z",
  daysToExpiry: 731,
  mediaCount: 25,
  storageBytes: 9_437_184,
  storageLimitBytes: 20_000_000_000,
  thumbs: [],
  action: "open",
};

const render = (item: TagListItem) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/tags"]}>
      <TagCard item={item} />
    </MemoryRouter>,
  );

describe("TagCard", () => {
  it("zeigt Titel, Art, Stufe, Kennung und das Einstellungen-Zahnrad", () => {
    const html = render(base);

    expect(html).toContain("Sylvester 2026");
    expect(html).toContain("Veranstaltung");
    expect(html).toContain("Comfort");
    expect(html).toContain("4F7K2M");
    expect(html).toContain('href="/accounts/tags/4f7k2m"');
    expect(html).toContain('href="/accounts/tags/4f7k2m/settings"');
    expect(html).toContain('aria-label="Einstellungen"');
    // Kein Hauptbutton, kein Typ-Link (AC-TAG-94/96).
    expect(html).not.toContain("Öffnen");
    expect(html).not.toContain("Typ ändern");
    expect(html).not.toContain("/type");
    // Status ist Text, nicht nur Farbe.
    expect(html).toContain("noch 731 Tage");
  });

  it("zeigt bei einem Entwurf nur den Status, keinen Button", () => {
    const html = render({ ...base, status: "draft", action: "pay", daysToExpiry: undefined, validUntil: undefined });

    expect(html).toContain("Zahlung offen");
    expect(html).not.toContain("Zahlung abschließen");
    expect(html).not.toContain("Öffnen");
    expect(html).not.toContain("<button");
  });

  it("zeigt den Free-Countdown statt einer Restlaufzeit", () => {
    expect(statusText({ ...base, tier: "free", daysToExpiry: 2 })).toBe("Free-Test · endet in 2 Tagen");
    expect(statusText({ ...base, tier: "free", daysToExpiry: 1 })).toBe("Free-Test · endet in 1 Tag");
    expect(statusText({ ...base, daysToExpiry: -3 })).toContain("seit 3 Tagen");
  });

  it("zeigt ohne Thumbnails das Art-Icon und keinen leeren Bildstreifen", () => {
    const html = render(base);
    expect(html).toContain("tag-row-thumbs--empty");
    expect(html).not.toContain("<img");
  });

  it("rendert Thumbnails als lazy Bilder ohne Alt-Text-Zwang", () => {
    const html = render({ ...base, thumbs: ["https://cdn.example.test/1.jpg"] });
    expect(html).toContain('src="https://cdn.example.test/1.jpg"');
    expect(html).toContain('loading="lazy"');
  });

  it("berechnet Füllstand und lesbare Größen", () => {
    expect(storagePercent(base)).toBe(0);
    expect(storagePercent({ ...base, storageBytes: 10_000_000_000 })).toBe(50);
    expect(storagePercent({ ...base, storageBytes: 25_000_000_000 })).toBe(100);

    expect(formatBytes(0)).toBe("0 MB");
    expect(formatBytes(204_800)).toBe("0,2 MB");
    expect(formatBytes(9_437_184)).toBe("9,4 MB");
    expect(formatBytes(2_000_000_000)).toBe("2 GB");
  });

  it("markiert den Balken ab 80 % und bei 100 %", () => {
    expect(render({ ...base, storageBytes: 16_000_000_000 })).toContain("is-warn");
    expect(render({ ...base, storageBytes: 20_000_000_000 })).toContain("is-full");
    expect(render(base)).toContain("is-ok");
  });
});
