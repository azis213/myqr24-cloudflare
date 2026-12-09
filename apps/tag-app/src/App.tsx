import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, NavLink, Route, Routes, useParams } from "react-router-dom";
import { InstallStatus } from "./components/InstallStatus";
import { TagStatusPanel, type StatusRequest } from "./components/TagStatusPanel";
import { scanRequiredHint } from "./data/testTags";
import { HomePage } from "./pages/HomePage";
import { TestsPage } from "./pages/TestsPage";
import { useInstallPrompt } from "./pwa/install";
import { TagContentRenderer } from "./rendering/TagContentRenderer";
import { summarizeRenderDocument } from "./rendering/document";
import type { TagRenderDocument } from "./rendering/types";
import { getPublicTagView } from "./services/publicTagViewService";
import {
  authorizePublic,
  bootstrapFromLocation,
  clearBootstrapParameters,
  verifyPin,
  type TagBootstrap,
} from "./services/tagAccessService";
import { documentFromPublicTagView, loadTagRenderDocument, usesFixtureData } from "./services/tagContentView";

type AccessMode = "offen" | "public" | "pin";

const UNAVAILABLE = "Diese TAG-Ansicht ist derzeit nicht verfügbar.";

function AppHeader() {
  return (
    <header className="app-header">
      <Link className="brand" to="/" aria-label="myQR24 Startseite">
        <span className="brand-mark" aria-hidden="true">
          QR
        </span>
        <span>myQR24</span>
      </Link>
      <nav className="app-nav" aria-label="Hauptnavigation">
        <NavLink className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")} to="/tests">
          Tests
        </NavLink>
        <span className="environment-label">Staging · TAG-App</span>
      </nav>
    </header>
  );
}

