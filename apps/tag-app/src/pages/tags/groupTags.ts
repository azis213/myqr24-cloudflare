import type { TagListItem } from "../../api/types";
import { TAG_GROUP_ORDER, groupForStatus, type TagGroupKey } from "../../api/tags";

/**
 * Gruppierung für „Meine Tags" (Spezifikation §5.1).
 *
 * Die Gruppe kommt aus der API (`item.group`). Der Status-Fallback gilt nur für
 * ältere Antworten ohne Gruppenziffer – die Regel bleibt an einer Stelle
 * (`groupForStatus`), damit Client und Server nicht auseinanderlaufen.
 */

export interface TagGroupSection {
  key: TagGroupKey;
  label: string;
  items: TagListItem[];
}

export const GROUP_LABELS: Record<TagGroupKey, string> = {
  limit: "Limit erreicht",
  freeTest: "Free-Test",
  active: "Aktiv",
  draft: "Entwurf",
  expired: "Abgelaufen",
  suspended: "Gesperrt",
};

export function groupKeyFor(item: TagListItem): TagGroupKey {
  return item.group ?? groupForStatus(item.status);
}

/**
 * Gruppiert die Zeilen in der festen Reihenfolge. Leere Gruppen entfallen –
 * genau so zählt die API ihre `counts`, deshalb stimmen Zähler und Zeilen.
 */
export function groupTags(items: TagListItem[]): TagGroupSection[] {
  const buckets = new Map<TagGroupKey, TagListItem[]>();
  for (const item of items) {
    const key = groupKeyFor(item);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }

  return TAG_GROUP_ORDER.flatMap((key) => {
    const bucket = buckets.get(key);
    return bucket && bucket.length > 0 ? [{ key, label: GROUP_LABELS[key], items: bucket }] : [];
  });
}
