import { Link } from "react-router-dom";

/**
 * Standardseite eines Redirect-TAGs (`/info/<tagId>`).
 *
 * Sie zeigt die Kennung, erklaert die Weiterleitung und nennt fuenf typische
 * Ziele. Der Besitzer kann das Ziel im Account aendern; die Seite ist bewusst
 * oeffentlich und braucht keinen D1-Zugriff.
 */
export interface TagInfoPageProps {
  tagId: string;
}

const EXAMPLES = [
  { title: "Homepage", text: "Startseite deiner Firma, deines Ladens oder Vereins – alle Infos an einem Ort." },
  { title: "Speisekarte", text: "Tageskarte, Preisliste oder Aktion – ein Scan, immer aktuell." },
  { title: "Plakat oder Flyer", text: "Veranstaltung oder Kampagne – das Plakat bleibt, das Ziel wechselt." },
  { title: "Lost & Found", text: "Fundstueck melden: Kontakt, Rueckgabehinweis oder Fundbuero-Link." },
  { title: "Visitenkarte oder Profil", text: "Kontaktdaten, Social-Profil oder Terminbuchung – eine URL fuer alles." },
] as const;

export function TagInfoPage({ tagId }: TagInfoPageProps) {
  return (
    <main className="tag-page">
      <section className="status-page">
        <p className="eyebrow">Redirect-TAG</p>
        <h1>Dein TAG ist bereit.</h1>
        <p>
          Dieser TAG ist ein <strong>Redirect-TAG</strong>. Seine Kennung lautet <code>{tagId}</code>.
        </p>
        <p>
          Der Besitzer kann die Weiterleitung jederzeit im Account aendern – auf eine beliebige
          Webadresse. Bis dahin zeigt der Scan diese Seite.
        </p>
        <h2>Fuenf typische Ziele</h2>
        <ul className="info-examples">
          {EXAMPLES.map((example) => (
            <li key={example.title}>
              <strong>{example.title}</strong> – {example.text}
            </li>
          ))}
        </ul>
        <p className="intro-actions">
          <Link className="button button-primary" to={`/accounts/tags/${tagId}/settings`}>
            Im Account aendern
          </Link>
          <a className="button button-secondary" href="https://www.myqr24.com/">
            Mehr ueber myQR24
          </a>
        </p>
      </section>
    </main>
  );
}
