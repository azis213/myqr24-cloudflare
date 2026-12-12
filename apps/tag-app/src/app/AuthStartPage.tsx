import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { accountBaseUrl, appOrigin, callbackUrl } from "../session/accountApi";
import { buildAuthorizeUrl, challengeFor, createState, createVerifier, sanitizeReturnTo } from "../session/pkce";
import { writePending } from "../session/pending";

/**
 * Start der Anmeldung (Spezifikation §3.4).
 *
 * Die Seite ist ein Zwischenschritt: Sie erzeugt Verifier, `state` und die
 * S256-Challenge, legt sie im `sessionStorage` ab und schickt den Browser zur
 * account-app. Der Umweg ist nötig, weil die Challenge asynchron entsteht –
 * ein reiner Link könnte sie nicht mitgeben.
 */

export type AuthStartPhase = "preparing" | "failed";

export function AuthStartPage() {
  const [params] = useSearchParams();
  const [phase, setPhase] = useState<AuthStartPhase>("preparing");
  const started = useRef(false);
  const returnTo = sanitizeReturnTo(params.get("returnTo"));

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    void (async () => {
      try {
        const verifier = createVerifier();
        const state = createState();
        const codeChallenge = await challengeFor(verifier);
        const redirectUri = callbackUrl();
        if (!redirectUri || redirectUri === "/auth/callback") {
          // Ohne Origin (kein Browser) ist keine gültige Rückleitung möglich.
          setPhase("failed");
          return;
        }
        writePending({ verifier, state, returnTo, createdAt: Date.now() });
        window.location.replace(
          buildAuthorizeUrl({ accountUrl: accountBaseUrl(), callbackUrl: redirectUri, state, codeChallenge, lang: "de" }),
        );
      } catch {
        setPhase("failed");
      }
    })();
  }, [returnTo]);

  return (
    <main className="status-page auth-page">
      <p className="eyebrow">Anmeldung</p>
      {phase === "preparing" ? (
        <>
          <h1>Weiterleitung zur Anmeldung …</h1>
          <p>Du wirst zur Anmeldung von myQR24 weitergeleitet und kommst danach hierher zurück.</p>
        </>
      ) : (
        <>
          <h1>Die Anmeldung konnte nicht gestartet werden.</h1>
          <p>Der Browser hat die Anmeldung blockiert oder keinen Speicher für den Rückweg bereitgestellt.</p>
          <p className="intro-actions">
            <Link className="button button-secondary" to="/">
              Zurück zur Startseite
            </Link>
          </p>
        </>
      )}
      <noscript>
        <p>
          Für die Anmeldung wird JavaScript benötigt. Ohne JavaScript funktioniert die öffentliche
          TAG-Ansicht weiterhin.
        </p>
      </noscript>
    </main>
  );
}

/** Für Tests und Diagnose: Origin der aktuellen Seite (leer ohne Browser). */
export function currentOrigin(): string {
  return appOrigin();
}
