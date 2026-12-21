import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ACCOUNTS_HOME, HOME } from "../routes";
import { useSession } from "../session/useSession";
import { useRequestSignOutHome } from "../session/useRequestSignOutHome";
import { Sidebar } from "./Sidebar";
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
}

export function AppShell({ title, children }: AppShellProps) {
  const { status, session } = useSession();
  const location = useLocation();
  const requestSignOut = useRequestSignOutHome();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);

  // Ein Seitenwechsel schließt den mobilen Drawer, sonst bliebe er über dem Inhalt.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const close = useCallback(() => {
    setOpen(false);
    toggleRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    // Fokus in die Navigation setzen, damit Tastaturnutzer nicht zweimal tabben.
    sidebarRef.current?.querySelector<HTMLAnchorElement>("a, button")?.focus();
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  const email = session?.email;
  const signedIn = status === "authenticated";

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <button
          aria-controls="app-sidebar"
          aria-expanded={open}
          className="admin-burger"
          onClick={() => setOpen((value) => !value)}
          ref={toggleRef}
          type="button"
        >
          <span aria-hidden="true">☰</span>
          <span className="visually-hidden">Navigation</span>
        </button>
        <Link className="admin-brand" to={signedIn ? ACCOUNTS_HOME : HOME}>
          <img className="admin-brand-icon" src="/qr-icon-192.png" width={24} height={24} alt="" />
          <span>
            my<span className="brand-accent">QR24</span>
          </span>
        </Link>
        <p className="admin-title">{title}</p>
        <div className="admin-account">
          {signedIn ? (
            <button className="admin-signout" onClick={requestSignOut} type="button">
              Abmelden
            </button>
          ) : (
            <Link className="button button-secondary" to="/auth/start?returnTo=%2Faccounts%2Ftags">
              Anmelden
            </Link>
          )}
        </div>
      </header>

      <div className="admin-body">
        <div
          className={open ? "admin-sidebar-wrap is-open" : "admin-sidebar-wrap"}
          onClick={(event) => {
            // Klick auf den Schleier schließt den Drawer.
            if (event.target === event.currentTarget) close();
          }}
          ref={sidebarRef}
        >
          <Sidebar email={signedIn ? email : undefined} onSignOut={requestSignOut} />
        </div>
        <main className="admin-main">{children}</main>
      </div>

      <footer className="admin-footer">
        <span>myQR24 Staging · TAG-Verwaltung</span>
        <Link to="/tests">Testfälle</Link>
        <Link to="/">Öffentliche Ansicht</Link>
      </footer>
    </div>
  );
}
