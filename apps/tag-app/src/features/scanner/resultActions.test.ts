import { describe, expect, it } from "vitest";
import { resultActions } from "./resultActions";
import { classifyScan } from "./scanPayload";

const staging = { hostname: "app-staging.myqr24.com", protocol: "https:" };

describe("Aktionen des Scan-Ergebnisses", () => {
  it("bietet bei TAGs Öffnen, Übernehmen und Speichern an", () => {
    const scan = classifyScan("https://s.myqr24.com/t/ab12cd", staging)!;
    expect(resultActions(scan, { authenticated: true, savedInCollection: false })).toEqual([
      expect.objectContaining({ id: "open-tag", label: "TAG öffnen", tone: "primary" }),
      expect.objectContaining({ id: "claim-tag", label: "TAG übernehmen", tone: "secondary" }),
      expect.objectContaining({ id: "save-collection", label: "TAG speichern", tone: "secondary" }),
    ]);
  });

  it("sperrt die Übernahme ohne Anmeldung", () => {
    const scan = classifyScan("https://s.myqr24.com/t/ab12cd", staging)!;
    expect(resultActions(scan, { authenticated: false, savedInCollection: false })[1]).toMatchObject({
      id: "claim-tag",
      disabled: true,
      hint: "Zum Übernehmen wird eine Anmeldung benötigt.",
    });
  });

  it("öffnet fremde Links und bietet Speichern an", () => {
    const scan = classifyScan("https://example.com/x", staging)!;
    expect(resultActions(scan, { authenticated: false, savedInCollection: false })).toEqual([
      expect.objectContaining({ id: "open-link", label: "Öffnen" }),
      expect.objectContaining({ id: "save-collection", hint: "Zum Speichern wird eine Anmeldung benötigt." }),
    ]);
  });

  it("zeigt bei WLAN die Details und bei Text nur Speichern", () => {
    const wlan = classifyScan("WIFI:T:WPA;S:Netz;P:geheim;;", staging)!;
    expect(resultActions(wlan, { authenticated: true, savedInCollection: false })[0]).toMatchObject({
      id: "show-wlan",
      label: "WLAN-Details",
    });

    const text = classifyScan("nur text", staging)!;
    expect(resultActions(text, { authenticated: true, savedInCollection: false })).toEqual([
      expect.objectContaining({ id: "save-collection", tone: "primary" }),
    ]);
  });

  it("sperrt Speichern nach Erfolg oder bei zu langem Inhalt", () => {
    const scan = classifyScan("https://example.com/x", staging)!;
    expect(resultActions(scan, { authenticated: true, savedInCollection: true })[1]).toMatchObject({
      label: "In Sammlung ✓",
      disabled: true,
    });

    const long = classifyScan(`https://example.com/${"a".repeat(250)}`, staging)!;
    expect(resultActions(long, { authenticated: true, savedInCollection: false })[1]).toMatchObject({
      disabled: true,
      hint: "Zu lang für die Sammlung (max. 255 Zeichen).",
    });
  });
});
