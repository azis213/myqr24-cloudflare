import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ScanEntry } from "../../features/tagAccess/scanStore";
import type { ScanCapture } from "../../features/scanner/captureStore";
import { ScanListView, type ScanListState } from "./ScanListView";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");

function capture(overrides: Partial<ScanCapture> = {}): ScanCapture {
  return {
    id: "capture-1",
    kind: "wlan",
    label: "Cafe-Gast",
    wlan: { ssid: "Cafe-Gast", security: "WPA", hidden: false, hasPassword: true },
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-01T10:00:00.000Z",
    lastOpenedAt: "2026-12-02T10:00:00.000Z",
    ...overrides,
  };
}

function entry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return {
    tagId: "aaaaaa",
    displayName: "Hochzeit Anna & Ben",
    mode: "pin",
    enabledFeatures: ["vault"],
    addedAt: "2026-12-01T10:00:00.000Z",
    scannedAt: "2026-12-01T10:00:00.000Z",
    lastOpenedAt: "2026-12-02T10:00:00.000Z",
    sessionExpiresAt: "2026-12-20T10:00:00.000Z",
    scanStored: true,
    ...overrides,
  };
}

function render(
  state: ScanListState,
  overrides: {
    sort?: "date" | "scanned";
    group?: "none" | "feature";
    manageLabel?: string;
    captures?: ScanCapture[];
  } = {},
) {
  return renderToStaticMarkup(
    <ScanListView
      captures={overrides.captures ?? []}
      group={overrides.group ?? "none"}
      manageLabel={overrides.manageLabel ?? "Login"}
      now={NOW}
      onClearAll={() => undefined}
      onGroupChange={() => undefined}
      onManage={() => undefined}
      onOpen={() => undefined}
      onRemove={() => undefined}
      onRemoveCapture={() => undefined}
      onRetry={() => undefined}
      onSaveCapture={() => undefined}
      onSortChange={() => undefined}
      sort={overrides.sort ?? "date"}
      state={state}
    />,
  );
}

