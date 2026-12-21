import { describe, expect, it } from "vitest";
import { SIGN_OUT_STATE, isSignOutRequest } from "./signOut";

describe("signOut", () => {
  it("erkennt die Abmelde-Absicht im Router-State", () => {
    expect(isSignOutRequest(SIGN_OUT_STATE)).toBe(true);
    expect(isSignOutRequest({ signOut: true })).toBe(true);
  });

  it("ignoriert fremde, fehlende oder falsche Zustände", () => {
    expect(isSignOutRequest(null)).toBe(false);
    expect(isSignOutRequest(undefined)).toBe(false);
    expect(isSignOutRequest({})).toBe(false);
    expect(isSignOutRequest({ signOut: false })).toBe(false);
    expect(isSignOutRequest({ signOut: "true" })).toBe(false);
    expect(isSignOutRequest("signOut")).toBe(false);
    expect(isSignOutRequest([])).toBe(false);
  });
});
