import { describe, expect, it } from "vitest";
import {
  DEFAULT_RETURN_TO,
  base64Url,
  buildAuthorizeUrl,
  challengeFor,
  createState,
  createVerifier,
  isPendingFresh,
  matchPending,
  parseCallback,
  sanitizeReturnTo,
  type PendingAuthorization,
} from "./pkce";

const pending = (overrides: Partial<PendingAuthorization> = {}): PendingAuthorization => ({
  verifier: "v".repeat(43),
  state: "state-abc",
  returnTo: "/accounts/tags",
  createdAt: Date.now(),
  ...overrides,
});

describe("pkce", () => {
  it("kodiert Base64url ohne Padding", () => {
    expect(base64Url(new Uint8Array([251, 255, 191]))).toBe("-_-_");
    expect(base64Url(new Uint8Array([]))).toBe("");
  });

  it("erzeugt Verifier und State im erlaubten Zeichenraum", () => {
    const verifier = createVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const state = createState();
    expect(state).toHaveLength(22);
    expect(state).toMatch(/^[A-Za-z0-9_-]+$/);

    // Zwei Aufrufe dürfen nie denselben Wert liefern.
    expect(createVerifier()).not.toBe(verifier);
  });

  it("berechnet die S256-Challenge wie im RFC-7636-Beispiel", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    await expect(challengeFor(verifier)).resolves.toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("lässt nur erlaubte Rücksprungziele zu", () => {
    expect(sanitizeReturnTo("/accounts/tags")).toBe("/accounts/tags");
    expect(sanitizeReturnTo("/accounts/tags/new?art=event")).toBe("/accounts/tags/new?art=event");
    expect(sanitizeReturnTo("/tarife")).toBe("/tarife");
    expect(sanitizeReturnTo("/accounts/payments")).toBe("/accounts/payments");
    expect(sanitizeReturnTo("/scanlist")).toBe("/scanlist");
    expect(sanitizeReturnTo("/scanlist?sort=scanned")).toBe("/scanlist?sort=scanned");
    expect(sanitizeReturnTo("/accounts/collections/scans")).toBe("/accounts/collections/scans");
    expect(sanitizeReturnTo("/accounts/collections/scans/new")).toBe("/accounts/collections/scans/new");
    expect(sanitizeReturnTo("/scanner")).toBe("/scanner");
    expect(sanitizeReturnTo("/scanner?cb=1")).toBe("/scanner?cb=1");
    // Alte Pfade ohne Route fallen auf das Standardziel zurück.
    expect(sanitizeReturnTo("/account/scans")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/tags")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/tags/new")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/einstellungen")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/benachrichtigungen")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/zahlungen")).toBe(DEFAULT_RETURN_TO);

    // Offene Weiterleitung und fremde Pfade fallen auf den Standard zurück.
    expect(sanitizeReturnTo("https://evil.example/tags")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("//evil.example/tags")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("javascript:alert(1)")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/tag/4f7k2m")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("/tagsx")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("\\tags")).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo(`/accounts/tags/${"a".repeat(600)}`)).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo(null)).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo("")).toBe(DEFAULT_RETURN_TO);
  });

  it("baut die Anmelde-URL mit PKCE-Parametern", () => {
    const url = new URL(
      buildAuthorizeUrl({
        accountUrl: "https://account-staging.myqr24.com/",
        callbackUrl: "https://app-staging.myqr24.com/auth/callback",
        state: "abc",
        codeChallenge: "xyz",
        lang: "de",
      }),
    );

    expect(url.origin + url.pathname).toBe("https://account-staging.myqr24.com/login");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app-staging.myqr24.com/auth/callback");
    expect(url.searchParams.get("state")).toBe("abc");
    expect(url.searchParams.get("code_challenge")).toBe("xyz");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("lang")).toBe("de");
  });

  it("liest den Rückweg und erkennt Fehler", () => {
    expect(parseCallback("?code=one&state=two")).toEqual({ code: "one", state: "two" });
    expect(parseCallback("code=one&state=two")).toEqual({ code: "one", state: "two" });
    expect(parseCallback("?error=access_denied")).toEqual({ error: "access_denied" });
    expect(parseCallback("?code=one")).toEqual({});
    expect(parseCallback("")).toEqual({});
  });

  it("akzeptiert nur passenden, frischen State", () => {
    const now = 1_000_000;
    const stored = pending({ createdAt: now });

    expect(matchPending(stored, { code: "c", state: "state-abc" }, now)).toEqual({ ok: true, pending: stored });
    expect(matchPending(stored, { code: "c", state: "other" }, now)).toEqual({ ok: false, reason: "state" });
    expect(matchPending(null, { code: "c", state: "state-abc" }, now)).toEqual({ ok: false, reason: "missing" });
    expect(matchPending(stored, { code: "c", state: "state-abc" }, now + 11 * 60 * 1000)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(isPendingFresh(stored, now + 9 * 60 * 1000)).toBe(true);
  });
});
