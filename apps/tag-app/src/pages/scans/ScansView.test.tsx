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
        tagId: "aaaaaa",
        scanUrl: "https://p.myqr24.com/t/aaaaaa",
        addedAt: "2026-12-01T10:00:00.000Z",
      },
      {
        tagId: "bbbbbb",
        scanUrl: "https://p.myqr24.com/t/bbbbbb",
        addedAt: "2026-12-02T10:00:00.000Z",
      },
    ],
    [cacheEntry({ sessionExpiresAt: "2026-12-20T10:00:00.000Z" })],
  );
}

function render(
  state: ScansState,
  overrides: { scope?: "all" | "account" | "cache"; sort?: "added" | "scanned" | "opened"; pending?: string[] } = {},
) {
  return renderToStaticMarkup(
    <ScansView
      now={NOW}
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
    />,
  );
}

describe("Ansicht „Meine Scans“", () => {
  it("zeigt Kopf, Zähler und beide Quellen", () => {
    const markup = render({ kind: "ready", rows: rows() });
    // Der Titel steht in der Topbar des Verwaltungsrahmens, nicht in der Ansicht.
    expect(markup).not.toContain("<h1");
    expect(markup).toContain("In deinem Konto");
    expect(markup).toContain("2 im Konto · 0 nur im Cache");
    expect(markup).toContain("Im Konto");
  });

  it("zeigt Account-Einträge ohne Cache mit leeren Zeiten und Scan-Link", () => {
    const markup = render({
      kind: "ready",
      rows: mergeScanRows(
        [{ tagId: "aaaaaa", scanUrl: "https://p.myqr24.com/t/aaaaaa", addedAt: "2026-12-01T10:00:00.000Z" }],
        [],
      ),
    });
    expect(markup).toContain("Nicht im Cache dieses Geräts – Zeiten stammen aus dem Konto.");
    expect(markup).toContain("Über Scan-Link öffnen");
    expect(markup).toContain("Zuletzt gescannt");
    expect(markup).toContain("Zuletzt geöffnet");
    // Beide Cache-Zeiten fehlen → „–".
    expect(markup.match(/>–</g)?.length).toBe(2);
    expect(markup).not.toContain("Aus Cache entfernen");
  });

  it("öffnet Cache-Einträge mit gültiger Session ohne PIN", () => {
    const markup = render({
      kind: "ready",
      rows: mergeScanRows(
        [{ tagId: "bbbbbb", scanUrl: "https://p.myqr24.com/t/bbbbbb", addedAt: "2026-12-02T10:00:00.000Z" }],
        [cacheEntry({ sessionExpiresAt: "2026-12-20T10:00:00.000Z" })],
      ),
    });
    expect(markup).toContain("Öffnen");
    expect(markup).toContain("Aus Cache entfernen");
    expect(markup).not.toContain("Nicht im Cache dieses Geräts");
  });

  it("filtert nach „Nur im Cache“ und kennzeichnet den Schalter", () => {
    const all = rows();
    const cacheOnly = all.filter((row) => !row.inAccount);
    const markup = render({ kind: "ready", rows: all }, { scope: "cache" });
    expect(markup).toContain("Nur im Cache");
    expect(markup).not.toContain(">aaaaaa<");

    const cacheMarkup = render({ kind: "ready", rows: cacheOnly }, { scope: "cache" });
    expect(cacheMarkup).toContain("Im Konto speichern");
    expect(cacheMarkup).not.toContain("Im Konto gespeichert");
  });

  it("zeigt gespeicherte Einträge als eingeschaltet und Sperren während des Schreibens", () => {
    const saved = render({ kind: "ready", rows: rows() });
    expect(saved).toContain("Im Konto gespeichert");
    expect(saved).toContain('checked=""');

    const pending = render({ kind: "ready", rows: rows() }, { pending: ["aaaaaa"] });
    expect(pending).toContain("Speichern …");
    expect(pending).toContain("disabled");
  });

  it("zeigt Leer- und Fehlerzustand", () => {
    const empty = render({ kind: "ready", rows: [] });
    expect(empty).toContain("Noch keine Scans im Konto");

    const error = render({ kind: "error", message: "Netzwerkfehler." });
    expect(error).toContain("Die Merkliste konnte nicht geladen werden.");
    expect(error).toContain("Netzwerkfehler.");
    expect(error).toContain("Erneut versuchen");
  });
});
