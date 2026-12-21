import { describe, expect, it } from "vitest";
import { isCloseSwipe } from "./sidebarSwipe";

describe("isCloseSwipe", () => {
  it("schließt bei einem deutlichen Wisch nach rechts", () => {
    expect(isCloseSwipe({ dx: 80, dy: 5 })).toBe(true);
    expect(isCloseSwipe({ dx: 60, dy: 0 })).toBe(true);
  });

  it("ignoriert kurze Wege", () => {
    expect(isCloseSwipe({ dx: 40, dy: 0 })).toBe(false);
    expect(isCloseSwipe({ dx: 0, dy: 0 })).toBe(false);
  });

  it("ignoriert Wische nach links und vertikales Scrollen", () => {
    expect(isCloseSwipe({ dx: -120, dy: 0 })).toBe(false);
    expect(isCloseSwipe({ dx: 90, dy: 120 })).toBe(false);
  });

  it("lässt sich mit eigenen Schwellen nutzen", () => {
    expect(isCloseSwipe({ dx: 30, dy: 0 }, 20, 10)).toBe(true);
    expect(isCloseSwipe({ dx: 30, dy: 15 }, 20, 10)).toBe(false);
  });
});
