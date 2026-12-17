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
import { ScanListView, type ScanListState } from "./ScanListView";

/**
 * Scanlist (`/scanlist`, Spezifikation 1.2 §3.6).
 *
 * Lädt die geräteseitigen Einträge, prüft je Eintrag mit einem minimalen Aufruf,
 * ob die Session noch gilt, und entfernt nur den **Eintrag** – der TAG selbst
 * bleibt unangetastet. Kein Login, keine Inhalte, keine Tokens im Speicher.
 */
export function ScanListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<ScanListState>({ kind: "loading" });

  const sort = params.get("sort") === "scanned" ? "scanned" : "date";
  const group = params.get("group") === "feature" ? "feature" : "none";

  const refresh = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const loaded = await loadScans();
      for (const entry of loaded) {
        const status = await loadSessionStatus(entry.tagId);
        if (status.kind === "ok") {
          // Session und/oder Quittung gelten: Status aus der Serverantwort
          // übernehmen (Öffnen ohne PIN bzw. Reentry).
          await touchScan(entry.tagId, {
            sessionExpiresAt: status.status.expiresAt ?? new Date(0).toISOString(),
            scanStored: status.status.scanStored,
            lastOpenedAt: entry.lastOpenedAt,
          });
          continue;
        }
        if (status.kind === "none") {
          // Weder Session noch Quittung: Der Eintrag bleibt sichtbar, ist aber
          // nur noch über den Scan-Link erreichbar.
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
      onClearAll={() => void clearAll()}
      onGroupChange={(value) => update((next) => (value === "feature" ? next.set("group", "feature") : next.delete("group")))}
      onOpen={(tagId) => navigate(`/tag/${tagId}`)}
      onRemove={(tagId) => void remove(tagId)}
      onRetry={() => void refresh()}
      onSortChange={(value) => update((next) => (value === "scanned" ? next.set("sort", "scanned") : next.delete("sort")))}
      sort={sort}
      state={state}
    />
  );
}
