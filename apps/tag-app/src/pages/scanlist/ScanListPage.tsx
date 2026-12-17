import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  clearScans,
  loadScans,
  removeScan,
  scanSnapshot,
  touchScan,
} from "../../features/tagAccess/scanStore";
import { loadSessionStatus, revokeTagAccess } from "../../services/tagAccessService";
import { useSession } from "../../session/useSession";
import { ScanListView, type ScanListState } from "./ScanListView";

/**
 * Scanlist (`/scanlist`, Spezifikation 1.8, §3.6).
 *
 * Reine Geräteansicht: lädt die IndexedDB-Einträge, prüft je Eintrag, ob die
 * Session noch gilt, und entfernt nur den **Eintrag** – der TAG selbst bleibt
 * unangetastet. Die Sammlung im Konto ist bewusst **nicht** hier: Über der
 * Liste steht nur „Scans verwalten: Login/Meine Sammlung". Kein Account-Aufruf,
 * keine Inhalte, keine Tokens im Speicher.
 */
export function ScanListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<ScanListState>({ kind: "loading" });
  const { status } = useSession();

  const sort = params.get("sort") === "scanned" ? "scanned" : "date";
  const group = params.get("group") === "feature" ? "feature" : "none";
  const authenticated = status === "authenticated";

  const refresh = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const loaded = await loadScans();
      for (const entry of loaded) {
        const session = await loadSessionStatus(entry.tagId);
        if (session.kind === "ok") {
          await touchScan(entry.tagId, {
            sessionExpiresAt: session.status.expiresAt ?? new Date(0).toISOString(),
            scanStored: session.status.scanStored,
            lastOpenedAt: entry.lastOpenedAt,
          });
          continue;
        }
        if (session.kind === "none") {
          await touchScan(entry.tagId, {
            sessionExpiresAt: new Date(0).toISOString(),
            scanStored: false,
            lastOpenedAt: entry.lastOpenedAt,
          });
        }
      }
      setState({ kind: "ready", entries: scanSnapshot() });
    } catch {
      setState({ kind: "error", message: "Die Scanlist konnte nicht geladen werden." });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const update = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next, { replace: true });
  };

  const remove = async (tagId: string) => {
    try {
      await revokeTagAccess(tagId);
    } catch {
      // Ohne Netz bleibt der Eintrag lokal entfernbar; der Server widerruft später.
    }
    await removeScan(tagId);
    setState({ kind: "ready", entries: scanSnapshot() });
  };

  const clearAll = async () => {
    for (const entry of scanSnapshot()) {
      try {
        await revokeTagAccess(entry.tagId);
      } catch {
        // best effort
      }
    }
    await clearScans();
    setState({ kind: "ready", entries: [] });
  };

  return (
    <ScanListView
      group={group}
      manageLabel={authenticated ? "Meine Sammlung" : "Login"}
      onClearAll={() => void clearAll()}
      onGroupChange={(value) => update((next) => (value === "feature" ? next.set("group", "feature") : next.delete("group")))}
      onManage={() =>
        navigate(
          authenticated
            ? "/accounts/collections/scans"
            : `/auth/start?returnTo=${encodeURIComponent("/scanlist")}`,
        )
      }
      onOpen={(tagId) => navigate(`/tag/${tagId}`)}
      onRemove={(tagId) => void remove(tagId)}
      onRetry={() => void refresh()}
      onSortChange={(value) => update((next) => (value === "scanned" ? next.set("sort", "scanned") : next.delete("sort")))}
      sort={sort}
      state={state}
    />
  );
}
