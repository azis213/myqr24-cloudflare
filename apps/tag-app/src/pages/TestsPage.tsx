import { Link } from "react-router-dom";
import { displayScanUrl, scanTagUrl } from "../config/scanOrigin";
import { scanRequiredHint, stagingTestTags } from "../data/testTags";

/**
 * Testseite: die Staging-Testfälle, erreichbar über `/tests`.
 *
 * Warum die Karten externe Links sind: Die Signatur (`mode`, `av`, `rv`,
 * `nonce`, `exp`, `sig`) stellt ausschließlich der Edge Router unter
 * `/t/<tagId>` aus — sie ist einmalig und an den Scan-Pfad gebunden. Ein Link
 * auf `/tag/<tagId>` würde die Signatur stillschweigend weglassen und
 * zuverlässig im Fehlerpfad der App landen. Deshalb zeigt jede Karte sichtbar
 * ihr Ziel, damit der Domainwechsel beim Klick keine Überraschung ist.
 */
export function TestsPage() {
  return (
    <main className="home-page tests-page">
      <section className="intro-panel">
        <p className="eyebrow">Staging · Testfälle</p>
        <h1>TAG-Ansicht über den Scan testen</h1>
        <p>
          Jeder Testfall startet auf der Scan-Domain. Der Edge Router prüft Range-Gate und Signatur und
          leitet mit signierter URL auf <code>/tag/&lt;tagId&gt;</code> zurück; erst dieser Bootstrap
          öffnet den Inhalt. Ein Klick auf eine Karte verlässt deshalb kurz diese Seite.
        </p>
        <p className="intro-actions">
          <Link className="button button-primary" to="/">
            Zur Startseite
          </Link>
        </p>
      </section>

      <section className="sample-section" aria-labelledby="staging-tags-heading">
        <div>
          <p className="eyebrow">Staging-Datenbank</p>
          <h2 id="staging-tags-heading">Testfälle</h2>
        </div>
        <div className="tag-list">
          {stagingTestTags.map((entry) => {
            const href = scanTagUrl(entry.tagId);
            return (
              <a className="tag-card" href={href} key={entry.tagId}>
                <span className="tag-card-id">{entry.tagId}</span>
                <strong>{entry.label}</strong>
                <span>{entry.protection === "pin_required" ? "PIN-geschützt" : "öffentlich"}</span>
                <small>{entry.expectation}</small>
                <span className="tag-card-url">
                  {displayScanUrl(href)}
                  <span className="tag-card-external" aria-hidden="true">
                    ↗
                  </span>
                </span>
              </a>
            );
          })}
        </div>
        <p className="hint">{scanRequiredHint()}</p>
      </section>
    </main>
  );
}
