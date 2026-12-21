import { describe, expect, it } from "vitest";
import { parseBuildId, parseStyleId } from "./build";

describe("parseBuildId", () => {
  it("liest den Hash aus dem geladenen Modul-Skript", () => {
    expect(parseBuildId("https://app.example.com/assets/index-NfpQJEqv.js")).toBe("NfpQJEqv");
    expect(parseBuildId("/assets/index-O-aA5Ari.js?v=1")).toBe("O-aA5Ari");
  });

  it("meldet dev ohne Bundle-Hash", () => {
    expect(parseBuildId("/src/main.tsx")).toBe("dev");
    expect(parseBuildId("")).toBe("dev");
    expect(parseBuildId(undefined)).toBe("dev");
  });
});

describe("parseStyleId", () => {
  it("liest den Hash aus dem Stylesheet-Link", () => {
    expect(parseStyleId("/assets/index-B8qXTADf.css")).toBe("B8qXTADf");
    expect(parseStyleId("https://app.example.com/assets/index-O-aA5Ari.css?v=1")).toBe("O-aA5Ari");
  });

  it("meldet dev ohne Stylesheet-Hash", () => {
    expect(parseStyleId("/src/styles.css")).toBe("dev");
    expect(parseStyleId("")).toBe("dev");
    expect(parseStyleId(undefined)).toBe("dev");
  });
});
