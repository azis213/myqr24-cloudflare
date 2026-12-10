import { describe, expect, it } from "vitest";

import { signSessionToken, verifySessionToken } from "../src/security/session-token";

const SECRET = "session-signing-secret-for-tests-0001";
const OTHER = "session-signing-secret-for-tests-0002";

function claimsOf(token) {
  const [, payload] = token.split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

describe("Session-Token (ACC-TC-TOKEN)", () => {
  it("signiert und verifiziert inklusive Rollen (TOKEN-001)", async () => {
    const { token, claims } = await signSessionToken(
      {
        sub: "acc-1",
        email: "anna@example.com",
        region: "eu",
        roles: ["support", "owner"],
        ttlSeconds: 600,
      },
      SECRET,
    );

    /* Rollen werden sortiert und dedupliziert ausgegeben (8.2.1). */
    expect(claims.roles).toEqual(["owner", "support"]);
    expect(claimsOf(token).roles).toEqual(["owner", "support"]);

    const result = await verifySessionToken(token, SECRET);
    expect(result.valid).toBe(true);
    expect(result.claims.sub).toBe("acc-1");
    expect(result.claims.roles).toEqual(["owner", "support"]);
  });

  it("meldet abgelaufene Tokens (TOKEN-002)", async () => {
    const now = Math.floor(Date.now() / 1000);
    const { token } = await signSessionToken(
      { sub: "acc-1", email: "a@example.com", region: "eu", roles: [], ttlSeconds: 60, now },
      SECRET,
    );

    const result = await verifySessionToken(token, SECRET, { now: now + 61 });
    expect(result).toEqual({ valid: false, reason: "expired" });
  });

  it("meldet Tokens aus der Zukunft (TOKEN-003)", async () => {
    const now = Math.floor(Date.now() / 1000);
    const { token } = await signSessionToken(
      { sub: "acc-1", email: "a@example.com", region: "eu", roles: [], ttlSeconds: 600, now: now + 300 },
      SECRET,
    );

    const result = await verifySessionToken(token, SECRET, { now });
    expect(result).toEqual({ valid: false, reason: "not_yet_valid" });
  });

  it("erkennt manipulierte Payloads (TOKEN-004)", async () => {
    const { token } = await signSessionToken(
      { sub: "acc-1", email: "a@example.com", region: "eu", roles: [], ttlSeconds: 600 },
      SECRET,
    );

    const [version, , signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        sub: "admin",
        email: "a@example.com",
        region: "eu",
        roles: ["owner"],
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 600,
        jti: "x",
      }),
    ).toString("base64url");

    const result = await verifySessionToken(`${version}.${forged}.${signature}`, SECRET);
    expect(result).toEqual({ valid: false, reason: "bad_signature" });
  });

  it("akzeptiert das Vorgänger-Secret nur beim Verifizieren (TOKEN-005)", async () => {
    const { token } = await signSessionToken(
      { sub: "acc-1", email: "a@example.com", region: "eu", roles: [], ttlSeconds: 600 },
      OTHER,
    );

    expect(await verifySessionToken(token, SECRET)).toEqual({
      valid: false,
      reason: "bad_signature",
    });
    expect((await verifySessionToken(token, SECRET, { previousSecret: OTHER })).valid).toBe(true);
  });

  it("lehnt fremde Versionen und Müll ab (TOKEN-006)", async () => {
    expect(await verifySessionToken("v2.abc.def", SECRET)).toEqual({
      valid: false,
      reason: "wrong_version",
    });
    expect(await verifySessionToken("kein-token", SECRET)).toEqual({
      valid: false,
      reason: "malformed",
    });
    expect(await verifySessionToken("v1.!!!.sig", SECRET)).toEqual({
      valid: false,
      reason: "malformed",
    });
    expect(await verifySessionToken(`v1.${Buffer.from("{}").toString("base64url")}.sig`, SECRET)).toEqual(
      { valid: false, reason: "malformed" },
    );
  });

  it("lehnt überlange Tokens ab (TOKEN-007)", async () => {
    const result = await verifySessionToken(`v1.${"a".repeat(5000)}.sig`, SECRET);
    expect(result).toEqual({ valid: false, reason: "malformed" });
  });

  it("verlangt den roles-Claim (ROLE-003)", async () => {
    const payload = Buffer.from(
      JSON.stringify({
        sub: "acc-1",
        email: "a@example.com",
        region: "eu",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 600,
        jti: "x",
      }),
    ).toString("base64url");

    const result = await verifySessionToken(`v1.${payload}.sig`, SECRET);
    expect(result).toEqual({ valid: false, reason: "malformed" });
  });
});
