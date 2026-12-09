import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallPrompt } from "./InstallPrompt";

/**
 * Die Komponente wird mit `renderToStaticMarkup` geprueft (gleiche Konvention
 * wie `rendering/TagContentRenderer.test.tsx`): `tag-app` hat kein jsdom, und
 * `InstallPrompt` ist bewusst zustandslos.
 */
describe("InstallPrompt", () => {
  it("rendert nichts, wenn die App bereits installiert ist", () => {
    // Der Betriebsbefund: Ist die WebAPK registriert, darf die App keine
    // Installation anbieten - Chrome kann sie nicht ausfuehren.
    expect(renderToStaticMarkup(<InstallPrompt state="installed" />)).toBe("");
  });

  it("bietet den Installations-Button nur im Zustand promptable", () => {
    const html = renderToStaticMarkup(<InstallPrompt state="promptable" onInstall={() => undefined} />);

    expect(html).toContain("TAG-App installieren");
    expect(html).toContain("App installieren</button>");
  });

  it("zeigt ohne beforeinstallprompt keinen Button", () => {
    const html = renderToStaticMarkup(<InstallPrompt state="promptable" />);

    expect(html).toContain("TAG-App installieren");
    expect(html).not.toContain("</button>");
  });

  it("nennt im Browsermenue-Fall die WebAPK-Reste als Liste", () => {
    const html = renderToStaticMarkup(<InstallPrompt state="browser-menu" />);

    expect(html).toContain("install-panel-browser-menu");
    expect(html).toContain("<ol class=\"install-steps\">");
    expect(html).toContain("chrome://webapks");
    expect(html).not.toContain("</button>");
  });

  it("zeigt auf dem Desktop den Weg ueber die Adressleiste", () => {
    const html = renderToStaticMarkup(<InstallPrompt platform="desktop" state="browser-menu" />);

    expect(html).toContain("Adressleiste");
    expect(html).not.toContain("chrome://webapks");
  });

  it("verweist im WebView-Fall auf den echten Browser", () => {
    const html = renderToStaticMarkup(<InstallPrompt state="webview" />);

    expect(html).toContain("Im Browser öffnen");
    expect(html).toContain("<ol class=\"install-steps\">");
  });

  it("erklaert auf iOS den Weg ueber das Teilen-Menue", () => {
    const html = renderToStaticMarkup(<InstallPrompt state="ios-manual" />);

    expect(html).toContain("Zum Home-Bildschirm hinzufügen");
    expect(html).toContain("Zum Home-Bildschirm");
    expect(html).not.toContain("chrome://webapks");
  });
});
