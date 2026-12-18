import { Link, useNavigate } from "react-router-dom";
import { useSession } from "../../session/useSession";
import { signOutToHome } from "../../session/signOut";

/**
 * Konto-Einstellungen (Umsetzungsplan T8).
 *
 * Zeigt, was die Sitzung wirklich hergibt: E-Mail, Region und ein Abmelden,
 * das die IdP-Sitzung mit beendet. Keine Eingabefelder, die nichts ändern.
 */
export function SettingsPage() {
  const { status, session, signOut } = useSession();
  const navigate = useNavigate();

  return (
    <section className="admin-page">
      <p className="eyebrow">Einstellungen</p>
      <h1>Konto</h1>

      {status === "authenticated" && session ? (
        <dl className="settings-list">
          <div>
            <dt>E-Mail</dt>
            <dd>{session.email ?? "–"}</dd>
          </div>
          <div>
            <dt>Region</dt>
            <dd>{session.region === "world" ? "Global" : "Europa"}</dd>
          </div>
          <div>
            <dt>Sitzung</dt>
            <dd>{session.expiresAt ? `bis ${new Date(session.expiresAt).toLocaleString("de-DE")}` : "aktiv"}</dd>
          </div>
        </dl>
      ) : (
        <p>Du bist nicht angemeldet.</p>
      )}

      <p className="admin-note">
        Die Region wird bei der Registrierung festgelegt und ist nicht änderbar. Konto, Passwort und
        E-Mail-Verwaltung liegen in der account-app.
      </p>

      <div className="detail-actions">
        <button
          className="button button-secondary"
          onClick={() => void signOutToHome(signOut, () => navigate("/", { replace: true }))}
          type="button"
        >
          Abmelden
        </button>
        <Link className="button button-secondary" to="/scanner">
          Scanner-Optionen (dieses Gerät)
        </Link>
        <Link className="button button-secondary" to="/accounts/messages">
          Benachrichtigungen
        </Link>
      </div>
    </section>
  );
}
