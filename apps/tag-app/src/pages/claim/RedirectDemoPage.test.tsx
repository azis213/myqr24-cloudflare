import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RedirectDemoPage } from "./RedirectDemoPage";

describe("RedirectDemoPage", () => {
  it("zeigt Kennung, TAG-Typ und den Home-Link", () => {
    const html = renderToStaticMarkup(<RedirectDemoPage tagId="56cvus01p4" />);

    expect(html).toContain("Redirect-TAG");
    expect(html).toContain("Dein TAG ist bereit.");
    expect(html).toContain("56cvus01p4");
    expect(html).toContain("https://www.myqr24.com/");
  });
});
