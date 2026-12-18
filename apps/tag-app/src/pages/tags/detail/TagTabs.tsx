import { NavLink } from "react-router-dom";

/**
 * Tab-Leiste der TAG-Bereiche.
 *
 * Bewusst **Links** und keine ARIA-`tablist`: Jeder Bereich hat eine eigene
 * Route (Deep-Link, Reload, Browser-Back). `aria-current="page"` setzt
 * `NavLink` selbst; `end` hält „Übersicht" auf der Index-Route aktiv.
 */
export const TAG_TABS: Array<{ key: string; label: string; href: string; end: boolean }> = [
  { key: "overview", label: "Übersicht", href: "", end: true },
  { key: "content", label: "Inhalte", href: "/content", end: false },
  { key: "access", label: "Zugriff", href: "/access", end: false },
  { key: "ownership", label: "Besitz", href: "/ownership", end: false },
  { key: "settings", label: "Einstellungen", href: "/settings", end: false },
];

export function TagTabs({ tagId }: { tagId: string }) {
  return (
    <nav aria-label="TAG-Navigation" className="detail-tabs">
      <ul>
        {TAG_TABS.map((tab) => (
          <li key={tab.key}>
            <NavLink
              className={({ isActive }) => (isActive ? "is-active" : undefined)}
              end={tab.end}
              to={`/accounts/tags/${tagId}${tab.href}`}
            >
              {tab.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
