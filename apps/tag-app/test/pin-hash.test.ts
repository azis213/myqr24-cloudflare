import { describe, expect, it } from "vitest";
import { PIN_HASH_ALGORITHM, PIN_HASH_ITERATIONS, hashPin, verifyPinHash } from "../workers/pin-hash";

const PEPPER = "test-pin-pepper";
const TAG = "ab12cd";

describe("PIN hashing (PBKDF2 via Web Crypto)", () => {
  it("hashes and verifies a PIN with the documented format", async () => {
    const encoded = await hashPin(TAG, "246813", PEPPER);
    const [algorithm, iterations, salt, hash] = encoded.split("$");

    expect(algorithm).toBe(PIN_HASH_ALGORITHM);
    expect(Number(iterations)).toBe(PIN_HASH_ITERATIONS);
    expect(salt.length).toBeGreaterThan(10);
    expect(hash.length).toBeGreaterThan(10);

    await expect(verifyPinHash(TAG, "246813", PEPPER, encoded)).resolves.toBe(true);
    await expect(verifyPinHash(TAG, "246814", PEPPER, encoded)).resolves.toBe(false);
  });

  it("binds the hash to TAG and pepper", async () => {
    const encoded = await hashPin(TAG, "246813", PEPPER);

    await expect(verifyPinHash("cd34ef", "246813", PEPPER, encoded)).resolves.toBe(false);
    await expect(verifyPinHash(TAG, "246813", "anderer-pepper", encoded)).resolves.toBe(false);
  });

  it("uses a fresh salt per hash", async () => {
    const first = await hashPin(TAG, "246813", PEPPER);
    const second = await hashPin(TAG, "246813", PEPPER);

    expect(first).not.toBe(second);
    await expect(verifyPinHash(TAG, "246813", PEPPER, first)).resolves.toBe(true);
    await expect(verifyPinHash(TAG, "246813", PEPPER, second)).resolves.toBe(true);
  });

  it("fails closed on malformed or implausible hashes", async () => {
    for (const broken of ["", "argon2id$v=19$m=8192,t=1,p=1$abc$def", "pbkdf2-sha256$100000$missing", "pbkdf2-sha256$999$c2FsdA$aGFzaA", "pbkdf2-sha256$100000$$aGFzaA", "pbkdf2-sha256$100000$c2FsdA$$$"]) {
      await expect(verifyPinHash(TAG, "246813", PEPPER, broken)).resolves.toBe(false);
    }
  });

  it("records a timing sample for the configured iteration count", async () => {
    const startedAt = performance.now();
    await hashPin(TAG, "benchmark-only-pin", "benchmark-only-pepper");
    expect(performance.now() - startedAt).toBeGreaterThan(0);
  });
});