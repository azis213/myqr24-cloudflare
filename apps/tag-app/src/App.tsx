import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, Navigate, Outlet, Route, Routes, useParams, useSearchParams } from "react-router-dom";
import { AdminPage } from "./app/AdminPage";
import { AppShell } from "./app/AppShell";
import { AuthCallbackPage } from "./app/AuthCallbackPage";
import { AuthStartPage } from "./app/AuthStartPage";
import { PublicHeader } from "./app/PublicHeader";
import { SignOutOnHome } from "./app/SignOutOnHome";
import { RequireSession } from "./app/RequireSession";
import { InstallStatus } from "./components/InstallStatus";
import { TagStatusPanel, type StatusRequest } from "./components/TagStatusPanel";
import { scanRequiredHint } from "./data/testTags";
import { HomePage } from "./pages/HomePage";
import { TestsPage } from "./pages/TestsPage";
import { PlaceholderPage } from "./pages/admin/PlaceholderPage";
import { TagsPage } from "./pages/tags/TagsPage";
import { AddTagPage } from "./pages/tags/new/AddTagPage";
import { ClaimTagPage } from "./pages/claim/ClaimTagPage";
import { TagInfoPage } from "./pages/tag/TagInfoPage";
import { TagTextPage } from "./pages/tag/TagTextPage";
import { TagLayout } from "./pages/tags/detail/TagLayout";
import { TagOverviewRoute } from "./pages/tags/detail/TagOverview";
import { TagAccessPage } from "./pages/tags/detail/access/TagAccessPage";
import { TagOwnershipPage } from "./pages/tags/detail/ownership/TagOwnershipPage";
import { TagSettingsPage } from "./pages/tags/detail/settings/TagSettingsPage";
import { TagSectionPreviewPage } from "./pages/tags/detail/preview/TagSectionPreviewPage";
import { NotificationsPage } from "./pages/notifications/NotificationsPage";
import { PaymentsPage } from "./pages/payments/PaymentsPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { TariffsPage } from "./pages/tariffs/TariffsPage";
import { useInstallPrompt, type InstallController } from "./pwa/install";
import { ACCOUNTS_HOME } from "./routes";
import { TagContentRenderer } from "./rendering/TagContentRenderer";
import { summarizeRenderDocument } from "./rendering/document";
import type { TagRenderDocument } from "./rendering/types";
import { getPublicTagView } from "./services/publicTagViewService";
import {
  authorizePublic,
  bootstrapFromLocation,
  clearBootstrapParameters,
  reenterWithPin,
  verifyPin,
  type TagBootstrap,
  type TagSessionInfo,
} from "./services/tagAccessService";
import { ScanListPage } from "./pages/scanlist/ScanListPage";
import { ScansPage } from "./pages/scans/ScansPage";
import { AddScanPage } from "./pages/scans/AddScanPage";
import { getScan } from "./features/tagAccess/scanStore";
import { rememberScan } from "./features/tagAccess/rememberScan";
import { documentFromPublicTagView, loadTagRenderDocument, usesFixtureData } from "./services/tagContentView";

type AccessMode = "offen" | "public" | "pin";

const UNAVAILABLE = "Diese TAG-Ansicht ist derzeit nicht verfügbar.";

/**
 * Nur https oder same-origin-relative Ziele. `javascript:`, `data:` und
 * `//host` werden verworfen; die Navigation selbst ist gegen Testumgebungen
 * abgesichert.
 */