function TagPage() {
  const { tagId = "" } = useParams();
  const normalizedId = tagId.toLowerCase();
  const fixture = usesFixtureData();

  const [bootstrap, setBootstrap] = useState<TagBootstrap | null>(() => bootstrapFromLocation(normalizedId));
  const [document, setDocument] = useState<TagRenderDocument>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [pinRequired, setPinRequired] = useState(false);
  const [pin, setPin] = useState("");
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [accessMode, setAccessMode] = useState<AccessMode>("offen");
  const [requests, setRequests] = useState<StatusRequest[]>([]);

  const record = useCallback((request: StatusRequest) => {
    setRequests((previous) => [...previous, request]);
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(undefined);
    setDocument(undefined);
    setPinRequired(false);
    setPin("");
    setAccessMode("offen");
    setRequests([]);

    const scan = bootstrapFromLocation(normalizedId);
    setBootstrap(scan);

    if (fixture) {
      getPublicTagView(normalizedId)
        .then((view) => {
          if (!current) return;
          setDocument(documentFromPublicTagView(view, normalizedId));
          setAccessMode("public");
        })
        .catch(() => current && setError(UNAVAILABLE))
        .finally(() => current && setLoading(false));
      return () => {
        current = false;
      };
    }

    if (!scan) {
      setError(UNAVAILABLE);
      setLoading(false);
      return () => {
        current = false;
      };
    }

    if (scan.mode === "closed" || scan.mode === "login_required") {
      record({ label: "Signatur-Modus", method: "GET", url: window.location.pathname, status: scan.mode });
      setError(scan.mode === "closed" ? "Dieses TAG ist deaktiviert." : "Dieses TAG verlangt eine Anmeldung; die App bietet bewusst nur den TAG-PIN an.");
      setLoading(false);
      return () => {
        current = false;
      };
    }

    if (scan.mode === "pin_required") {
      setPinRequired(true);
      setLoading(false);
      return () => {
        current = false;
      };
    }

    const accessUrl = `/api/v1/tags/${encodeURIComponent(normalizedId)}/access/public`;
    const contentUrl = `/api/v1/tags/${encodeURIComponent(normalizedId)}/content?elements=true&items=true`;

    void (async () => {
      try {
        try {
          await authorizePublic(normalizedId, scan);
          record({ label: "Öffentlicher Zugang", method: "POST", url: accessUrl, status: "200" });
        } catch (reason) {
          record({ label: "Öffentlicher Zugang", method: "POST", url: accessUrl, status: "fehlgeschlagen" });
          throw reason;
        }

        try {
          const loaded = await loadTagRenderDocument(normalizedId);
          record({ label: "TAG-Inhalt", method: "GET", url: contentUrl, status: "200" });
          if (!current) return;
          setDocument(loaded);
          setAccessMode("public");
          clearBootstrapParameters();
        } catch (reason) {
          record({ label: "TAG-Inhalt", method: "GET", url: contentUrl, status: "fehlgeschlagen" });
          throw reason;
        }
      } catch {
        if (current) setError(UNAVAILABLE);
      } finally {
        if (current) setLoading(false);
      }
    })();

    return () => {
      current = false;
    };
  }, [normalizedId, fixture, record]);

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = pin.trim();
    if (!bootstrap || !value) return;
    setPinSubmitting(true);
    setError(undefined);

    try {
      await verifyPin(normalizedId, value, bootstrap);
      record({ label: "PIN-Prüfung", method: "POST", url: "/api/verify-pin", status: "200" });
      const loaded = await loadTagRenderDocument(normalizedId);
      record({ label: "TAG-Inhalt", method: "GET", url: `/api/v1/tags/${encodeURIComponent(normalizedId)}/content?elements=true&items=true`, status: "200" });
      setDocument(loaded);
      setAccessMode("pin");
      setPinRequired(false);
      setPin("");
      clearBootstrapParameters();
    } catch {
      record({ label: "PIN-Prüfung", method: "POST", url: "/api/verify-pin", status: "fehlgeschlagen" });
      setError("Der Zugangscode ist ungültig, gesperrt oder das TAG nicht verfügbar.");
    } finally {
      setPinSubmitting(false);
    }
  }

  const summary = document ? summarizeRenderDocument(document) : undefined;
  const statusPanel = (
    <TagStatusPanel
      accessMode={accessMode}
      bootstrap={bootstrap}
      document={document}
      fixture={fixture}
      requests={requests}
      summary={summary}
      tagId={normalizedId}
    />
  );

  if (loading) {
    return <main className="status-page">TAG-Ansicht wird geladen …</main>;
  }

  if (pinRequired && !document) {
    return (
      <main className="tag-page">
        <section className="status-page pin-panel">
          <p className="eyebrow">Geschütztes TAG</p>
          <h1>Zugangscode erforderlich</h1>
          <p>Der Inhalt wird erst nach serverseitiger Prüfung des TAG-PIN geladen. Ein Login ist nicht erforderlich.</p>
          <form onSubmit={submitPin}>
            <label htmlFor="tag-pin">Zugangscode</label>
            <input
              autoComplete="one-time-code"
              id="tag-pin"
              inputMode="numeric"
              onChange={(event) => setPin(event.target.value)}
              type="password"
              value={pin}
            />
            <button className="button button-primary" disabled={pinSubmitting} type="submit">
              {pinSubmitting ? "Prüfung läuft …" : "Freischalten"}
            </button>
          </form>
          {error && <p className="error-text" role="alert">{error}</p>}
        </section>
        {statusPanel}
      </main>
    );
  }

  if (!document) {
    return (
      <main className="tag-page">
        <section className="status-page">
          <p className="eyebrow">TAG nicht verfügbar</p>
          <h1>Diese Ansicht kann nicht geladen werden.</h1>
          <p>{error ?? UNAVAILABLE}</p>
          <p className="hint">{scanRequiredHint()}</p>
          <Link className="button button-primary" to="/tests">
            Zu den Testfällen
          </Link>
        </section>
        {statusPanel}
      </main>
    );
  }

  return <TagContentRenderer document={document} statusSlot={statusPanel} />;
}

export function App() {
  // Der Installationszustand wird genau einmal beobachtet: Zwei Hook-Instanzen
  // wuerden `beforeinstallprompt` doppelt abfangen, und dieses Ereignis ist nur
  // einmal verwendbar. Startseite und Footer teilen sich deshalb denselben
  // Controller.
  const install = useInstallPrompt();

  return (
    <div className="app-shell">
      <AppHeader />
      <Routes>
        <Route path="/" element={<HomePage install={install} />} />
        <Route path="/tests" element={<TestsPage />} />
        <Route path="/tag/:tagId" element={<TagPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="app-footer">
        <span>myQR24 Staging</span>
        <span>Öffentliche TAG-Ansicht</span>
        <InstallStatus
          onInstall={() => void install.install()}
          platform={install.platform}
          state={install.state}
        />
      </footer>
    </div>
  );
}