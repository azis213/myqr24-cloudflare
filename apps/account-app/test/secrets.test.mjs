import { describe, expect, it } from "vitest";

import {
  SECRET_BINDINGS,
  readSecretSlot,
  resolveEmailAccountPassword,
  resolveFrontendApiKey,
  resolveSessionSigningSecret,
  resolveSessionSigningSecretPrevious,
} from "../src/secrets";

describe("Secret-Auflösung (Binding-Name umgebungsunabhängig)", () => {
  it("nennt Binding-Namen ohne Umgebungssuffix", () => {
    for (const name of Object.values(SECRET_BINDINGS)) {
      expect(name.startsWith("ACCOUNT_")).toBe(true);
      expect(name).not.toMatch(/_S\d+$/);
      expect(name).not.toMatch(/_P\d+$/);
    }

    expect(SECRET_BINDINGS).toEqual({
      sessionSigning: "ACCOUNT_SESSION_SIGNING_SECRET",
      sessionSigningPrevious: "ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS",
      emailAccountPwd: "ACCOUNT_EMAIL_ACCOUNT_PWD",
      frontendApiKey: "ACCOUNT_FRONTEND_API_KEY",
    });
  });

  it("liest alle Slots über den Binding-Namen", async () => {
    const env = {
      ACCOUNT_SESSION_SIGNING_SECRET: "signing",
      ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS: "previous",
      ACCOUNT_FRONTEND_API_KEY: "key",
      ACCOUNT_EMAIL_ACCOUNT_PWD: "mail",
    };

    expect(await resolveSessionSigningSecret(env)).toBe("signing");
    expect(await resolveSessionSigningSecretPrevious(env)).toBe("previous");
    expect(await resolveFrontendApiKey(env)).toBe("key");
    expect(await resolveEmailAccountPassword(env)).toBe("mail");
  });

  it("unterstützt Secrets-Store-Bindings und cached den Wert", async () => {
    let reads = 0;

    const binding = {
      async get() {
        reads += 1;
        return "store-secret";
      },
    };

    const env = { ACCOUNT_EMAIL_ACCOUNT_PWD: binding };

    expect(await resolveEmailAccountPassword(env)).toBe("store-secret");
    expect(await resolveEmailAccountPassword(env)).toBe("store-secret");
    expect(reads).toBe(1);
  });

  it("behandelt fehlende, leere und werfende Bindings als nicht konfiguriert", async () => {
    const throwing = {
      async get() {
        throw new Error("boom");
      },
    };

    expect(await readSecretSlot({}, "sessionSigning")).toBe("");
    expect(await readSecretSlot({ ACCOUNT_SESSION_SIGNING_SECRET: "" }, "sessionSigning")).toBe("");
    expect(await readSecretSlot({ ACCOUNT_FRONTEND_API_KEY: throwing }, "frontendApiKey")).toBe("");
  });

  it("ignoriert Namen mit Umgebungssuffix und Alt-Namen", async () => {
    /* Nur die Store-Secret-Namen tragen `_S01`/`_P01` – lokale Schlüssel und
     * Bindings nicht. Beides darf hier nicht greifen. */
    const suffixed = {
      ACCOUNT_SESSION_SIGNING_SECRET_S01: "staging",
      ACCOUNT_FRONTEND_API_KEY_P01: "production",
      ACCOUNT_EMAIL_ACCOUNT_PWD_S01: "mail",
      SESSION_SIGNING_SECRET: "legacy",
      FRONTEND_API_KEY: "legacy",
      EMAIL_ACCOUNT_PWD: "legacy",
    };

    expect(await resolveSessionSigningSecret(suffixed)).toBe("");
    expect(await resolveFrontendApiKey(suffixed)).toBe("");
    expect(await resolveEmailAccountPassword(suffixed)).toBe("");
  });
});