describe("Scanlist-Ansicht", () => {
  it("zeigt Kopf, Hinweis und Leerzustand", () => {
    const markup = render({ kind: "ready", entries: [] });
    expect(markup).toContain("Scanlist");
    expect(markup).toContain("Nur auf diesem Gerät");
    expect(markup).toContain("Scan-Link");
    expect(markup).toContain("Noch kein TAG gescannt");
  });

  it("zeigt über der Liste nur die Verwaltungszeile – keine Konto-Schalter", () => {
    const anonymous = render({ kind: "ready", entries: [entry()] });
    expect(anonymous).toContain("Scans verwalten:");
    expect(anonymous).toContain("Login");
    expect(anonymous).not.toContain('role="switch"');
    expect(anonymous).not.toContain("In Sammlung speichern");

    const authenticated = render({ kind: "ready", entries: [entry()] }, { manageLabel: "Meine Sammlung" });
    expect(authenticated).toContain("Scans verwalten:");
    expect(authenticated).toContain("Meine Sammlung");
    expect(authenticated).not.toContain('role="switch"');
  });

  it("zeigt weitere Scans aus dem Cache (WLAN, Link, Text)", () => {
    const markup = render(
      { kind: "ready", entries: [] },
      {
        captures: [
          capture(),
          capture({ id: "capture-2", kind: "link", label: "example.com", url: "https://example.com/x", host: "example.com" }),
        ],
      },
    );
    expect(markup).toContain("Weitere Scans");
    expect(markup).toContain("WLAN");
    expect(markup).toContain("Cafe-Gast");
    expect(markup).toContain("Sicherheit: WPA");
    expect(markup).toContain("Passwort im Code (nicht gespeichert)");
    expect(markup).toContain('href="https://example.com/x"');
    expect(markup).toContain("TAG speichern");
    // Leerzustand der TAG-Liste verschwindet, wenn nur Captures existieren.
    expect(markup).not.toContain("Noch kein TAG gescannt");
  });

  it("markiert einen nur gescannten TAG als „unbekannt“ und zeigt die Position", () => {
    const markup = render({
      kind: "ready",
      entries: [
        entry({
          mode: undefined,
          location: { latitude: 48.1371, longitude: 11.5754, accuracyMeters: 12, capturedAt: "2026-12-01T10:00:00.000Z" },
        }),
      ],
    });
    expect(markup).toContain("unbekannt");
    expect(markup).toContain("Position:");
    expect(markup).toContain("openstreetmap.org");
  });

  it("zeigt Aufnahme-, Scan- und Öffnungszeitpunkt", () => {
    const markup = render({
      kind: "ready",
      entries: [entry({ addedAt: "2026-12-01T09:00:00.000Z" })],
    });
    expect(markup).toContain("Hinzugefügt");
    expect(markup).toContain("Zuletzt gescannt");
    expect(markup).toContain("Zuletzt geöffnet");
    expect(markup).toContain("01.12.2026");
  });

  it("kennzeichnet gültige Zugänge, abgelaufene Sessions und den PIN-Reentry", () => {
    const markup = render({
      kind: "ready",
      entries: [
        entry({ tagId: "aaaaaa" }),
        entry({ tagId: "bbbbbb", displayName: "PIN gewechselt", sessionExpiresAt: "2026-12-09T10:00:00.000Z" }),
        entry({ tagId: "cccccc", displayName: "Öffentlich abgelaufen", mode: "public", sessionExpiresAt: "2026-12-09T10:00:00.000Z", scanStored: false }),
      ],
    });

    expect(markup).toContain("Zugang gültig");
    expect(markup).toContain("Öffnen ohne PIN");
    expect(markup).toContain("Zugangscode erneut eingeben – kein neuer Scan nötig");
    expect(markup).toContain("PIN eingeben");
    expect(markup).toContain("Der Zugang ist abgelaufen – TAG erneut scannen");
    expect(markup).toContain("disabled");
  });

  it("zeigt den Scan-Link als aktiven Link und öffnet ohne PIN, solange die Session gilt", () => {
    const active = render({
      kind: "ready",
      entries: [entry({ scanUrl: "https://s.myqr24.com/t/aaaaaa" })],
    });
    expect(active).toContain('<a href="https://s.myqr24.com/t/aaaaaa" rel="noreferrer">s.myqr24.com/t/aaaaaa</a>');
    expect(active).toContain("Öffnen ohne PIN");
    // Gültige Session → interner Weg, kein Scan-Link-Button.
    expect(active).not.toContain("Über Scan-Link öffnen");

    const expired = render({
      kind: "ready",
      entries: [entry({ scanUrl: "https://s.myqr24.com/t/aaaaaa", sessionExpiresAt: "2026-12-09T10:00:00.000Z", scanStored: false })],
    });
    expect(expired).toContain("Scan-Link öffnet den TAG mit frischer Signatur");
    expect(expired).toContain("Über Scan-Link öffnen");
    expect(expired).toContain('href="https://s.myqr24.com/t/aaaaaa"');
    expect(expired).not.toContain("Der Zugang ist abgelaufen");
  });

  it("gruppiert nach Features in fester Reihenfolge", () => {
    const markup = render(
      {
        kind: "ready",
        entries: [
          entry({ tagId: "aaaaaa", displayName: "Vault-TAG", enabledFeatures: ["vault"] }),
          entry({ tagId: "bbbbbb", displayName: "Fund-TAG", enabledFeatures: ["lost-found"] }),
          entry({ tagId: "cccccc", displayName: "Mehrfach-TAG", enabledFeatures: ["guestbook", "vault"] }),
        ],
      },
      { group: "feature" },
    );

    expect(markup).toContain("Vault");
    expect(markup).toContain("Lost &amp; Found");

    // Erstes Feature der festen Reihenfolge gewinnt: cccccc landet bei „Vault".
    const vaultGroup = markup.split("Lost &amp; Found")[0];
    expect(vaultGroup).toContain("Vault-TAG");
    expect(vaultGroup).toContain("Mehrfach-TAG");
    expect(vaultGroup).not.toContain("Fund-TAG");
    expect(markup).toContain("Lost &amp; Found <span class=\"scan-group-count\">1</span>");
  });

  it("sortiert nach dem letzten Öffnen bzw. nach dem Scan", () => {
    const entries = [
      entry({ tagId: "aaaaaa", lastOpenedAt: "2026-12-05T10:00:00.000Z", scannedAt: "2026-12-01T10:00:00.000Z" }),
      entry({ tagId: "bbbbbb", lastOpenedAt: "2026-12-04T10:00:00.000Z", scannedAt: "2026-12-06T10:00:00.000Z" }),
    ];

    const byDate = render({ kind: "ready", entries });
    expect(byDate.indexOf("aaaaaa")).toBeLessThan(byDate.indexOf("bbbbbb"));

    const byScan = render({ kind: "ready", entries }, { sort: "scanned" });
    expect(byScan.indexOf("bbbbbb")).toBeLessThan(byScan.indexOf("aaaaaa"));
  });

  it("zeigt Ladefehler mit Wiederholung", () => {
    const markup = render({ kind: "error", message: "Die Scanlist konnte nicht geladen werden." });
    expect(markup).toContain("Erneut versuchen");
    expect(markup).toContain("Die Scanlist konnte nicht geladen werden.");
  });
});
