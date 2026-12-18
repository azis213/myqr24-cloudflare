import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { TagDashboard, TagDetail } from "../../../api/types";
import { fetchDashboard, fetchTag } from "../../../api/tags";
import { ApiError } from "../../../api/client";
import { TagDetailView } from "./TagDetailView";

/**
 * Lädt Kopf und Kennzahlen eines TAGs (Umsetzungsplan T6).
 *
 * Zwei Anfragen, beide `no-store`; fremde TAGs antworten `404` und werden als
 * neutrale Meldung gezeigt. Die Struktur-Panels selbst brauchen keine Daten.
 */

type State =
  | { kind: "loading" }
  | { kind: "ready"; detail: TagDetail; dashboard?: TagDashboard }
  | { kind: "error"; message: string };

export interface TagDetailPageProps {
  loadTag?: typeof fetchTag;
  loadDashboard?: typeof fetchDashboard;
}

export function TagDetailPage({ loadTag = fetchTag, loadDashboard = fetchDashboard }: TagDetailPageProps) {
  const { tagId = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  const reload = useCallback(() => {
    const controller = { cancelled: false };
    setState({ kind: "loading" });
    void (async () => {
      try {
        const detail = await loadTag(tagId);
        let dashboard: TagDashboard | undefined;
        try {
          dashboard = await loadDashboard(tagId);
        } catch {
          // Kennzahlen sind optional; die Struktur bleibt bedienbar.
          dashboard = undefined;
        }
        if (!controller.cancelled) setState({ kind: "ready", detail, ...(dashboard ? { dashboard } : {}) });
      } catch (error) {
        if (controller.cancelled) return;
        setState({
          kind: "error",
          message:
            error instanceof ApiError && error.status === 404
              ? "Dieses TAG wurde nicht gefunden oder gehört zu einem anderen Konto."
              : "Das TAG konnte nicht geladen werden.",
        });
      }
    })();
    return () => {
      controller.cancelled = true;
    };
  }, [tagId, loadTag, loadDashboard]);

  useEffect(() => reload(), [reload]);

  if (state.kind === "loading") {
    return (
      <section className="admin-page detail-page">
        <p aria-busy="true">TAG wird geladen …</p>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section className="admin-page detail-page">
        <div role="alert">
          <p>{state.message}</p>
          <div className="detail-actions">
            <button className="button button-secondary" onClick={() => void reload()} type="button">
              Erneut versuchen
            </button>
            <Link className="button button-secondary" to="/accounts/tags">
              Zu meinen TAGs
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return <TagDetailView dashboard={state.dashboard} detail={state.detail} />;
}
