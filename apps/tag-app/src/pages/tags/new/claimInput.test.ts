import { describe, expect, it } from "vitest";
import { normalizePin, normalizeTagId, validateClaimInput } from "./claimInput";

describe("claimInput", () => {
  it("normalisiert Kennung und PIN", () => {
    expect(normalizeTagId("  56CVUS01P4 ")).toBe("56cvus01p4");
    expect(normalizePin("1234 5678")).toBe("12345678");
    expect(normalizePin("12a3-b4")).toBe("1234");
  });

  it("akzeptiert 6-, 8- und 10-stellige Kennungen", () => {
    for (const id of ["rsq45q", "abcdefgh", "56cvus01p4"]) {
      expect(validateClaimInput({ tagId: id, pin: "12345678", variant: "claim" })).toEqual({});
    }
  });

  it("weist falsche Kennungen und fehlende PIN ab", () => {
    expect(validateClaimInput({ tagId: "abc", pin: "12345678", variant: "claim" }).tagId).toBeTruthy();
    expect(validateClaimInput({ tagId: "56cvus01p4", pin: "", variant: "claim" }).pin).toBeTruthy();
  });

  it("erlaubt bei der Kennung keine leere PIN mehr", () => {
    // Nur TAGs mit Claim-PIN sind übernehmbar – in beiden Einstiegen.
    expect(validateClaimInput({ tagId: "56cvus01p4", pin: "", variant: "id" }).pin).toBeTruthy();
    expect(validateClaimInput({ tagId: "56cvus01p4", pin: "12345678", variant: "id" })).toEqual({});
  });

  it("begrenzt die PIN auf 4 bis 20 Ziffern", () => {
    expect(validateClaimInput({ tagId: "56cvus01p4", pin: "123", variant: "claim" }).pin).toBeTruthy();
    expect(validateClaimInput({ tagId: "56cvus01p4", pin: "1".repeat(21), variant: "claim" }).pin).toBeTruthy();
  });
});
