import { fetchTagScans, removeTagScan, saveTagScan, type AccountScan } from "../../api/tagScans";

/**
 * Client-Store der Merkliste (Spezifikation 1.6, §3.7).
 *
 * Bewusst **nur im Speicher**: Die Account-Liste ist personenbezogen und wird
 * bei jeder Sitzung frisch gelesen. Der Geräte-Cache bleibt davon getrennt –
 * ein Eintrag kann im Account stehen, ohne (noch) im Cache zu sein.
 *
 * Schreibvorgänge wirken sofort (optimistisch) und werden bei einem Fehler
 * zurückgerollt; ein `401` beendet die Sitzung über `apiFetch`.
 */

export type AccountScansStatus = "idle" | "loading" | "ready" | "error";

export interface AccountScansSnapshot {
  status: AccountScansStatus;
  items: AccountScan[];
  error?: string;
  /** TAG-IDs mit laufendem Schreibvorgang (Switch gesperrt). */
  pending: string[];
  /** Token, zu dem der Zustand gehört. */
  token: string | null;
}

const IDLE: AccountScansSnapshot = { status: "idle", items: [], pending: [], token: null };

type Listener = () => void;

const listeners = new Set<Listener>();
let snapshot: AccountScansSnapshot = IDLE;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function update(patch: Partial<AccountScansSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  emit();
}

export function accountScansSnapshot(): AccountScansSnapshot {
  return snapshot;
}

export function subscribeAccountScans(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function accountScanFor(tagId: string): AccountScan | undefined {
  return snapshot.items.find((item) => item.tagId === tagId);
}

function sortItems(items: AccountScan[]): AccountScan[] {
  return items.slice().sort((left, right) => right.addedAt.localeCompare(left.addedAt) || left.tagId.localeCompare(right.tagId));
}

async function run(token: string): Promise<void> {
  try {
    const items = await fetchTagScans();
    if (snapshot.token !== token) return;
    update({ status: "ready", items: sortItems(items), error: undefined });
  } catch {
    if (snapshot.token !== token) return;
    update({ status: "error", error: "Die Merkliste konnte nicht geladen werden." });
  }
}

/** Lädt die Account-Liste einmal je Token (oder erneut mit `force`). */
export function loadAccountScans(token: string, options: { force?: boolean } = {}): Promise<void> {
  if (snapshot.token !== token) {
    snapshot = { status: "loading", items: [], pending: [], token };
    emit();
    inflight = null;
  } else if (snapshot.status === "ready" && !options.force) {
    return Promise.resolve();
  } else if (inflight) {
    return inflight;
  } else {
    update({ status: "loading", error: undefined });
  }

  if (!inflight) {
    inflight = run(token).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/** Speichert einen Cache-Eintrag im Account (optimistisch, mit Rückrollung). */
export async function saveScanToAccount(input: AccountScan): Promise<void> {
  const token = snapshot.token;
  const previous = snapshot.items;
  update({
    status: snapshot.status === "idle" ? "ready" : snapshot.status,
    items: sortItems([...previous.filter((item) => item.tagId !== input.tagId), input]),
    pending: [...snapshot.pending, input.tagId],
    error: undefined,
  });
  try {
    const saved = await saveTagScan(input);
    update({
      items: sortItems([...accountScansSnapshot().items.filter((item) => item.tagId !== input.tagId), saved]),
      pending: accountScansSnapshot().pending.filter((tagId) => tagId !== input.tagId),
    });
  } catch (error) {
    update({ items: previous, pending: accountScansSnapshot().pending.filter((tagId) => tagId !== input.tagId) });
    if (snapshot.token === token) {
      update({ error: "Der TAG konnte nicht im Konto gespeichert werden." });
    }
    throw error;
  }
}

/** Entfernt einen Eintrag aus dem Account (optimistisch, mit Rückrollung). */
export async function removeScanFromAccount(tagId: string): Promise<void> {
  const token = snapshot.token;
  const previous = snapshot.items;
  update({
    items: previous.filter((item) => item.tagId !== tagId),
    pending: [...snapshot.pending, tagId],
    error: undefined,
  });
  try {
    await removeTagScan(tagId);
    update({ pending: accountScansSnapshot().pending.filter((value) => value !== tagId) });
  } catch (error) {
    update({ items: previous, pending: accountScansSnapshot().pending.filter((value) => value !== tagId) });
    if (snapshot.token === token) {
      update({ error: "Der TAG konnte nicht aus dem Konto entfernt werden." });
    }
    throw error;
  }
}

/** Nur für Tests: Zustand und Abonnenten zurücksetzen. */
export function resetAccountScansForTests(): void {
  listeners.clear();
  snapshot = IDLE;
  inflight = null;
}
