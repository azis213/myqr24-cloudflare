import { useCallback, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useParams } from "react-router-dom";
import type { TagDetail } from "../../../api/types";
import { fetchTag } from "../../../api/tags";
import { ApiError } from "../../../api/client";
import { AdminPage } from "../../../app/AdminPage";
import { bannerFor, TagHeader } from "./TagHeader";
import { TagTabs } from "./TagTabs";
import "../../../styles/detail.css";

/**
 * Rahmen aller TAG-Bereiche (Übersicht, Inhalte, Zugriff, Besitz, Einstellungen,
 * Dashboard).
 *
 * Der TAG wird **einmal** geladen; Kopf, Status-Hinweis und Tab-Leiste bleiben
 * beim Wechsel sichtbar. Die Bereiche selbst holen nur ihre eigenen Daten.
 * `/preview` liegt außerhalb dieses Rahmens (Vorschau ohne Verwaltungs-Tabs).
 */

export interface TagContext {
  detail: TagDetail;
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; detail: TagDetail }
  | { kind: "error"; message: string };

const SECTION_TITLES: Record<string, string> = {
  "/access": "Zugriff",
  "/content": "TAG-Inhalte",
  "/ownership": "Besitz & Übergabe",
  "/settings": "TAG-Einstellungen",
  "/dashboard": "TAG-Dashboard",
};

function titleFor(pathname: string, tagId: string): string {
  const suffix = pathname.slice(`/accounts/tags/${tagId}`.length);
  return SECTION_TITLES[suffix] ?? "TAG";
}

export function TagLayout({ loadTag = fetchTag }: { loadTag?: typeof fetchTag }) {
  const { tagId = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  const reload = useCallback(() => {
    const controller = { cancelled: false };
    setState({ kind: "loading" });
    void (async () => {
      try {
        const detail = await loadTag(tagId);
        if (!controller.cancelled) setState({ kind: "ready", detail });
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
  }, [tagId, loadTag]);

  useEffect(() => reload(), [reload]);

  if (state.kind === "loading") {
    return (
      <AdminPage title="TAG">
        <section className="admin-page detail-page">
          <nav aria-label="Brotkrumen" className="detail-breadcrumb">
            <Link to="/accounts/tags">← Meine Tags</Link>
          </nav>
          <p aria-busy="true">TAG wird geladen …</p>
        </section>
      </AdminPage>
    );
  }

  if (state.kind === "error") {
    return (
      <AdminPage title="TAG">
        <section className="admin-page detail-page">
          <nav aria-label="Brotkrumen" className="detail-breadcrumb">
            <Link to="/accounts/tags">← Meine Tags</Link>
          </nav>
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
      </AdminPage>
    );
  }

  const { detail } = state;
  return <TagLayoutView detail={detail} />;
}

/**
 * Rahmen ohne Datenabruf: Kopf, Banner, Tabs und `<Outlet/>`.
 *
 * Getrennt vom ladenden `TagLayout`, damit die Ansicht ohne Effekte testbar ist.
 */
export function TagLayoutView({ detail }: { detail: TagDetail }) {
  const location = useLocation();
  const banner = bannerFor(detail);

  return (
    <AdminPage title={titleFor(location.pathname, detail.tagId)}>
      <section className="admin-page detail-page">
        <TagHeader detail={detail} />

        {banner && (
          <aside className={`detail-banner is-${banner.tone}`} role="status">
            <p>{banner.text}</p>
            {banner.action && (
              <Link className="button button-secondary" to={banner.action.href}>
                {banner.action.label}
              </Link>
            )}
          </aside>
        )}

        <TagTabs tagId={detail.tagId} tagType={detail.tagType} />

        <Outlet context={{ detail } satisfies TagContext} />
      </section>
    </AdminPage>
  );
}
