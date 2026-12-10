import { describe, expect, it } from "vitest";

import {
  PASSWORD_HASH_ITERATIONS,
  burnPasswordTime,
  hashPassword,
  verifyPassword,
} from "../src/security/password";

describe("Passwort-Hashing (ACC-TC-PWD)", () => {
  it("erzeugt pbkdf2-sha256 mit Iterationen, Digest und 16-Byte-Salt", async () => {
    const { hash, salt } = await hashPassword("ein sehr langes passwort");

    expect(hash.startsWith("pbkdf2-sha256$")).toBe(true);
    expect(hash.split("$")[1]).toBe(String(PASSWORD_HASH_ITERATIONS));
    /* 16 Byte base64url ohne Padding = 22 Zeichen. */
    expect(salt).toHaveLength(22);
    expect(salt).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("verifiziert das richtige Passwort und lehnt ein falsches ab (PWD-001/002)", async () => {
    const { hash, salt } = await hashPassword("ein sehr langes passwort");

    expect(await verifyPassword("ein sehr langes passwort", hash, salt)).toBe(true);
    expect(await verifyPassword("ein sehr langes passwort!", hash, salt)).toBe(false);
  });

  it("lehnt unplausible Iterationen und fremde Formate ab (PWD-003)", async () => {
    const { hash, salt } = await hashPassword("ein sehr langes passwort");
    const [, digest] = [hash.split("$")[0], hash.split("$")[2]];

    expect(await verifyPassword("ein sehr langes passwort", `pbkdf2-sha256$1$${digest}`, salt)).toBe(
      false,
    );
    expect(
      await verifyPassword("ein sehr langes passwort", `pbkdf2-sha256$9999999$${digest}`, salt),
    ).toBe(false);
    expect(await verifyPassword("ein sehr langes passwort", "argon2id$1$x$y", salt)).toBe(false);
    expect(await verifyPassword("ein sehr langes passwort", "unusable", salt)).toBe(false);
  });

  it("erzeugt für dasselbe Passwort unterschiedliche Hashes (PWD-004)", async () => {
    const first = await hashPassword("ein sehr langes passwort");
    const second = await hashPassword("ein sehr langes passwort");

    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(await verifyPassword("ein sehr langes passwort", second.hash, second.salt)).toBe(true);
  });

  it("verbrennt Rechenzeit ohne Fehler zu werfen", async () => {
    await expect(burnPasswordTime("beliebig")).resolves.toBeUndefined();
  });
});
