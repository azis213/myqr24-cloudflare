import { useEffect, useSyncExternalStore, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { addCollectionEntry, removeCollectionEntry } from "../../features/scans/collectionStore";
import { removeCapture } from "../../features/scanner/captureStore";
import { useCaptures } from "../../features/scanner/useCaptures";
import { mergeScanRows, parseScanRowSort, parseScanScope, type ScanRow } from "../../features/scans/scanRows";
import { useCollectionScans } from "../../features/scans/useCollectionScans";
import { loadScans, removeScan, scanSnapshot, subscribeScans } from "../../features/tagAccess/scanStore";
import { ScansView, type ScansState } from "./ScansView";

/**
 * „Meine Scans" in der Sammlung (`/accounts/collections/scans`, Spezifikation 1.8, §3.7).
 *
 * Die Sammlung ist die führende Quelle; der Geräte-Cache ergänzt Name, Scan- und
 * Öffnungszeit. Hier findet auch die Übernahme aus dem Cache statt – die
 * Scanlist selbst kennt keine Konto-Schalter mehr.
 */
export function ScansPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const collection = useCollectionScans();
  const cache = useSyncExternalStore(subscribeScans, scanSnapshot, scanSnapshot);
  const captures = useCaptures();
  const [cacheReady, setCacheReady] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(
    params.get("added") ? "Der Eintrag wurde deiner Sammlung hinzugefügt." : undefined,
  );

  const scope = parseScanScope(params.get("scope"));
  const sort = parseScanRowSort(params.get("sort"));

  useEffect(() => {
    let active = true;
    void loadScans().finally(() => {
      if (active) setCacheReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const update = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next, { replace: true });
  };

  const messageFor = (error: unknown, fallback: string): string => {
    if (error instanceof ApiError) {
      if (error.code === "limit_reached") return error.message;
      if (error.code === "invalid_entry") return error.message;
    }
    return fallback;
  };

  const toggle = async (row: ScanRow) => {
    setNotice(undefined);
    try {
      if (row.inAccount) {
        if (row.id) await removeCollectionEntry(row.id);
      } else {
        const url = row.collectionText ?? row.url;
        if (!url) return;
        await addCollectionEntry({ url, addedAt: row.addedAt });
      }
    } catch (error) {
      setNotice(
        messageFor(
          error,
          row.inAccount
            ? "Der Eintrag konnte nicht entfernt werden."
            : "Der Eintrag konnte nicht gespeichert werden.",
        ),
      );
    }
  };

  const rows = mergeScanRows(collection.items, cache, captures.captures);

  let state: ScansState;
  if (collection.status === "error") {
    state = { kind: "error", message: collection.error ?? "Die Sammlung ist nicht erreichbar." };
  } else if (!cacheReady || captures.status === "loading" || (collection.status === "loading" && collection.items.length === 0)) {
    state = { kind: "loading" };
  } else {
    state = { kind: "ready", rows };
  }

  return (
    <>
      {notice && (
        <p className="scanlist-notice" role="status">
          {notice}{" "}
          <button
            className="scanlist-notice-close"
            onClick={() => {
              setNotice(undefined);
              update((next) => next.delete("added"));
            }}
            type="button"
          >
            OK
          </button>
        </p>
      )}
      <ScansView
        limit={collection.limit}
        onAdd={() => navigate("/accounts/collections/scans/new")}
        onLogin={() => navigate(`/auth/start?returnTo=${encodeURIComponent("/accounts/collections/scans")}`)}
        onOpen={(row) => {
          if (row.tagId) navigate(`/tag/${row.tagId}`);
        }}
        onRemoveCapture={(id) => void removeCapture(id)}
        onRemoveFromCache={(tagId) => {
          if (tagId) void removeScan(tagId);
        }}
        onRetry={() => void collection.reload()}
        onScopeChange={(value) =>
          update((next) => (value === "all" ? next.delete("scope") : next.set("scope", value)))
        }
        onSortChange={(value) =>
          update((next) => (value === "added" ? next.delete("sort") : next.set("sort", value)))
        }
        onToggle={(row) => void toggle(row)}
        pending={collection.pending}
        scope={scope}
        sort={sort}
        state={state}
        used={collection.used}
      />
    </>
  );
}
