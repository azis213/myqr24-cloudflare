import { useEffect, useSyncExternalStore } from "react";
import { useSession } from "../../session/useSession";
import {
  collectionSnapshot,
  loadCollection,
  subscribeCollection,
  type CollectionSnapshot,
} from "./collectionStore";

/**
 * Sammlung für Ansichten (Spezifikation 1.8, §3.7).
 *
 * Lädt einmal je Sitzung und nur, wenn wirklich angemeldet. Die Liste ist rein
 * serverseitig; im Browser lebt sie ausschließlich im Speicher.
 */
export function useCollectionScans(): CollectionSnapshot & { reload: () => Promise<void> } {
  const { status, session } = useSession();
  const snapshot = useSyncExternalStore(subscribeCollection, collectionSnapshot, collectionSnapshot);
  const token = status === "authenticated" ? session?.token ?? null : null;

  useEffect(() => {
    if (token) void loadCollection(token);
  }, [token]);

  return {
    ...snapshot,
    reload: () => (token ? loadCollection(token, { force: true }) : Promise.resolve()),
  };
}
