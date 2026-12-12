import { describe, expect, it } from "vitest";
import {
  ART_DEFINITIONS,
  artDefinition,
  createPayload,
  emptyFields,
  fieldsForArt,
  isHttpsUrl,
  validateDetails,
} from "./artFields";

const filled = (overrides: Partial<ReturnType<typeof emptyFields>> = {}) => ({
  ...emptyFields(),
  name: "Sylvester 2026",
  ...overrides,
});

describe("art fields", () => {
  it("beschreibt genau die vier TAG-Arten", () => {
    expect(ART_DEFINITIONS.map((entry) => entry.id)).toEqual([
      "event",
      "content-vault",
      "lost-found",
      "dynamic-link",
    ]);
    expect(artDefinition("event").label).toBe("Veranstaltung");
  });

  it("gibt jeder Art die richtigen Felder", () => {
    const names = (art: Parameters<typeof fieldsForArt>[0]) => fieldsForArt(art).map((field) => field.name);

    expect(names("event")).toEqual(["name", "subtitle", "date", "location", "galleryMode", "guestbook"]);
    expect(names("content-vault")).toEqual(["name", "subtitle", "category", "location"]);
    expect(names("lost-found")).toEqual(["name", "subtitle", "returnNote", "contactMethod"]);
    expect(names("dynamic-link")).toEqual(["name", "subtitle", "targetUrl"]);
  });

  it("verlangt Name und die Pflichtfelder der Art", () => {
    expect(validateDetails("event", filled()).date).toBe("Bitte nenne das Veranstaltungsdatum.");
    expect(validateDetails("dynamic-link", filled()).targetUrl).toBe("Bitte gib die Ziel-URL an.");
    expect(validateDetails("lost-found", filled()).returnNote).toBe("Bitte beschreibe die Rückgabe in einem Satz.");

    expect(validateDetails("event", filled({ name: "ab" })).name).toBe("Bitte gib dem TAG einen Namen.");
  });

  it("akzeptiert gültige Eingaben", () => {
    expect(
      validateDetails(
        "event",
        filled({ date: "2026-12-31" }),
      ),
    ).toEqual({});
    expect(
      validateDetails("dynamic-link", filled({ targetUrl: "https://example.com/profil" })),
    ).toEqual({});
    expect(
      validateDetails("lost-found", filled({ returnNote: "Bitte am Schalter 2 abgeben.", contactMethod: "form" })),
    ).toEqual({});
    expect(validateDetails("content-vault", filled())).toEqual({});
  });

  it("lehnt unsichere und ungültige Ziele ab", () => {
    expect(isHttpsUrl("https://example.com")).toBe(true);
    expect(isHttpsUrl("http://example.com")).toBe(false);
    expect(isHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpsUrl("kein-link")).toBe(false);

    expect(validateDetails("dynamic-link", filled({ targetUrl: "http://example.com" })).targetUrl).toBe(
      "Nur HTTPS-Adressen sind erlaubt.",
    );
  });
});

describe("createPayload", () => {
  it("sendet nur Art, Name, Details, Stufe und optional PIN", () => {
    const payload = createPayload("event", filled({ date: "2026-12-31", subtitle: "Familie" }), "comfort");

    expect(payload).toEqual({
      art: "event",
      name: "Sylvester 2026",
      subtitle: "Familie",
      tier: "comfort",
      details: { date: "2026-12-31", galleryMode: "now" },
    });
    expect(payload).not.toHaveProperty("price");
    expect(payload).not.toHaveProperty("region");
  });

  it("nimmt nur die Felder der jeweiligen Art mit", () => {
    const fields = filled({ targetUrl: "https://example.com", returnNote: "Bitte melden.", date: "2026-01-01" });
    expect(createPayload("dynamic-link", fields, "starter").details).toEqual({ targetUrl: "https://example.com" });
    expect(createPayload("lost-found", fields, "starter").details).toEqual({
      returnNote: "Bitte melden.",
      contactMethod: "form",
    });
  });

  it("übernimmt die Owner-PIN nur, wenn sie gesetzt ist", () => {
    expect(createPayload("content-vault", filled(), "standard", "1234")).toMatchObject({ ownerPin: "1234" });
    expect(createPayload("content-vault", filled(), "standard")).not.toHaveProperty("ownerPin");
  });
});
