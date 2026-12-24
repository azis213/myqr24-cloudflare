import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ClaimTagPage } from "./ClaimTagPage";

vi.mock("../../session/session", () => ({ sessionToken: () => null }));

const render = (tagId = "56cvus01p4") =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ClaimTagPage tagId={tagId} />
    </MemoryRouter>,
  );

describe("ClaimTagPage", () => {
  it("zeigt den neutralen Claim-Einstieg mit Anmelde-Link", () => {
    const html = render();

    expect(html).toContain("Dieses TAG ist noch frei.");
    expect(html).toContain("TAG übernehmen");
    expect(html).toContain("/auth/start?returnTo=");
    expect(html).toContain(encodeURIComponent("/accounts/tags/new?claim=56cvus01p4"));
  });
});
