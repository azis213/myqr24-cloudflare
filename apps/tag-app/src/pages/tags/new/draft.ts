import type { TagArt } from "../../../api/types";
import { emptyFields, type DraftFields } from "./artFields";

/**
 * Entwurf des Tag-Assistenten (Umsetzungsplan T5, Spezifikation §6.6).
 *
 * Der Entwurf liegt **lokal** (7 Tage) und enthält keine Preise: die kommen
 * immer frisch aus `/api/v1/tariffs`. Nach dem Anlegen wird er gelöscht.
 */

export interface TagDraft {
  art: TagArt;
  fields: DraftFields;
  tier: string;
  updatedAt: number;
}

const PREFIX = "myqr24.draft.";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function draftKey(art: TagArt): string {
  return `${PREFIX}${art}`;
}

function isDraft(value: unknown): value is TagDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<TagDraft>;
  return (
    typeof candidate.art === "string" &&
    !!candidate.fields &&
    typeof candidate.fields === "object" &&
    typeof candidate.tier === "string" &&
    typeof candidate.updatedAt === "number"
  );
}

export function saveDraft(draft: TagDraft): void {
  try {
    storage()?.setItem(draftKey(draft.art), JSON.stringify(draft));
  } catch {
    // Speicher voll oder gesperrt: der Assistent funktioniert ohne Entwurf.
  }
}

/** Frischer Entwurf einer Art; abgelaufene oder kaputte Einträge werden entfernt. */
export function loadDraft(art: TagArt, now = Date.now()): TagDraft | null {
  const store = storage();
  const raw = store?.getItem(draftKey(art)) ?? null;
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isDraft(parsed) || parsed.art !== art) {
      store?.removeItem(draftKey(art));
      return null;
    }
    if (now - parsed.updatedAt > TTL_MS) {
      store?.removeItem(draftKey(art));
      return null;
    }
    return { ...parsed, fields: { ...emptyFields(), ...parsed.fields } };
  } catch {
    store?.removeItem(draftKey(art));
    return null;
  }
}

export function clearDraft(art: TagArt): void {
  try {
    storage()?.removeItem(draftKey(art));
  } catch {
    /* nichts zu tun */
  }
}

/** Für Tests: Speicher vollständig leeren. */
export function clearAllDrafts(): void {
  const store = storage();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      if (key.startsWith(PREFIX)) store.removeItem(key);
    }
  } catch {
    /* nichts zu tun */
  }
}
