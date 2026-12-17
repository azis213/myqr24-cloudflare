import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { classifyScan } from "../../features/scanner/scanPayload";
import { ScannerView, type ScannerState } from "./ScannerView";

const staging = { hostname: "app-staging.myqr24.com", protocol: "https:" };
const videoRef = { current: null };

function scan(raw: string) {
  const value = classifyScan(raw, staging);
  if (!value) throw new Error("Testinhalt nicht klassifizierbar");
  return value;
}

function render(state: ScannerState, overrides: Partial<Parameters<typeof ScannerView>[0]> = {}) {
  return renderToStaticMarkup(
    <ScannerView
      facing="environment"
      onAction={() => undefined}
      onCopy={() => undefined}
      onLogin={() => undefined}
      onPickFile={() => undefined}
      onRescan={() => undefined}
      onStart={() => undefined}
      onStop={() => undefined}
      onSwitchCamera={() => undefined}
      onTogglePref={() => undefined}
      prefs={{ autoAddToAccount: false, rememberLocation: false }}
      state={state}
      status="anonymous"
      videoRef={videoRef}
      {...overrides}
    />,
  );
}

describe("Scanner-Ansicht", () => {
  it("startet mit ausgeschalteter Kamera und beiden Opt-ins", () => {
    const html = render({ kind: "idle" });
    expect(html).toContain("QR-TAG scannen");
    expect(html).toContain("Kamera starten");
    expect(html).toContain("Foto aufnehmen");
    expect(html).toContain("Optionen");
    expect(html).toContain("Scans automatisch in meine Sammlung übernehmen");
    expect(html).toContain("Position beim Scannen merken");
    // Anonym: Auto-Übernahme grau, Position ohne Geräteunterstützung grau.
    expect(html).toContain("Nur mit Anmeldung");
    expect(html).toContain("unterstützt keine Position");
  });

  it("gibt die Auto-Übernahme für angemeldete Nutzer frei", () => {
    const html = render({ kind: "idle" }, { status: "authenticated" });
    expect(html).toContain("Gilt für myQR24-TAGs und fremde Links.");
    expect(html).not.toContain("Nur mit Anmeldung – der Schalter ist deshalb grau.");
  });

  it("zeigt den Kamerastream im Scan-Zustand", () => {
    const html = render({ kind: "scanning" }, { decoderName: "native" });
    expect(html).toContain("<video");
    expect(html).toContain("Nativer Decoder.");
    expect(html).toContain("Abbrechen");
    expect(html).toContain("Frontkamera");
  });

  it("zeigt TAG-Ergebnis mit Öffnen und Speichern", () => {
    const html = render({ kind: "result", scan: scan("https://s.myqr24.com/t/ab12cd"), savedInCollection: false }, { status: "authenticated" });
    expect(html).toContain("myQR24 TAG");
    expect(html).toContain("TAG öffnen");
    expect(html).toContain("TAG speichern");
    expect(html).toContain("Im Cache dieses Geräts gespeichert.");
  });

  it("zeigt fremde Links mit Öffnen und Speichern", () => {
    const html = render({ kind: "result", scan: scan("https://example.com/x"), savedInCollection: false });
    expect(html).toContain("Fremder Link");
    expect(html).toContain('href="https://example.com/x"');
    expect(html).toContain("Öffnen");
    expect(html).toContain("TAG speichern");
    expect(html).toContain("Zum Speichern wird eine Anmeldung benötigt.");
  });

  it("zeigt WLAN-Details ohne Passwort im Klartext", () => {
    const html = render({ kind: "result", scan: scan("WIFI:T:WPA;S:Cafe-Gast;P:geheim;;"), savedInCollection: false });
    expect(html).toContain("WLAN");
    expect(html).toContain("Cafe-Gast");
    expect(html).toContain("WLAN-Details");
    expect(html).toContain("••••••••");
    expect(html).toContain("Passwort anzeigen");
    expect(html).not.toContain("geheim");
  });

  it("bietet bei Text nur Speichern an", () => {
    const html = render({ kind: "result", scan: scan("nur ein Text"), savedInCollection: false });
    expect(html).toContain("Text");
    expect(html).toContain("TAG speichern");
    expect(html).not.toContain(">Öffnen<");
    expect(html).not.toContain("TAG öffnen");
  });

  it("erklärt Kamerafehler und bietet den Foto-Weg an", () => {
    const html = render({
      kind: "error",
      error: { code: "denied", message: "Der Kamera-Zugriff wurde verweigert." },
    });
    expect(html).toContain("Der Kamera-Zugriff wurde verweigert.");
    expect(html).toContain("Erneut versuchen");
    expect(html).toContain("Foto aufnehmen");
  });
});
