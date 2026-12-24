import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TagInfoPage } from "./TagInfoPage";

describe("TagInfoPage", () => {
  it("nennt Kennung, fuenf Beispiele und den Account-Link", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TagInfoPage tagId="abc123" />
      </MemoryRouter>,
    );

    expect(html).toContain("abc123");
    expect(html).toContain("Homepage");
    expect(html).toContain("Speisekarte");
    expect(html).toContain("Plakat oder Flyer");
    expect(html).toContain("Lost &amp; Found");
    expect(html).toContain("Visitenkarte oder Profil");
    expect(html).toContain("/accounts/tags/abc123/settings");
  });
});
