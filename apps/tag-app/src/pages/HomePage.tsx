import { Link } from "react-router-dom";
import { InstallPrompt } from "../components/InstallPrompt";
import { publicTagViews } from "../mocks/publicTagViews";
import type { InstallController } from "../pwa/install";
import { presentationLabel } from "../rendering/TagRenderFrame";
import { usesFixtureData } from "../services/tagContentView";

export interface HomePageProps {
  /** Installationszustand aus `useInstallPrompt` (einmal in `App` befüllt). */
  install: InstallController;
  /**
   * Fixtures nur zeigen, wenn sie auch funktionieren. `usesFixtureData()` ist
   * im Testmodus immer `true`, deshalb ist der Wert injizierbar.
   */
  showFixtures?: boolean;
}

/**
 * Startseite der TAG-App.
 *
 * Die Staging-Testfälle liegen bewusst auf `/tests` und nicht hier: Sie
 * verlassen die App über die Scan-Domain, und das gehört auf eine eigene Seite
 * mit eigener Erklärung — nicht unter eine Einleitung, die die App selbst
 * beschreibt.
 */
export function HomePage({ install, showFixtures = usesFixtureData() }: HomePageProps) {
  return (
    <main className="home-page">
      <section className="intro-panel">
        <p className="eyebrow">Staging · TAG-App</p>
        <h1>TAG scannen</h1>
        <p>
          Lies einen QR-TAG direkt mit der Kamera dieses Geräts. Der Scan wird zuerst lokal gespeichert;
          erst danach öffnest du ihn. Der Edge Router leitet den Scan mit signierter Bootstrap-URL auf{" "}
          <code>/tag/&lt;tagId&gt;</code> um, diese App prüft die Signatur serverseitig und rendert das
          TAG-Panel. Geschützte TAGs öffnen sich ausschließlich mit dem PIN des TAGs.
        </p>
        <div className="scan-hero-actions">
          <Link className="button button-primary button-hero" to="/scanner">
            QR-TAG scannen
          </Link>
          <button
            className="button button-secondary"
            disabled
            title="Web NFC folgt in einer späteren Version."
            type="button"
          >
            NFC-TAG scannen <span className="scan-badge">bald</span>
          </button>
        </div>
        <p className="intro-actions">
          <Link className="button button-secondary" to="/tests">
            Testfälle öffnen
          </Link>
        </p>
      </section>

      <InstallPrompt
        onInstall={() => void install.install()}
        platform={install.platform}
        state={install.state}
      />

      {showFixtures && (
        <section className="sample-section" aria-labelledby="fixtures-heading">
          <div>
            <p className="eyebrow">Offline-Fixtures</p>
            <h2 id="fixtures-heading">Lokale Vorschau</h2>
          </div>
          <div className="tag-list">
            {Object.values(publicTagViews).map((view) => (
              <Link className="tag-card" key={view.tag.id} to={`/tag/${view.tag.id}`}>
                <span className="tag-card-id">{view.tag.id.toUpperCase()}</span>
                <strong>{view.tag.displayName}</strong>
                <span>{presentationLabel(view.tag.presentation)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="routing-note">
        <h2>Was passiert beim Scan?</h2>
        <ol>
          <li>Der Scan-Router löst TAG-ID, Range-Group und Feature auf.</li>
          <li>
            Er leitet mit <code>mode</code>, <code>av</code>, <code>rv</code>, <code>nonce</code>,{" "}
            <code>exp</code> und <code>sig</code> auf die App um.
          </li>
          <li>Die App prüft die Signatur und lädt den Inhalt über die Application API.</li>
          <li>
            Das Rendering-Modul lädt <code>/api/v1/tags/&lt;id&gt;/content?elements=true&amp;items=true</code>{" "}
            und rendert das Panel.
          </li>
        </ol>
        <p>Der Diagnosebereich unter dem Panel zeigt jeden dieser Schritte mit HTTP-Status.</p>
      </section>
    </main>
  );
}
