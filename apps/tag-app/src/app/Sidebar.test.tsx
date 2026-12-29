import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, Sidebar } from "./Sidebar";

const render = (props: Parameters<typeof Sidebar>[0] = {}, path = "/accounts/tags") =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar {...props} />
    </MemoryRouter>,
  );

describe("Sidebar", () => {
  it("zeigt die vier festen Gruppen in der richtigen Reihenfolge", () => {
    const html = render();

    // Gruppenlabels sind Ueberschriften, Eintraege stehen darunter; `&` wird im
    // Markup als `&amp;` gerendert.
    const tags = html.indexOf(">Tags verwalten<");
    const collection = html.indexOf(">Sammlungen &amp; Scans<");
    const billing = html.indexOf(">Abrechnung<");
    const account = html.indexOf(">Konto<");

    expect(tags).toBeGreaterThan(-1);
    expect(collection).toBeGreaterThan(tags);
    expect(billing).toBeGreaterThan(collection);
    expect(account).toBeGreaterThan(billing);

    // Struktur (IDs und Reihenfolge) kommt aus der Datenquelle, nicht aus dem Markup.
    expect(SIDEBAR_GROUPS.map((group) => group.id)).toEqual(["tags", "collection", "billing", "account"]);
  });

  it("verlinkt alle Menüpunkte der Spezifikation", () => {
    const html = render();

    for (const href of [
      'href="/accounts/tags"',
      'href="/accounts/collections/scans"',
      'href="/accounts/collections/scans/new"',
      'href="/accounts/tags/new"',
      'href="/tarife"',
      'href="/accounts/payments"',
      'href="/accounts/configurations"',
      'href="/accounts/messages"',
    ]) {
      expect(html).toContain(href);
    }

    // Hilfe öffnet extern in einem neuen Tab.
    expect(html).toContain('href="https://www.myqr24.com/de/hilfe"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it("markiert nur den genauen Eintrag als aktiv", () => {
    expect(render({}, "/accounts/tags")).toContain('aria-current="page"');

    const onNew = render({}, "/accounts/tags/new");
    // „Meine Tags" ist auf /accounts/tags/new nicht aktiv, „+ TAG hinzufügen" schon.
    const activeCount = onNew.split('aria-current="page"').length - 1;
    expect(activeCount).toBe(1);
    expect(onNew).toMatch(/aria-current="page"[^>]*>\+ TAG hinzufügen|>\+ TAG hinzufügen</);
  });

  it("markiert „Meine Scans“ unter /accounts/collections/scans", () => {
    const onScans = render({}, "/accounts/collections/scans");

    expect(onScans).toMatch(/aria-current="page"[^>]*>Meine Scans|>Meine Scans</);
    expect(onScans.split('aria-current="page"').length - 1).toBe(1);
    // „Meine Tags" ist dort nicht aktiv (end).
    expect(onScans).not.toMatch(/aria-current="page"[^>]*>Meine Tags/);
  });

  it("zeigt das Schließen nur, wenn onClose gesetzt ist", () => {
    expect(render()).not.toContain("Menü schließen");

    const panel = render({ onClose: () => {} });
    expect(panel).toContain('aria-label="Menü schließen"');
    expect(panel).toContain('class="sidebar-close"');
  });

  it("enthält keine eigene Marke (die steht in der Kopfzeile)", () => {
    expect(render()).not.toContain("sidebar-brand");
  });

  it("zeigt die Sitzung mit Abmelden oder eine Anmeldung", () => {
    const signedIn = render({ email: "anna@example.com" });
    expect(signedIn).toContain("anna@example.com");
    expect(signedIn).toContain("Abmelden");
    expect(signedIn).not.toContain('href="/auth/start');

    const anonymous = render();
    expect(anonymous).toContain('href="/auth/start?returnTo=%2Faccounts%2Ftags"');
    expect(anonymous).toContain("Anmelden");
  });
});
