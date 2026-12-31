import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { TagDashboard, TagDetail } from "../../../api/types";
import { fetchDashboard } from "../../../api/tags";
import { GROUP_LABELS } from "../groupTags";
import { TagQrPanel } from "./qr/TagQrPanel";
import { StructurePanel } from "./structure/StructurePanel";
import { structureFor } from "./structure/structure";
import type { TagContext } from "./TagLayout";

/**
 * Übersicht eines TAGs (Umsetzungsplan T6, Spezifikation §7).
 *
 * Kopf, Status-Hinweis und Tabs kommen vom `TagLayout`; hier stehen die
 * Struktur-Panels der TAG-Art und das echte Panel „QR & Link". Der QR wird erst
 * auf Klick erzeugt (kein Auto-Rendern in jeder Übersicht) und verlässt den
 * Browser nie – Download als PNG/SVG.
 */
export function TagOverview({ detail, dashboard }: { detail: TagDetail; dashboard?: TagDashboard }) {
  if (!detail.tagType) {
    return (
      <p className="admin-note">
        Dieser TAG ist <strong>undefiniert</strong>.{" "}
        <Link to={`/accounts/tags/${detail.tagId}/type`}>TAG-Typ waehlen</Link>
      </p>
    );
  }

  const panels = structureFor(detail.tagType);
  const percent =
    dashboard?.storageLimitBytes && dashboard.storageLimitBytes > 0
      ? Math.min(100, Math.round(((dashboard.storageBytes ?? 0) / dashboard.storageLimitBytes) * 100))
      : 0;

  return (
    <>
      <div className="detail-grid" data-structure-page="true">
        <TagQrPanel displayName={detail.displayName} tagId={detail.tagId} />
        {panels.map((panel) => (
          <StructurePanel
            dashboard={dashboard}
            detail={detail}
            key={panel.key}
            panel={panel}
            storagePercent={percent}
          />
        ))}
      </div>

      <p className="admin-note">
        Diese Ansicht zeigt die Struktur der TAG-Art. Inhalte (Galerie, Dokumente, Verlauf) folgen mit
        dem Rendering; Kennzahlen stammen aus <code>/dashboard</code>.
        {detail.status === "draft" ? ` · ${GROUP_LABELS.draft}` : ""}
      </p>
    </>
  );
}

/** Route der Übersicht: Kennzahlen sind optional und blockieren das Gerüst nicht. */
export function TagOverviewRoute({ loadDashboard = fetchDashboard }: { loadDashboard?: typeof fetchDashboard }) {
  const { detail } = useOutletContext<TagContext>();
  const [dashboard, setDashboard] = useState<TagDashboard>();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const value = await loadDashboard(detail.tagId);
        if (!cancelled) setDashboard(value);
      } catch {
        // Kennzahlen sind optional; die Struktur bleibt bedienbar.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail.tagId, loadDashboard]);

  return <TagOverview dashboard={dashboard} detail={detail} />;
}
