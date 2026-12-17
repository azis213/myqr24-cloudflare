import { useCallback, useEffect, useSyncExternalStore, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAccountScans } from "../../features/scans/useAccountScans";
import { removeScanFromAccount, saveScanToAccount } from "../../features/scans/accountScans";
import { mergeScanRows, parseScanRowSort, parseScanScope } from "../../features/scans/scanRows";
import {
  loadScans,
  removeScan,
  scanSnapshot,
  subscribeScans,
} from "../../features/tagAccess/scanStore";
import { ScansView, type ScansState } from "./ScansView";

/**
 * „Meine Scans" im Konto (`/tags/scans`, Spezifikation 1.7, §3.7).
 *
 * Liest **zuerst** die Account-Merkliste, ergänzt sie um den Geräte-Cache und
 * zeigt beides gemeinsam. Der Cache darf unvollständig sein: Ein Account-Eintrag
 * ohne lokalen Scan bleibt sichtbar, nur ohne Scan-/Öffnungszeit.
 */
export function ScansPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const account = useAccountScans();
  const cache = useSyncExternalStore(subscribeScans, scanSnapshot, scanSnapshot);
  const [cacheReady, setCacheReady] = useState(false);
  const [notice, setNotice] = useState<string>();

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

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(params);
      mutate(next);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const toggle = async (tagId: string, inAccount: boolean, scanUrl: string, addedAt: string) => {
    setNotice(undefined);
    try {
      if (inAccount) {
        await removeScanFromAccount(tagId);
      } else if (scanUrl) {
        await saveScanToAccount({ tagId, scanUrl, addedAt });
      } else {
        setNotice("Für diesen TAG fehlt der Scan-Link – bitte erneut scannen.");
      }
    } catch {
      setNotice(
        inAccount
          ? "Der TAG konnte nicht aus dem Konto entfernt werden."
          : "Der TAG konnte nicht im Konto gespeichert werden.",
      );
    }
  };

  const rows = mergeScanRows(account.items, cache);

  let state: ScansState;
  if (account.status === "error") {
    state = { kind: "error", message: account.error ?? "Die Merkliste ist nicht erreichbar." };
  } else if (!cacheReady || (account.status === "loading" && account.items.length === 0)) {
    state = { kind: "loading" };
  } else {
    state = { kind: "ready", rows };
  }

  return (
    <>
      {notice && <p className="scanlist-notice" role="alert">{notice}</p>}
      <ScansView
        onLogin={() => navigate(`/auth/start?returnTo=${encodeURIComponent("/tags/scans")}`)}
        onOpen={(tagId) => navigate(`/tag/${tagId}`)}
        onRemoveFromCache={(tagId) => {
          void removeScan(tagId);
        }}
        onRetry={() => {
          void account.reload();
        }}
        onScopeChange={(value) =>
          update((next) => (value === "all" ? next.delete("scope") : next.set("scope", value)))
        }
        onSortChange={(value) =>
          update((next) => (value === "added" ? next.delete("sort") : next.set("sort", value)))
        }
        onToggle={(row) => void toggle(row.tagId, row.inAccount, row.scanUrl, row.addedAt)}
        pending={account.pending}
        scope={scope}
        sort={sort}
        state={state}
      />
    </>
  );
}
