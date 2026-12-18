import { NavLink } from "react-router-dom";

/**
 * Seitenleiste der TAG-Verwaltung (Spezifikation §4.1).
 *
 * Reihenfolge und Gruppen sind fest: `MEINE TAGS`, `ABRECHNUNG`, `KONTO`.
 * Der aktive Eintrag wird von `NavLink` gesetzt (`aria-current="page"`);
 * `end` verhindert, dass „Meine Tags" auch bei `/accounts/tags/new` markiert wird.
 *
 * Auf dem Gerät liegt dieselbe Liste off-canvas; die Sichtbarkeit steuert
 * `AppShell` über `data-open`. Es gibt bewusst **eine** Navigationsliste im
 * DOM – zwei (Desktop + Drawer) würden doppelte Links und IDs erzeugen.
 */

interface SidebarItem {
  label: string;
  to?: string;
  href?: string;
  end?: boolean;
}

interface SidebarGroup {
  id: string;
  label: string;
  items: SidebarItem[];
}

export const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    id: "tags",
    label: "Meine Tags",
    items: [
      { label: "Meine Tags", to: "/accounts/tags", end: true },
      { label: "+ TAG erstellen", to: "/accounts/tags/new" },
    ],
  },
  {
    id: "collection",
    label: "Meine Sammlung",
    items: [
      { label: "Meine Scans", to: "/accounts/collections/scans", end: true },
      { label: "+ Scan hinzufügen", to: "/accounts/collections/scans/new" },
    ],
  },
  {
    id: "billing",
    label: "Abrechnung",
    items: [
      { label: "Tarife", to: "/tarife", end: true },
      { label: "Zahlungen", to: "/accounts/payments", end: true },
    ],
  },
  {
    id: "account",
    label: "Konto",
    items: [
      { label: "Einstellungen", to: "/accounts/configurations", end: true },
      { label: "Benachrichtigungen", to: "/accounts/messages", end: true },
      { label: "Hilfe", href: "https://www.myqr24.com/de/hilfe" },
    ],
  },
];

export interface SidebarProps {
  /** E-Mail des angemeldeten Kontos; ohne Wert erscheint „Anmelden". */
  email?: string;
  /** Wird beim Klick auf „Abmelden" aufgerufen. */
  onSignOut?: () => void;
  className?: string;
}

export function Sidebar({ email, onSignOut, className }: SidebarProps) {
  return (
    <aside
      aria-label="Seitenleiste"
      className={className ? `sidebar ${className}` : "sidebar"}
      id="app-sidebar"
    >
      <p className="sidebar-brand">
        <span aria-hidden="true">QR</span>
        <strong>myQR24</strong>
      </p>

      {SIDEBAR_GROUPS.map((group) => (
        <section className="sidebar-group" key={group.id} aria-labelledby={`sidebar-${group.id}`}>
          <h2 className="sidebar-group-label" id={`sidebar-${group.id}`}>
            {group.label}
          </h2>
          <ul>
            {group.items.map((item) => (
              <li key={item.label}>
                {item.to ? (
                  <NavLink
                    className={({ isActive }) => (isActive ? "sidebar-link is-active" : "sidebar-link")}
                    end={item.end}
                    to={item.to}
                  >
                    {item.label}
                  </NavLink>
                ) : (
                  <a className="sidebar-link" href={item.href} rel="noreferrer" target="_blank">
                    {item.label} <span aria-hidden="true">↗</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="sidebar-account">
        {email ? (
          <>
            <span className="sidebar-account-mail" title={email}>
              {email}
            </span>
            <button className="sidebar-link sidebar-signout" onClick={onSignOut} type="button">
              Abmelden
            </button>
          </>
        ) : (
          <NavLink className="sidebar-link" to="/auth/start?returnTo=%2Faccounts%2Ftags">
            Anmelden
          </NavLink>
        )}
      </div>
    </aside>
  );
}
