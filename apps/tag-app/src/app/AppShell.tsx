import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ACCOUNTS_HOME, HOME } from "../routes";
import { buildId } from "../build";
import { useSession } from "../session/useSession";
import { useRequestSignOutHome } from "../session/useRequestSignOutHome";
import { Sidebar } from "./Sidebar";
import { isCloseSwipe } from "./sidebarSwipe";
import { useIsMobileLayout } from "./useIsMobileLayout";
import { PerformanceBadge } from "../performance/PerformanceBadge";
import "../styles/shell.css";

/**
 * Rahmen der TAG-Verwaltung: Kopfzeile, Seitenleiste, Inhalt.
 *
 * `/tag/{tagId}` liegt **außerhalb** dieses Rahmens und behält die schlanke
 * öffentliche Kopfzeile (Entscheidung E-01): Ein Besucher soll beim Scan keine
 * Verwaltungsnavigation sehen.
 */

export interface AppShellProps {
  /** Seitentitel in der Kopfzeile; die Seitenleiste wiederholt ihn nicht. */
  title: string;
  children: ReactNode;
  /** Optionale rechte Spalte, z. B. TAG-Konfiguration (ab 1280 px sichtbar). */
  aside?: ReactNode;
  /** Beschriftung der rechten Spalte für Screenreader. */
  asideLabel?: string;
}

export function AppShell({ title, children, aside, asideLabel }: AppShellProps) {
  const { status, session } = useSession();
  const location = useLocation();
  const requestSignOut = useRequestSignOutHome();
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobileLayout();
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDialogElement | null>(null);

  // Ein Seitenwechsel schließt den mobilen Dialog, sonst bliebe er über dem Inhalt.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const toggleMenu = () => {
    setOpen((value) => !value);
  };

  // Mobiles Menü als nativer Dialog: Top Layer, die Seite dahinter ist inert
  // und der Hit-Test geht direkt an das Panel (WebAPK-Bug umgangen).
  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    if (open && !drawer.open) {
      if (typeof drawer.showModal === "function") drawer.showModal();
      else drawer.setAttribute("open", "");
    } else if (!open && drawer.open) {
      drawer.close();
    }
  }, [open, isMobile]);

  // Beim Wechsel auf Desktop gibt es keinen Dialog; Zustand zurücksetzen.
  useEffect(() => {
    if (!isMobile && open) setOpen(false);
  }, [isMobile, open]);

  const close = useCallback(() => {
    setOpen(false);
    toggleRef.current?.focus();
  }, []);

  // Wischgeste nur für Touch/Pen: Ein Mauswisch soll das Panel nicht schließen.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDialogElement>) => {
    if (!open || event.pointerType === "mouse") return;
    swipeStart.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDialogElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    if (isCloseSwipe({ dx: event.clientX - start.x, dy: event.clientY - start.y })) close();
  };

  const email = session?.email;
  const signedIn = status === "authenticated";

  const navigation = (
    <Sidebar
      email={signedIn ? email : undefined}
      onClose={close}
      onSignOut={requestSignOut}
    />
  );

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <Link className="admin-brand" to={signedIn ? ACCOUNTS_HOME : HOME}>
          <img className="admin-brand-icon" src="/qr-icon-192.png" width={24} height={24} alt="" />
          <span>
            my<span className="brand-accent">QR24</span>
          </span>
        </Link>
        <p className="admin-title">{title}</p>
        <button
          aria-controls="app-sidebar"
          aria-expanded={open}
          aria-label="Navigation"
          className="admin-burger"
          onClick={toggleMenu}
          ref={toggleRef}
          type="button"
        >
          <span aria-hidden="true">☰</span>
        </button>
      </header>

      <div className="admin-layout">
        {isMobile ? (
          <dialog
            aria-label="Navigation"
            className="admin-drawer"
            onClick={(event) => {
              // Klick auf den Schleier (::backdrop) schließt den Dialog.
              if (event.target === event.currentTarget) close();
            }}
            onClose={() => setOpen(false)}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            ref={drawerRef}
          >
            {navigation}
          </dialog>
        ) : (
          <div className="admin-sidebar-wrap">{navigation}</div>
        )}

        <div className="admin-content">
          <div className={aside ? "admin-workspace has-aside" : "admin-workspace"}>
            <main className="admin-main">{children}</main>
            {aside ? (
              <aside aria-label={asideLabel ?? "Kontext"} className="admin-aside">
                {aside}
              </aside>
            ) : null}
          </div>

          <footer className="admin-footer">
            <span>myQR24 Staging · TAG-Verwaltung</span>
            {/* TODO(production): Build-Stempel und PerformanceBadge vor dem Production-Release entfernen (O-7). */}
            <span className="admin-build">Build {buildId()}</span>
            <PerformanceBadge />
            <Link to="/tests">Testfälle</Link>
            <Link to="/">Öffentliche Ansicht</Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
