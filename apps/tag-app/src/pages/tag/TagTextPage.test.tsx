import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TagTextPage } from "./TagTextPage";

describe("TagTextPage", () => {
  it("zeigt Kennung und Text", () => {
    const html = renderToStaticMarkup(<TagTextPage tagId="abc123" text="Willkommen bei TAG abc123" />);

    expect(html).toContain("abc123");
    expect(html).toContain("Willkommen bei TAG abc123");
    expect(html).toContain("Text-TAG");
  });

  it("zeigt einen Hinweis, wenn kein Text hinterlegt ist", () => {
    const html = renderToStaticMarkup(<TagTextPage tagId="abc123" text="" />);

    expect(html).toContain("noch kein Text hinterlegt");
  });
});
