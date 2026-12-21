import { describe, expect, it } from "vitest";
import { bootAgeSeconds, BOOT_TIME, formatMegabytes, readHeap } from "./monitor";

describe("bootAgeSeconds", () => {
  it("zählt die Sekunden seit dem Modulladen", () => {
    expect(bootAgeSeconds(BOOT_TIME)).toBe(0);
    expect(bootAgeSeconds(BOOT_TIME + 5_000)).toBe(5);
    expect(bootAgeSeconds(BOOT_TIME + 61_000)).toBe(61);
  });
});

describe("formatMegabytes", () => {
  it("formatiert Bytes als MB mit deutschem Komma", () => {
    expect(formatMegabytes(0)).toBe("0");
    expect(formatMegabytes(1_500_000)).toBe("1,5");
    expect(formatMegabytes(45_200_000)).toBe("45,2");
    expect(formatMegabytes(512_000_000)).toBe("512");
    expect(formatMegabytes(4_294_967_296)).toBe("4295");
  });
});

describe("readHeap", () => {
  it("liest performance.memory", () => {
    const fake = {
      memory: { usedJSHeapSize: 1_000, totalJSHeapSize: 2_000, jsHeapSizeLimit: 512_000_000 },
    } as unknown as Performance;

    expect(readHeap(fake)).toEqual({
      usedBytes: 1_000,
      totalBytes: 2_000,
      limitBytes: 512_000_000,
    });
  });

  it("meldet null ohne memory", () => {
    expect(readHeap({} as unknown as Performance)).toBeNull();
  });
});
