import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ACCOUNTS_HOME, AUTH_START } from "../routes";
import { AccountApiError, callbackUrl, exchangeCode } from "../session/accountApi";
import { matchPending, parseCallback } from "../session/pkce";
import { clearPending, readPending } from "../session/pending";
import { setSession } from "../session/session";

/**
 * Rückweg der Anmeldung (`/auth/callback?code=&state=`).
 *
 * Reihenfolge ist verbindlich: `state` gegen den gespeicherten Vorgang prüfen,
 * dann Code tauschen, dann Sitzung setzen, dann zurück an `returnTo`. Bei
 * jedem Fehler bleibt die Seite stehen (kein Redirect-Loop) und bietet
 * „Erneut anmelden" an.
 */

export type AuthCallbackPhase = "working" | "state_invalid" | "exchange_failed" | "done";

export function AuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const [phase, setPhase] = useState<AuthCallbackPhase>("working");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const callback = parseCallback(`?${params.toString()}`);
    const pending = readPending();
    const matched = matchPending(pending, callback);

    if (callback.error || !callback.code || !matched.ok) {
      clearPending();
      setPhase("state_invalid");
      return;
    }

    void (async () => {
      try {
        const session = await exchangeCode({
          code: callback.code as string,
          codeVerifier: matched.pending.verifier,
          redirectUri: callbackUrl(),
        });
        setSession(session);
        clearPending();
        setPhase("done");
        navigate(matched.pending.returnTo, { replace: true });
      } catch (error) {
        clearPending();
        if (error instanceof AccountApiError && error.code === "invalid_grant") {
          setPhase("exchange_failed");
          return;
        }
        setPhase("exchange_failed");
      }
    })();
  }, [navigate, params]);

  const retryPath = `${AUTH_START}?returnTo=${encodeURIComponent(ACCOUNTS_HOME)}`;

  return (
    <main className="status-page auth-page">
      <p className="eyebrow">Anmeldung</p>
      {phase === "working" && (
        <>
          <h1>Anmeldung wird abgeschlossen …</h1>
          <p>Der Einmal-Code wird geprüft und gegen eine Sitzung getauscht.</p>
        </>
      )}
      {phase === "state_invalid" && (
        <>
          <h1>Die Anmeldung ist abgelaufen.</h1>
          <p>
            Der Rückweg passt nicht zu diesem Browser-Tab. Bitte starte die Anmeldung erneut – ein
            alter oder fremder Link wird bewusst nicht akzeptiert.
          </p>
          <p className="intro-actions">
            <Link className="button button-primary" to={retryPath}>
              Erneut anmelden
            </Link>
          </p>
        </>
      )}
      {phase === "exchange_failed" && (
        <>
          <h1>Die Anmeldung konnte nicht abgeschlossen werden.</h1>
          <p>Der Code war ungültig oder bereits verwendet. Bitte melde dich erneut an.</p>
          <p className="intro-actions">
            <Link className="button button-primary" to={retryPath}>
              Erneut anmelden
            </Link>
          </p>
        </>
      )}
      {phase === "done" && (
        <>
          <h1>Anmeldung erfolgreich.</h1>
          <p>
            Du wirst weitergeleitet. Falls nicht, <Link to={ACCOUNTS_HOME}>geht es hier weiter</Link>.
          </p>
        </>
      )}
    </main>
  );
}
