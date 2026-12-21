import { Link, useLocation } from "react-router-dom";
import { ACCOUNTS_HOME, HOME } from "../routes";
import { startPathFor } from "./RequireSession";
import { useSession } from "../session/useSession";

/**
 * Öffentliche Kopfzeile (Startseite, Testfälle, Scanlist, Scanner, TAG-Ansicht).
 *
 * `Meine Tags` führt in die Verwaltung; ohne Sitzung übernimmt die
 * `/accounts`-Guard-Route die Anmeldung mit `returnTo`. In der TAG-Ansicht
 * (`/tag/{tagId}`) bleibt der Einstieg ausgeblendet: Beim Scan soll keine
 * Verwaltungsnavigation erscheinen (E-01). Die E-Mail ist bewusst nur Text –
 * die Aktion hängt am Button.
 */
export function PublicHeader() {
  const location = useLocation();
  const { status, session, signOut } = useSession();
  const authenticated = status === "authenticated";
  const inTagView = location.pathname.startsWith("/tag/");

  return (
    <header className="app-header">
      <Link className="brand" to={HOME} aria-label="myQR24 Startseite">
        <img className="brand-mark" src="/qr-icon-192.png" width={32} height={32} alt="" />
        <span>
          my<span className="brand-accent">QR24</span>
        </span>
      </Link>
      <nav className="app-nav" aria-label="Hauptnavigation">
        <Link className="app-nav-link" to="/scanlist">Scanlist</Link>
        {!inTagView && (
          <Link className="app-nav-link" to={ACCOUNTS_HOME}>Meine Tags</Link>
        )}
        {authenticated ? (
          <>
            <span className="app-nav-user" title={session?.email ?? "Konto"}>
              {session?.email ?? "Konto"}
            </span>
            <button className="app-nav-button" onClick={() => void signOut()} type="button">
              Abmelden
            </button>
          </>
        ) : (
          <Link className="app-nav-link" to={startPathFor(location)}>Anmelden</Link>
        )}
        <span className="environment-label">Staging · TAG-App</span>
      </nav>
    </header>
  );
}
