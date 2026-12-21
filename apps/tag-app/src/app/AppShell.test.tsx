import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";
import { resetSessionStoreForTests, setSession } from "../session/session";

const render = (title = "Meine Tags", path = "/accounts/tags") =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <AppShell title={title}>
        <p>Inhalt der Seite</p>
      </AppShell>
    </MemoryRouter>,
  );

describe("AppShell", () => {
  beforeEach(() => resetSessionStoreForTests());
  afterEach(() => resetSessionStoreForTests());

  it("rendert Kopfzeile, Seitenleiste und Inhalt", () => {
    setSession({ token: "v1.payload.signature", email: "anna@example.com" });
    const html = render();

    expect(html).toContain('class="admin-shell"');
    expect(html).toContain("Meine Tags");
    expect(html).toContain("Inhalt der Seite");
    expect(html).toContain('id="app-sidebar"');
    expect(html).toContain('class="admin-title">Meine Tags<');
    // Fußzeile führt weiterhin zu Testfällen und öffentlicher Ansicht.
    expect(html).toContain('href="/tests"');
    expect(html).toContain('href="/"');
  });

  it("legt den Inhalt in die Arbeitsfläche neben der Seitenleiste", () => {
    setSession({ token: "v1.payload.signature" });
    const html = render();

    expect(html).toContain('class="admin-layout"');
    expect(html).toContain('class="admin-content"');
    expect(html).toContain('class="admin-workspace"');
    expect(html).toContain('class="admin-main"');
    expect(html).not.toContain("has-aside");
  });

  it("trägt die Marke in der Kopfzeile, aber kein Abmelden", () => {
    setSession({ token: "v1.payload.signature", email: "anna@example.com" });
    const html = render();
    const topbar = html.slice(html.indexOf('class="admin-topbar"'), html.indexOf("</header>"));

    expect(topbar).toContain('class="admin-brand"');
    expect(topbar).toContain('class="admin-title">Meine Tags<');
    expect(topbar).toContain('class="admin-burger"');
    expect(topbar).not.toContain("Abmelden");

    // Das Konto bleibt unten in der Seitenleiste.
    expect(html).toContain("anna@example.com");
    expect(html).toContain("sidebar-signout");
  });

  it("rendert die optionale rechte Spalte nur auf Anforderung", () => {
    setSession({ token: "v1.payload.signature", email: "anna@example.com" });
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/accounts/tags"]}>
        <AppShell aside={<p>Konfiguration</p>} asideLabel="TAG-Konfiguration" title="Meine Tags">
          <p>Inhalt der Seite</p>
        </AppShell>
      </MemoryRouter>,
    );

    expect(html).toContain('class="admin-workspace has-aside"');
    expect(html).toContain('class="admin-aside"');
    expect(html).toContain('aria-label="TAG-Konfiguration"');
    expect(html).toContain("Konfiguration");
  });


  it("zeigt die Sitzung mit E-Mail und Abmelden", () => {
    setSession({ token: "v1.payload.signature", email: "anna@example.com" });
    const html = render();

    expect(html).toContain("anna@example.com");
    expect(html).toContain("Abmelden");
  });

  it("bietet ohne Sitzung die Anmeldung an, ohne Kontodaten", () => {
    const html = render();

    expect(html).toContain('href="/auth/start?returnTo=%2Faccounts%2Ftags"');
    expect(html).not.toContain("@example.com");
  });

  it("öffnet den Drawer nur auf Anforderung (aria-expanded=false)", () => {
    setSession({ token: "v1.payload.signature" });
    const html = render();

    expect(html).toContain('aria-controls="app-sidebar"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('class="admin-sidebar-wrap is-open"');
  });
});
