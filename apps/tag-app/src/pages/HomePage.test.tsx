import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { InstallController } from "../pwa/install";
import { HomePage } from "./HomePage";

const install: InstallController = {
  state: "browser-menu",
  platform: "desktop",
  install: async () => "unavailable",
};

const render = (controller: InstallController = install) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/"]}>
      <HomePage install={controller} showFixtures={false} />
    </MemoryRouter>,
  );

describe("HomePage", () => {
  it("verweist auf die Testseite statt die Testfaelle selbst zu zeigen", () => {
    const html = render();

    expect(html).toContain('href="/tests"');
    expect(html).toContain("Testfälle öffnen");
    // Die Staging-Karten sind auf /tests umgezogen.
    expect(html).not.toContain("Staging-Datenbank");
    expect(html).not.toContain("/t/g3brcxowbb");
  });

  it("bietet den QR-Scanner als großen Einstieg an", () => {
    const html = render();

    expect(html).toContain('href="/scanner"');
    expect(html).toContain("QR-TAG scannen");
    expect(html).toContain("NFC-TAG scannen");
    expect(html).toContain("bald");
  });

  it("zeigt die Fixture-Karten nur im Fixture-Modus", () => {
    expect(render()).not.toContain("Lokale Vorschau");

    const withFixtures = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/"]}>
        <HomePage install={install} showFixtures />
      </MemoryRouter>,
    );

    expect(withFixtures).toContain("Lokale Vorschau");
    expect(withFixtures).toContain('href="/tag/');
  });

  it("zeigt die Installationsanleitung der erkannten Plattform", () => {
    // Desktop: der Weg fuehrt ueber die Adressleiste, nicht ueber webapks.
    expect(render()).toContain("Adressleiste");
  });

  it("blendet den Installationshinweis aus, wenn die App installiert ist", () => {
    const html = render({ ...install, state: "installed", platform: "android" });

    expect(html).not.toContain("Installation");
    expect(html).toContain("Was passiert beim Scan?");
  });
});
