import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ScanEntry } from "../../features/tagAccess/scanStore";
import { mergeScanRows } from "../../features/scans/scanRows";
import { ScansView, type ScansState } from "./ScansView";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");

function cacheEntry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return {
    tagId: "bbbbbb",
    displayName: "Fund-TAG",
    mode: "public",
    enabledFeatures: [],
    addedAt: "2026-12-02T10:00:00.000Z",
    scannedAt: "2026-12-03T10:00:00.000Z",
    lastOpenedAt: "2026-12-04T10:00:00.000Z",
    scanStored: false,
    ...overrides,
  };
}

function rows() {
  return mergeScanRows(
    [
      {
        id: "id-tag",
        url: "https://p.myqr24.com/t/aaaaaa",
        addedAt: "2026-12-01T10:00:00.000Z",
        tagId: "aaaaaa",
        reachable: true,
      },
      {
        id: "id-link",
        url: "https://www.example.com/lieblingsseite",
        addedAt: "2026-12-05T10:00:00.000Z",
      },
    ],
    [cacheEntry()],
  );
}

function render(
  state: ScansState,
  overrides: { scope?: "all" | "account" | "cache"; sort?: "added" | "scanned" | "opened"; pending?: string[] } = {},
) {
  return renderToStaticMarkup(
    <ScansView
      limit={500}
      now={NOW}
      onAdd={() => undefined}
      onOpen={() => undefined}
      onRemoveFromCache={() => undefined}
      onRetry={() => undefined}
      onScopeChange={() => undefined}
      onSortChange={() => undefined}
      onToggle={() => undefined}
      pending={overrides.pending ?? []}
      scope={overrides.scope ?? "all"}
      sort={overrides.sort ?? "added"}
      state={state}
      used={2}
    />,
  );
}

describe("Ansicht „Meine Scans“ (Sammlung)", () => {
  it("zeigt Kopf, Zähler und den Hinzufügen-Button", () => {
    const markup = render({ kind: "ready", rows: rows() });
    expect(markup).not.toContain("<h1");
    expect(markup).toContain("In deinem Konto");
    expect(markup).toContain("2 von 500 Einträgen");
    expect(markup).toContain("Scan hinzufügen");
  });

  it("zeigt fremde URLs mit Hostname und Link-Aktion", () => {
    const markup = render({ kind: "ready", rows: rows() });
    expect(markup).toContain("example.com");
    expect(markup).toContain("Link öffnen");
    expect(markup).toContain('href="https://www.example.com/lieblingsseite"');
    // Der Cache-Hinweis erscheint nur für den TAG ohne lokalen Scan.
    expect(markup.match(/Nicht im Cache dieses Geräts/g)).toHaveLength(1);
  });

  it("markiert gelöschte TAGs als nicht erreichbar", () => {
    const markup = render({
      kind: "ready",
      rows: mergeScanRows(
        [{ id: "id-tag", url: "https://p.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z", tagId: "aaaaaa", reachable: false }],
        [],
      ),
    });
    expect(markup).toContain("Nicht erreichbar");
    expect(markup).toContain("Das TAG wurde gelöscht oder deaktiviert – der Eintrag bleibt in deiner Sammlung.");
    expect(markup).toContain("Über Scan-Link öffnen");
  });

  it("zeigt Cache-Einträge als „Nur im Cache“ mit Übernahme-Schalter", () => {
    const markup = render({
      kind: "ready",
      rows: mergeScanRows([], [cacheEntry({ sessionExpiresAt: "2026-12-20T10:00:00.000Z" })]),
    });
    expect(markup).toContain("Nur im Cache");
    expect(markup).toContain("In Sammlung speichern");
    expect(markup).toContain("Aus Cache entfernen");
    expect(markup).toContain("Öffnen");
  });

  it("filtert nach „Nur im Cache“", () => {
    const all = rows();
    const markup = render({ kind: "ready", rows: all }, { scope: "cache" });
    expect(markup).toContain("Nur im Cache");
    expect(markup).not.toContain("example.com");
  });

  it("zeigt Leer- und Fehlerzustand", () => {
    const empty = render({ kind: "ready", rows: [] });
    expect(empty).toContain("Noch keine Einträge in deiner Sammlung");

    const error = render({ kind: "error", message: "Netzwerkfehler." });
    expect(error).toContain("Die Sammlung konnte nicht geladen werden.");
    expect(error).toContain("Erneut versuchen");
  });

  it("zeigt weitere Scans mit Positionszeile und Typ-Chip", () => {
    const rows = mergeScanRows([], [], [
      {
        id: "capture-1",
        kind: "wlan",
        label: "Cafe-Gast",
        wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: false, hasPassword: true },
        addedAt: "2026-12-01T10:00:00.000Z",
        scannedAt: "2026-12-01T10:00:00.000Z",
        lastOpenedAt: "2026-12-02T10:00:00.000Z",
        location: { latitude: 48.1371, longitude: 11.5754, capturedAt: "2026-12-01T10:00:00.000Z" },
      },
    ]);
    const markup = render({ kind: "ready", rows });
    expect(markup).toContain("WLAN");
    expect(markup).toContain("Cafe-Gast");
    expect(markup).toContain("Position:");
    expect(markup).toContain("openstreetmap.org");
  });

  it("sperrt den Sammlungsschalter bei zu langen Inhalten", () => {
    const rows = mergeScanRows([], [], [
      {
        id: "capture-long",
        kind: "text",
        label: "Lang",
        value: "x".repeat(300),
        addedAt: "2026-12-01T10:00:00.000Z",
        scannedAt: "2026-12-01T10:00:00.000Z",
        lastOpenedAt: "2026-12-02T10:00:00.000Z",
      },
    ]);
    const markup = render({ kind: "ready", rows });
    expect(markup).toContain("Zu lang für die Sammlung (max. 255 Zeichen).");
    expect(markup).toContain("disabled");
  });
});