function resolveRedirectTarget(value: string): string | null {
  const candidate = value.trim();
  if (candidate.length === 0) return null;
  if (candidate.startsWith("/") && !candidate.startsWith("//")) return candidate;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Scanner als eigener Chunk: Kamera und Decoder laden erst beim Aufruf. */
const ScannerPage = lazy(() =>
  import("./pages/scanner/ScannerPage").then((module) => ({ default: module.ScannerPage })),
);

function TagPage() {
  const { tagId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const normalizedId = tagId.toLowerCase();
  const rangeType = searchParams.get("type");
  const fixture = usesFixtureData();

  const [bootstrap, setBootstrap] = useState<TagBootstrap | null>(() => bootstrapFromLocation(normalizedId));
  const [document, setDocument] = useState<TagRenderDocument>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [pinRequired, setPinRequired] = useState(false);
  const [pin, setPin] = useState("");
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [accessMode, setAccessMode] = useState<AccessMode>("offen");
  const [reentry, setReentry] = useState(false);
  const [claimable, setClaimable] = useState(false);
  const [demo, setDemo] = useState(false);
  const [requests, setRequests] = useState<StatusRequest[]>([]);

  const record = useCallback((request: StatusRequest) => {
    setRequests((previous) => [...previous, request]);
  }, []);

  useEffect(() => {
    if (!document) return;
    const { tagType, tagText } = document.view.tag;
    if (tagType !== "redirect" || !tagText) return;
    const target = resolveRedirectTarget(tagText);
    if (!target) return;
    try {
      window.location.replace(target);
    } catch {
      /* Navigation in Tests/Umgebungen ohne History blockiert */
    }
  }, [document]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(undefined);
    setDocument(undefined);
    setPinRequired(false);
    setPin("");
    setAccessMode("offen");
    setReentry(false);
    setClaimable(false);
    setDemo(false);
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
      // Kein Bootstrap: Der Inhalt wird mit dem vorhandenen Access-Cookie versucht
      // (Session gewinnt, kein erneuter PIN). Erst danach greift der Scanlist-Weg.
      void (async () => {
        const stored = await getScan(normalizedId).catch(() => undefined);
        try {
          const loaded = await loadTagRenderDocument(normalizedId);
          if (!current) return;
          setDocument(loaded);
          setAccessMode(stored?.mode === "public" ? "public" : "pin");
          setBootstrap(null);
          await rememberScan({
            info: {
              tagId: normalizedId,
              scope: stored?.mode === "public" ? "public" : "pin",
              expiresAt: stored?.sessionExpiresAt ?? "",
              ttlSeconds: 0,
            },
            document: loaded,
            mode: stored?.mode ?? "pin",
            scanStored: stored?.scanStored === true,
          });
        } catch {
          if (!current) return;
          if (stored?.mode === "pin" && stored.scanStored) {
            // PIN gewechselt oder Session abgelaufen: Reentry ohne neuen Scan.
            setReentry(true);
            setPinRequired(true);
          } else if (rangeType === "claimable") {
            // Der Edge-Router hat den TAG als claimbar markiert: öffentliche
            // Claim-Seite statt Fehlermeldung (Refinement E13, Spezifikation § 5.6).
            setClaimable(true);
          } else {
            setError(UNAVAILABLE);
          }
        } finally {
          if (current) setLoading(false);
        }
      })();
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
      // Eine gültige Session hat Vorrang: kein erneuter PIN, wenn das Access-Cookie
      // noch gilt (Rendering-Spez §2.3). Erst wenn das fehlschlägt, kommt die Maske.
      void (async () => {
        const stored = await getScan(normalizedId).catch(() => undefined);
        try {
          const loaded = await loadTagRenderDocument(normalizedId);
          if (!current) return;
          setDocument(loaded);
          setAccessMode("pin");
          clearBootstrapParameters();
          await rememberScan({
            info: {
              tagId: normalizedId,
              scope: "pin",
              expiresAt: stored?.sessionExpiresAt ?? "",
              ttlSeconds: 0,
            },
            document: loaded,
            mode: "pin",
            scanStored: stored?.scanStored === true,
          });
        } catch {
          if (current) setPinRequired(true);
        } finally {
          if (current) setLoading(false);
        }
      })();
      return () => {
        current = false;
      };
    }

    const accessUrl = `/api/v1/tags/${encodeURIComponent(normalizedId)}/access/public`;
    const contentUrl = `/api/v1/tags/${encodeURIComponent(normalizedId)}/content?elements=true&items=true`;

    void (async () => {
      let session: TagSessionInfo | undefined;
      try {
        try {
          session = await authorizePublic(normalizedId, scan);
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
          if (session) {
            await rememberScan({ info: session, document: loaded, mode: "public", scanStored: false });
          }
        } catch {
          record({ label: "TAG-Inhalt", method: "GET", url: contentUrl, status: "fehlgeschlagen" });
          // Frisch geclaimter/angelegter TAG ohne Inhalt: Redirect-Demo statt Fehler.
          if (current) setDemo(true);
          return;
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
  }, [normalizedId, fixture, record, rangeType]);

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = pin.trim();
    if (!value) return;
    if (!bootstrap && !reentry) return;
    setPinSubmitting(true);
    setError(undefined);

    try {
      const info = bootstrap
        ? await verifyPin(normalizedId, value, bootstrap)
        : await reenterWithPin(normalizedId, value);
      record({ label: "PIN-Prüfung", method: "POST", url: bootstrap ? "/api/verify-pin" : `/api/v1/tags/${encodeURIComponent(normalizedId)}/access/reauth`, status: "200" });
      const loaded = await loadTagRenderDocument(normalizedId);
      record({ label: "TAG-Inhalt", method: "GET", url: `/api/v1/tags/${encodeURIComponent(normalizedId)}/content?elements=true&items=true`, status: "200" });
      setDocument(loaded);
      setAccessMode("pin");
      setPinRequired(false);
      setReentry(false);
      setPin("");
      clearBootstrapParameters();
      await rememberScan({ info, document: loaded, mode: "pin", scanStored: true });
    } catch {
      record({ label: "PIN-Prüfung", method: "POST", url: bootstrap ? "/api/verify-pin" : `/api/v1/tags/${encodeURIComponent(normalizedId)}/access/reauth`, status: "fehlgeschlagen" });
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

  if (claimable) {
    return <ClaimTagPage tagId={normalizedId} />;
  }

  if (demo) {
    return <TagInfoPage tagId={normalizedId} />;
  }

  if (document?.view.tag.tagType === "text") {
    return <TagTextPage tagId={normalizedId} text={document.view.tag.tagText ?? ""} />;
  }

  if (pinRequired && !document) {
    return (
      <main className="tag-page">
        <section className="status-page pin-panel">
          <p className="eyebrow">Geschütztes TAG</p>
          <h1>{reentry ? "Zugangscode erneut eingeben" : "Zugangscode erforderlich"}</h1>
          <p>
            {reentry
              ? "Dein gespeicherter Scan ist noch vorhanden. Gib die aktuelle PIN ein – ein neuer Scan ist nicht nötig."
              : "Der Inhalt wird erst nach serverseitiger Prüfung des TAG-PIN geladen. Ein Login ist nicht erforderlich."}
          </p>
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

function TagInfoPageRoute() {
  const { tagId = "" } = useParams();
  return <TagInfoPage tagId={tagId.toLowerCase()} />;
}

export function App() {
  // Der Installationszustand wird genau einmal beobachtet: Zwei Hook-Instanzen
  // wuerden `beforeinstallprompt` doppelt abfangen, und dieses Ereignis ist nur
  // einmal verwendbar. Startseite und Footer teilen sich deshalb denselben
  // Controller.
  const install = useInstallPrompt();

  return (
    <>
      <SignOutOnHome />
      <Routes>
      {/* Öffentlicher Rahmen: schlanke Kopfzeile, kein Verwaltungsmenü (E-01). */}
      <Route
        path="/"
        element={
          <PublicLayout install={install}>
            <HomePage install={install} />
          </PublicLayout>
        }
      />
      <Route
        path="/scanner"
        element={
          <PublicLayout install={install}>
            <Suspense fallback={<main className="status-page">Scanner wird geladen …</main>}>
              <ScannerPage />
            </Suspense>
          </PublicLayout>
        }
      />
      <Route
        path="/tests"
        element={
          <PublicLayout install={install}>
            <TestsPage />
          </PublicLayout>
        }
      />
      <Route
        path="/tag/:tagId"
        element={
          <PublicLayout install={install}>
            <TagPage />
          </PublicLayout>
        }
      />
      <Route
        path="/info/:tagId"
        element={
          <PublicLayout install={install}>
            <TagInfoPageRoute />
          </PublicLayout>
        }
      />
      <Route
        path="/scanlist"
        element={
          <PublicLayout install={install}>
            <ScanListPage />
          </PublicLayout>
        }
      />
      {/* Anmeldung: eigener, Rahmen-freier Zwischenschritt. */}
      <Route path="/auth/start" element={<AuthStartPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/*
       * Verwaltung: eine Sitzungsprüfung für den gesamten /accounts-Baum
       * (Spezifikation §3). Neue Seiten unter /accounts erben den Schutz und
       * brauchen nur noch `AdminPage` für den Rahmen.
       */}
      <Route
        path="/accounts"
        element={
          <RequireSession>
            <Outlet />
          </RequireSession>
        }
      >
        <Route index element={<Navigate replace to={ACCOUNTS_HOME} />} />

        <Route
          path="tags"
          element={
            <AdminPage title="Meine Tags">
              <TagsPage />
            </AdminPage>
          }
        />
      <Route
        path="tags/new"
        element={
          <AdminPage title="TAG hinzufügen">
            <AddTagPage />
          </AdminPage>
        }
      />
      <Route
        path="collections/scans"
        element={
          <AdminPage title="Meine Scans">
            <ScansPage />
          </AdminPage>
        }
      />
      <Route
        path="collections/scans/new"
        element={
          <AdminPage title="Scan hinzufügen">
            <AddScanPage />
          </AdminPage>
        }
      />
      {/*
       * TAG-Bereiche: Der Kopf (Name, Status, Aktionen) und die Tab-Leiste
       * kommen aus `TagLayout`; die Kinder liefern nur ihren Inhalt.
       * `/preview` bleibt bewusst außerhalb (Vorschau ohne Verwaltungs-Tabs).
       */}
      <Route path="tags/:tagId" element={<TagLayout />}>
        <Route index element={<TagOverviewRoute />} />
        <Route path="access" element={<TagAccessPage />} />
        <Route path="content" element={<TagSectionPreviewPage section="content" />} />
        <Route path="ownership" element={<TagOwnershipPage />} />
        <Route path="settings" element={<TagSettingsPage />} />
        <Route path="type" element={<Navigate replace to="settings#typ" />} />
        <Route path="dashboard" element={<TagSectionPreviewPage section="dashboard" />} />
      </Route>
      <Route
        path="tags/:tagId/preview"
        element={
          <AdminPage title="Vorschau">
            <PlaceholderPage
              description="Vorschau als Besitzer: dieselbe Ansicht wie beim Scan, aber ohne Signatur und mit allen eigenen Inhalten."
              etappe="T6"
              eyebrow="Vorschau"
              title="Vorschau als Besitzer"
            />
          </AdminPage>
        }
      />
      <Route
        path="payments"
        element={
          <AdminPage title="Zahlungen">
            <PaymentsPage />
          </AdminPage>
        }
      />
      <Route
        path="configurations"
        element={
          <AdminPage title="Einstellungen">
            <SettingsPage />
          </AdminPage>
        }
      />
      <Route
        path="messages"
        element={
          <AdminPage title="Benachrichtigungen">
            <NotificationsPage />
          </AdminPage>
        }
      />
      </Route>

      {/* Tarife bleiben öffentlich (Preis- und Feature-Matrix der Plattform). */}
      <Route
        path="/tarife"
        element={
          <AppShell title="Tarife">
            <TariffsPage />
          </AppShell>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

interface PublicLayoutProps {
  install: InstallController;
  children: ReactNode;
}

/** Öffentlicher Rahmen für Startseite, Testfälle und die Scan-Ansicht. */
function PublicLayout({ install, children }: PublicLayoutProps) {
  return (
    <div className="app-shell">
      <PublicHeader />
      {children}
      <footer className="app-footer">
        <span>myQR24 Staging</span>
        <Link to="/tests">Testfälle</Link>
        <InstallStatus
          onInstall={() => void install.install()}
          platform={install.platform}
          state={install.state}
        />
      </footer>
    </div>
  );
}