import { NavLink } from "react-router-dom";
import type { TagType } from "../../../api/types";
import { tagMenuFor } from "./tagMenu";

/**
 * Tab-Leiste der TAG-Bereiche.
 *
 * Bewusst **Links** und keine ARIA-`tablist`: Jeder Bereich hat eine eigene
 * Route (Deep-Link, Reload, Browser-Back). `aria-current="page"` setzt
 * `NavLink` selbst; `end` hält „Übersicht" auf der Index-Route aktiv.
 *
 * Struktur aus `tagMenuFor(tagType)` (Spezifikation §7.3): Gruppen mit
 * Überschrift, `Übersicht`/`Einstellungen` immer vorhanden, geplante Punkte
 * ohne Route als Text mit `aria-disabled="true"` (kein 404 im Menü).
 */
export function TagTabs({ tagId, tagType }: { tagId: string; tagType: TagType | null }) {
  const groups = tagMenuFor(tagType);

  return (
    <nav aria-label="TAG-Navigation" className="detail-tabs">
      {groups.map((group) => (
        <div className="detail-tab-group" key={group.label ?? "kopf"}>
          {group.label && <p className="detail-tab-group-title">{group.label}</p>}
          <ul>
            {group.items.map((item) => (
              <li key={item.key}>
                {item.available === false ? (
                  <span aria-disabled="true" className="detail-tab-disabled" title="Noch nicht verfügbar">
                    {item.label}
                  </span>
                ) : (
                  <NavLink
                    className={({ isActive }) => (isActive ? "is-active" : undefined)}
                    end={item.end}
                    to={`/accounts/tags/${tagId}${item.href}`}
                  >
                    {item.label}
                  </NavLink>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
