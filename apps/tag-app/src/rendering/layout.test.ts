import { describe, expect, it } from "vitest";
import { breakpointForWidth, containerMaxWidth, effectiveColumns, effectiveSpan, gridItemStyle, layoutGap, placementOrder } from "./layout";

describe("rendering layout", () => {
  it("maps container widths to the three breakpoints", () => {
    expect(breakpointForWidth(360)).toBe("mobile");
    expect(breakpointForWidth(639)).toBe("mobile");
    expect(breakpointForWidth(640)).toBe("tablet");
    expect(breakpointForWidth(1023)).toBe("tablet");
    expect(breakpointForWidth(1024)).toBe("desktop");
  });

  it("caps the visible columns by preferred columns and available width", () => {
    const layout = {
      columns: 12,
      responsive: {
        preferredColumns: { mobile: 1, tablet: 2, desktop: 3 },
        minColumnWidth: { desktop: "20rem" },
      },
    };
    expect(effectiveColumns(layout, 360)).toBe(1);
    expect(effectiveColumns(layout, 800)).toBe(2);
    // 1280 / 320 = 4 passen, aber preferredColumns.desktop = 3 begrenzt.
    expect(effectiveColumns(layout, 1280)).toBe(3);
    // 640 / 320 = 2 passen nicht zu preferred 3.
    expect(effectiveColumns(layout, 640)).toBe(2);
  });

  it("falls back to a single column without layout or with autoReflow disabled", () => {
    expect(effectiveColumns(undefined, 1280)).toBe(1);
    expect(effectiveColumns({ columns: 12, responsive: { preferredColumns: { desktop: 4 }, autoReflow: false } }, 1280)).toBe(4);
  });

  it("scales element spans from the 12-column grid to the visible columns", () => {
    expect(effectiveSpan({ span: { desktop: 6 } }, 3, "desktop", 12)).toBe(2);
    expect(effectiveSpan({ span: { desktop: 12 } }, 3, "desktop", 12)).toBe(3);
    expect(effectiveSpan(undefined, 3, "desktop")).toBe(3);
    expect(effectiveSpan({ span: { desktop: 0 } }, 3, "desktop")).toBe(3);
  });

  it("builds a safe grid item style", () => {
    expect(gridItemStyle(2, "center", "12rem", 3)).toEqual({
      gridColumn: "span 2",
      minWidth: "12rem",
      order: 3,
      alignSelf: "center",
    });
    const unsafe = gridItemStyle(1, undefined, "javascript:alert(1)", undefined);
    expect(unsafe).not.toHaveProperty("minWidth");
    expect(unsafe).not.toHaveProperty("order");
    expect(unsafe.alignSelf).toBe("stretch");
  });

  it("exposes gap, container width and responsive order", () => {
    expect(layoutGap("sm")).toBe(8);
    expect(layoutGap("md")).toBe(16);
    expect(layoutGap("lg")).toBe(24);
    expect(layoutGap(undefined)).toBe(16);
    expect(containerMaxWidth({ container: { maxWidth: "narrow" } })).toBe("48rem");
    expect(containerMaxWidth({ container: { maxWidth: "wide" } })).toBe("80rem");
    expect(containerMaxWidth(undefined)).toBe("100%");
    expect(placementOrder({ order: { desktop: 2 } }, "desktop")).toBe(2);
    expect(placementOrder(undefined, "desktop")).toBeUndefined();
  });
});