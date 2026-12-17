import {
  addCollectionScan,
  fetchCollectionScans,
  removeCollectionScan,
  type CollectionScan,
} from "../../api/collectionScans";

/**
 * Client-Store der Sammlung (Spezifikation 1.8, §3.7).
 *
 * Nur im Speicher: Die Liste ist personenbezogen und wird je Sitzung frisch
 * gelesen. Schreibvorgänge wirken nach der Serverantwort; beim Entfernen wird
 * optimistisch ausgeblendet und bei einem Fehler zurückgerollt.
 */

export type CollectionStatus = "idle" | "loading" | "ready" | "error";

export interface CollectionSnapshot {
  status: CollectionStatus;
  items: CollectionScan[];
  used: number;
  limit: number;
  /** Laufende Schreibvorgänge (URL beim Hinzufügen, `id` beim Entfernen). */
  pending: string[];
  error?: string;
  token: string | null;
}

const IDLE: CollectionSnapshot = {
  status: "idle",
  items: [],
  used: 0,
  limit: 500,
  pending: [],
  token: null,
};

type Listener = () => void;

const listeners = new Set<Listener>();
let snapshot: CollectionSnapshot = IDLE;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function update(patch: Partial<CollectionSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  emit();
}

function sortItems(items: CollectionScan[]): CollectionScan[] {
  return items
    .slice()
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt) || left.id.localeCompare(right.id));
}

export function collectionSnapshot(): CollectionSnapshot {
  return snapshot;
}

export function subscribeCollection(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function reconcile(items: CollectionScan[], limit = snapshot.limit): Partial<CollectionSnapshot> {
  return { items: sortItems(items), used: items.length, limit };
}

async function run(token: string): Promise<void> {
  try {
    const list = await fetchCollectionScans();
    if (snapshot.token !== token) return;
    update({ status: "ready", ...reconcile(list.items, list.limit), error: undefined });
  } catch {
    if (snapshot.token !== token) return;
    update({ status: "error", error: "Die Sammlung konnte nicht geladen werden." });
  }
}

/** Lädt die Sammlung einmal je Token (oder erneut mit `force`). */
export function loadCollection(token: string, options: { force?: boolean } = {}): Promise<void> {
  if (snapshot.token !== token) {
    snapshot = { ...IDLE, status: "loading", token };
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

/** Fügt eine URL/einen Text hinzu (idempotent je Konto + URL). */
export async function addCollectionEntry(input: {
  url: string;
  addedAt?: string;
}): Promise<CollectionScan> {
  const pendingKey = input.url;
  update({ pending: [...snapshot.pending, pendingKey], error: undefined });
  try {
    const saved = await addCollectionScan(input);
    // `created` ist nur eine Antwort-Info und gehört nicht in den Eintrag.
    const { created: _created, ...entry } = saved;
    update({
      ...reconcile([...snapshot.items.filter((item) => item.id !== entry.id), entry]),
      pending: snapshot.pending.filter((value) => value !== pendingKey),
    });
    return entry;
  } catch (error) {
    update({ pending: snapshot.pending.filter((value) => value !== pendingKey) });
    throw error;
  }
}

/** Entfernt einen Eintrag optimistisch (Rollback bei Fehler). */
export async function removeCollectionEntry(id: string): Promise<void> {
  const previous = snapshot.items;
  update({ ...reconcile(previous.filter((item) => item.id !== id)), pending: [...snapshot.pending, id], error: undefined });
  try {
    await removeCollectionScan(id);
    update({ pending: snapshot.pending.filter((value) => value !== id) });
  } catch (error) {
    update({ ...reconcile(previous), pending: snapshot.pending.filter((value) => value !== id) });
    throw error;
  }
}

/** Nur für Tests: Zustand und Abonnenten zurücksetzen. */
export function resetCollectionStoreForTests(): void {
  listeners.clear();
  snapshot = IDLE;
  inflight = null;
}
