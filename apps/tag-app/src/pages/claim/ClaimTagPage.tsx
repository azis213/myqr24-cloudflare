import { Link } from "react-router-dom";
import { sessionToken } from "../../session/session";

/**
 * Öffentliche Claim-Seite (Spezifikation § 5.6).
 *
 * Der Edge-Router leitet TAGs aus einer `claimable`-Range mit `?type=claimable`
 * hierher. Die Seite ist neutral, nennt den TAG nicht beim Namen und führt über
 * die Anmeldung in die Claim-Ausführung (`/accounts/tags/new?claim=…`).
 */
export interface ClaimTagPageProps {
  tagId: string;
}

export function ClaimTagPage({ tagId }: ClaimTagPageProps) {
  const claimTarget = `/accounts/tags/new?claim=${encodeURIComponent(tagId)}`;
  const target = sessionToken() ? claimTarget : `/auth/start?returnTo=${encodeURIComponent(claimTarget)}`;

  return (
    <main className="tag-page">
      <section className="status-page">
        <p className="eyebrow">Noch nicht zugeordnet</p>
        <h1>Dieses TAG ist noch frei.</h1>
        <p>
          Du kannst es mit der Claim-PIN übernehmen. Dafür brauchst du ein myQR24-Konto – die
          Übernahme selbst dauert nur einen Moment.
        </p>
        <Link className="button button-primary" to={target}>
          TAG übernehmen
        </Link>
        <p className="hint">Die Claim-PIN steht auf der Karte oder der Verpackung.</p>
      </section>
    </main>
  );
}
