import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RequireSession, startPathFor } from "./RequireSession";
import { resetSessionStoreForTests, setSession } from "../session/session";
import { sanitizeReturnTo } from "../session/pkce";

const renderAt = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <RequireSession>
        <p>geschützter Inhalt</p>
      </RequireSession>
    </MemoryRouter>,
  );

describe("RequireSession", () => {
  beforeEach(() => resetSessionStoreForTests());
  afterEach(() => resetSessionStoreForTests());

  it("baut den Anmeldepfad aus der aktuellen Route", () => {
    expect(startPathFor({ pathname: "/accounts/tags", search: "" })).toBe("/auth/start?returnTo=%2Faccounts%2Ftags");
    expect(startPathFor({ pathname: "/accounts/tags/new", search: "?art=event" })).toBe(
      "/auth/start?returnTo=%2Faccounts%2Ftags%2Fnew%3Fart%3Devent",
    );
    // Nicht erlaubte Ziele werden auf den Standard zurückgeführt.
    expect(startPathFor({ pathname: "/tag/4f7k2m", search: "" })).toBe(
      "/auth/start?returnTo=%2Faccounts%2Ftags",
    );
    expect(sanitizeReturnTo("/accounts/tags/new?art=event")).toBe("/accounts/tags/new?art=event");
  });

  it("rendert ohne Sitzung keine Inhalte", () => {
    const html = renderAt("/accounts/tags");
    expect(html).not.toContain("geschützter Inhalt");
  });

  it("rendert mit gültiger Sitzung den Inhalt", () => {
    setSession({ token: "v1.payload.signature", email: "anna@example.com" });
    const html = renderAt("/accounts/tags");
    expect(html).toContain("geschützter Inhalt");
  });

  it("behandelt eine abgelaufene Sitzung wie keine Sitzung", () => {
    setSession({ token: "alt", expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(renderAt("/accounts/tags")).not.toContain("geschützter Inhalt");
  });
});
