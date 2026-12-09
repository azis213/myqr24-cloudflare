import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INSTALL_STATUS, type InstallState } from "../pwa/installState";
import { InstallStatus } from "./InstallStatus";

/**
 * Wie `InstallPrompt` wird die Komponente mit `renderToStaticMarkup` geprueft:
 * `tag-app` hat kein jsdom, und `InstallStatus` ist bewusst zustandslos.
 */
const STATES: InstallState[] = ["installed", "promptable", "ios-manual", "webview", "browser-menu"];

describe("InstallStatus", () => {
  it("zeigt auf jeder Seite einen Status - auch wenn die App installiert ist", () => {
    // Der Unterschied zu InstallPrompt: "installiert" ist eine Information und
    // wird nicht ausgeblendet.
    const html = renderToStaticMarkup(<InstallStatus state="installed" />);

    expect(html).toContain("App installiert");
    expect(html).toContain('data-tone="ok"');
    expect(html).not.toContain("<button");
  });

  it("nennt fuer jeden Zustand einen Text und einen Farbton", () => {
    for (const state of STATES) {
      const html = renderToStaticMarkup(<InstallStatus state={state} />);

      expect(html).toContain(INSTALL_STATUS[state].label);
      expect(html).toContain(`data-tone="${INSTALL_STATUS[state].tone}"`);
      expect(html).toContain('aria-live="polite"');
    }
  });

  it("bietet die Anleitung nur dort an, wo es Schritte gibt", () => {
    // promptable und installed haben keine Schritte: dort waere ein
    // aufklappbarer Bereich leer.
    expect(renderToStaticMarkup(<InstallStatus state="promptable" />)).not.toContain("<details");
    expect(renderToStaticMarkup(<InstallStatus state="installed" />)).not.toContain("<details");

    expect(renderToStaticMarkup(<InstallStatus state="webview" />)).toContain("<details");
    expect(renderToStaticMarkup(<InstallStatus state="browser-menu" />)).toContain("<details");
  });

  it("zeigt auf dem Desktop den Weg ueber die Adressleiste statt der WebAPK-Reste", () => {
    const html = renderToStaticMarkup(<InstallStatus platform="desktop" state="browser-menu" />);

    expect(html).toContain("Adressleiste");
    expect(html).toContain("App installieren");
    expect(html).not.toContain("chrome://webapks");
  });

  it("zeigt auf Android die WebAPK-Reste als Ursache", () => {
    // Der belegte Betriebsbefund: Icon entfernt, Registrierung blieb bestehen.
    const html = renderToStaticMarkup(<InstallStatus platform="android" state="browser-menu" />);

    expect(html).toContain("chrome://webapks");
    expect(html).toContain("App-Übersicht");
  });

  it("bietet den Installations-Button nur im Zustand promptable an", () => {
    const withButton = renderToStaticMarkup(
      <InstallStatus onInstall={() => undefined} state="promptable" />,
    );

    // Ohne Schritte gibt es kein <details>; der Button bleibt trotzdem sichtbar.
    expect(withButton).toContain("Installation möglich");
    expect(withButton).toContain("App installieren");
  });
});
