import { useEffect, useSyncExternalStore } from "react";
import { useSession } from "../../session/useSession";
import {
  accountScansSnapshot,
  loadAccountScans,
  subscribeAccountScans,
  type AccountScansSnapshot,
} from "./accountScans";

/**
 * Account-Merkliste für Ansichten (Spezifikation 1.6, §3.7).
 *
 * Lädt einmal je Sitzung und nur, wenn wirklich angemeldet. Die Liste ist rein
 * additiv zum Geräte-Cache – sie ersetzt ihn nicht und wird nicht persistiert.
 */
export function useAccountScans(): AccountScansSnapshot & { reload: () => Promise<void> } {
  const { status, session } = useSession();
  const snapshot = useSyncExternalStore(subscribeAccountScans, accountScansSnapshot, accountScansSnapshot);
  const token = status === "authenticated" ? session?.token ?? null : null;

  useEffect(() => {
    if (token) void loadAccountScans(token);
  }, [token]);

  return {
    ...snapshot,
    reload: () => (token ? loadAccountScans(token, { force: true }) : Promise.resolve()),
  };
}
