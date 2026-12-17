import { describe, expect, it } from "vitest";
import { fitWithin, isSupportedImage, MEDIUM_VARIANT, SMALL_VARIANT } from "./imageVariants";

describe("Bildvarianten", () => {
  it("skaliert proportional in die Grenze und vergrößert nie", () => {
    expect(fitWithin(4000, 3000, 480)).toEqual({ width: 480, height: 360 });
    expect(fitWithin(3000, 4000, 480)).toEqual({ width: 360, height: 480 });
    expect(fitWithin(300, 200, 480)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(0, 0, 480)).toEqual({ width: 1, height: 1 });
    expect(fitWithin(Number.NaN, 100, 480)).toEqual({ width: 1, height: 1 });
  });

  it("kennt die Zielgrößen und die akzeptierten Formate", () => {
    expect(SMALL_VARIANT).toEqual({ maxEdge: 480, quality: 0.72 });
    expect(MEDIUM_VARIANT).toEqual({ maxEdge: 1600, quality: 0.82 });
    expect(isSupportedImage(new File([""], "a.jpg", { type: "image/jpeg" }))).toBe(true);
    expect(isSupportedImage(new File([""], "a.webp", { type: "image/webp" }))).toBe(true);
    expect(isSupportedImage(new File([""], "a.heic", { type: "image/heic" }))).toBe(false);
  });
});
