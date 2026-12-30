import type { TagType } from "../../../api/types";

/**
 * Menü je TAG-Typ – Spiegel der verbindlichen Tabelle in Spezifikation §7.3.
 *
 * `Übersicht` und `Einstellungen` sind **Mindestpunkte** und dürfen nie fehlen.
 * Alle weiteren Punkte hängen am `tag_type`. Punkte ohne Route in `App.tsx`
 * sind `available: false` (Spec-Status „geplant“) und werden **nicht** als Link
 * gerendert – so entstehen keine 404 im Menü.
 */
export interface TagMenuItem {
  key: string;
  label: string;
  /** Pfad relativ zu `/accounts/tags/{tagId}`. */
  href: string;
  end?: boolean;
  /** `false` = geplant, noch keine Route (wird als Text mit `aria-disabled` gezeigt). */
  available?: boolean;
}

export interface TagMenuGroup {
  /** Gruppenüberschrift; fehlt sie, ist es der Kopfbereich. */
  label?: string;
  items: TagMenuItem[];
}

const OVERVIEW: TagMenuItem = { key: "overview", label: "Übersicht", href: "", end: true };
const ACCESS: TagMenuItem = { key: "access", label: "Zugriff", href: "/access" };
const OWNERSHIP: TagMenuItem = { key: "ownership", label: "Besitz", href: "/ownership" };
const SETTINGS: TagMenuItem = { key: "settings", label: "Einstellungen", href: "/settings" };

/** „Verwalten“ ist für jeden Typ gleich und enthält den Mindestpunkt `Einstellungen`. */
const MANAGE_ITEMS: TagMenuItem[] = [ACCESS, OWNERSHIP, SETTINGS];

const TYPE_GROUPS: Record<TagType, TagMenuGroup[]> = {
  text: [],
  redirect: [],
  content: [
    {
      label: "Inhalte",
      items: [{ key: "content", label: "Inhalte", href: "/content" }],
    },
  ],
  "lost-found": [
    {
      label: "Meldungen",
      items: [{ key: "reports", label: "Meldungen", href: "/reports", available: false }],
    },
  ],
  event: [
    {
      label: "Album",
      items: [
        { key: "album", label: "Album", href: "/album", available: false },
        { key: "downloads", label: "Downloads", href: "/downloads", available: false },
      ],
    },
    {
      label: "Für Gäste",
      items: [
        { key: "guests", label: "Gästeseiten", href: "/guests", available: false },
        { key: "qr", label: "QR & Schilder", href: "/qr", available: false },
        { key: "live-wall", label: "Live-Wand", href: "/live-wall", available: false },
      ],
    },
  ],
};

/**
 * Gruppen des TAG-Menüs in Anzeigereihenfolge: Kopf (`Übersicht`), die
 * typspezifischen Gruppen, zuletzt „Verwalten“.
 */
export function tagMenuFor(tagType: TagType | null): TagMenuGroup[] {
  const groups: TagMenuGroup[] = [{ items: [OVERVIEW] }];

  if (tagType) groups.push(...TYPE_GROUPS[tagType]);

  groups.push({ label: "Verwalten", items: MANAGE_ITEMS });

  return groups;
}

/** Flache Anzeigereihenfolge aller Punkte (Tests, Tastaturführung). */
export function flatTagMenu(tagType: TagType | null): TagMenuItem[] {
  return tagMenuFor(tagType).flatMap((group) => group.items);
}

/** Mindestpunkte, die bei jedem Typ vorhanden sein müssen (Spezifikation §7.3). */
export const REQUIRED_MENU_KEYS = ["overview", "settings"] as const;
