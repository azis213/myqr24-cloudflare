import type { TagType } from "../../api/types";

/** Anzeige-Labels der fuenf TAG-Typen; `null` ist „Undefiniert“. */
export const TAG_TYPE_LABELS: Record<TagType, string> = {
  event: "Veranstaltung",
  content: "Inhalte",
  text: "Text",
  "lost-found": "Lost & Found",
  redirect: "Weiterleitung",
};

export const TAG_TYPE_ICONS: Record<TagType, string> = {
  event: "⚑",
  content: "▤",
  text: "¶",
  "lost-found": "⌕",
  redirect: "↗",
};

export function tagTypeLabel(tagType: TagType | null | undefined): string {
  return tagType ? TAG_TYPE_LABELS[tagType] : "Undefiniert";
}

export function tagTypeIcon(tagType: TagType | null | undefined): string {
  return tagType ? TAG_TYPE_ICONS[tagType] : "◇";
}
