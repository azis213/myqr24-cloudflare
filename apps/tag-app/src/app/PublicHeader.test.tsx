import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PublicHeader } from "./PublicHeader";
import { resetSessionStoreForTests, setSession } from "../session/session";

/**
 * Öffentliche Kopfzeile: „Meine Tags" führt immer in die Verwaltung (ohne
 * Sitzung übernimmt die Guard-Route die Anmeldung). In der TAG-Ansicht bleibt
 * der Einstieg ausgeblendet (E-01). Die E-Mail ist nur Text, die Aktion hängt
 * am Button.
 */

const renderAt = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <PublicHeader />
    </MemoryRouter>,
  );

const signIn = () =>
  setSession({ token: "v1.payload.signature", email: "anna@example.com" });

describe("PublicHeader", () => {
  beforeEach(() => resetSessionStoreForTests());
  afterEach(() => resetSessionStoreForTests());

  it("zeigt Meine Tags und die Anmeldung, wenn keine Sitzung besteht", () => {
    const html = renderAt("/");

    expect(html).toContain('href="/accounts/tags"');
    expect(html).toContain(">Meine Tags<");
    expect(html).toContain("/auth/start?returnTo=%2Faccounts%2Ftags");
    expect(html).toContain(">Anmelden<");
    expect(html).not.toContain(">Abmelden<");
  });

  it("zeigt mit Sitzung Meine Tags, die E-Mail als Text und Abmelden", () => {
    signIn();
    const html = renderAt("/");

    expect(html).toContain('href="/accounts/tags"');
    expect(html).toContain(">Meine Tags<");
    expect(html).toContain('<span class="app-nav-user"');
    expect(html).toContain("anna@example.com");
    expect(html).not.toContain('href="mailto');
    expect(html).toContain(">Abmelden<");
  });

  it("blendet Meine Tags in der TAG-Ansicht aus", () => {
    const anonymous = renderAt("/tag/4f7k2m");
    expect(anonymous).not.toContain('href="/accounts/tags"');
    expect(anonymous).toContain('href="/scanlist"');

    signIn();
    const authenticated = renderAt("/tag/4f7k2m");
    expect(authenticated).not.toContain('href="/accounts/tags"');
    expect(authenticated).toContain("anna@example.com");
    expect(authenticated).toContain(">Abmelden<");
  });
});
