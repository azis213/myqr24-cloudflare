import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddScanView } from "./AddScanView";

function render(overrides: Partial<Parameters<typeof AddScanView>[0]> = {}) {
  return renderToStaticMarkup(
    <AddScanView
      limitReached={false}
      maxLength={255}
      onCancel={() => undefined}
      onChange={() => undefined}
      onSubmit={() => undefined}
      submitting={false}
      tooLong={false}
      value=""
      {...overrides}
    />,
  );
}

describe("Formular „Scan hinzufügen“", () => {
  it("zeigt Feld, Zeichenlimit und deaktivierten Button ohne Eingabe", () => {
    const markup = render();
    expect(markup).toContain("URL oder Scan-Text");
    expect(markup).toContain("Maximal 255 Zeichen.");
    expect(markup).toMatch(/maxlength="255"/i);
    expect(markup).toContain("disabled");
  });

  it("kündigt Links und Text ohne Prüfung an", () => {
    expect(render({ value: "https://example.com/x" })).toContain("Wird als Link geöffnet.");
    expect(render({ value: "nur ein Text" })).toContain("Wird als Text gespeichert.");
  });

  it("sperrt bei zu langem Text und vollem Limit", () => {
    const tooLong = render({ value: "x".repeat(256), tooLong: true });
    expect(tooLong).toContain("Der Text ist zu lang (maximal 255 Zeichen).");

    const full = render({ value: "https://example.com", limitReached: true });
    expect(full).toContain("Die Sammlung ist voll.");
  });

  it("zeigt Serverfehler und den laufenden Speichervorgang", () => {
    expect(render({ value: "x", error: "Sammlung voll." })).toContain("Sammlung voll.");
    const submitting = render({ value: "x", submitting: true });
    expect(submitting).toContain("Speichern …");
    expect(submitting).toContain("disabled");
  });
});
