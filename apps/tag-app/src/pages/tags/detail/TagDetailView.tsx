import { Link } from "react-router-dom";
import type { TagDashboard, TagDetail } from "../../../api/types";
import { GROUP_LABELS } from "../groupTags";
import { formatDate } from "../TagCard";
import { StructurePanel } from "./structure/StructurePanel";
import { structureFor } from "./structure/structure";
import "../../../styles/detail.css";

/**
 * TAG-Übersicht (Umsetzungsplan T6, Spezifikation §7).
 *
 * Kopf, Unter-Navigation und die Struktur-Panels der TAG-Art. Die Panels laden
 * **keine** Inhalte: sie zeigen das Gerüst, das später durch das Rendering
 * ersetzt wird (Umsetzungsplan §8.8).
 */

const ART_LABELS: Record<TagDetail["art"], string> = {
  event: "Veranstaltung",
  "content-vault": "Content Vault",
  "lost-found": "Lost & Found",
  "dynamic-link": "Dynamic Link",
};

const TIER_LABELS: Record<TagDetail["tier"], string> = {
  free: "Free",
  starter: "Starter",
  standard: "Standard",
  comfort: "Comfort",
  premium: "Premium",
  all: "All Inclusive",
};

const STATUS_LABELS: Record<TagDetail["status"], string> = {
  draft: "Zahlung offen",
  active: "aktiv",
  dormant: "Test-Slot belegt",
  limited: "Test beendet",
  expired: "abgelaufen",
  deletion_pending: "Löschung läuft",
  suspended: "gesperrt",
};

const NAV: Array<{ key: string; label: string; href: string }> = [
  { key: "overview", label: "Übersicht", href: "" },
  { key: "content", label: "Inhalte", href: "/content" },
  { key: "access", label: "Zugriff", href: "/access" },
  { key: "ownership", label: "Besitz", href: "/ownership" },
  { key: "settings", label: "Einstellungen", href: "/settings" },
];

export interface TagDetailViewProps {
  detail: TagDetail;
  dashboard?: TagDashboard;
}

export function TagDetailView({ detail, dashboard }: TagDetailViewProps) {
  const panels = structureFor(detail.art);
  const percent =
    dashboard?.storageLimitBytes && dashboard.storageLimitBytes > 0
      ? Math.min(100, Math.round(((dashboard.storageBytes ?? 0) / dashboard.storageLimitBytes) * 100))
      : 0;

  const banner =
    detail.status === "draft"
      ? { tone: "warn", text: "Zahlung offen – der TAG geht live, sobald bezahlt ist.", action: { href: "/accounts/payments", label: "Bezahlen" } }
      : detail.status === "limited" || detail.status === "expired"
        ? { tone: "warn", text: "Die Laufzeit ist beendet. Inhalte bleiben lesbar, neue Uploads sind gesperrt.", action: { href: "/tarife", label: "Verlängern" } }
        : detail.status === "suspended"
          ? { tone: "danger", text: "Dieses TAG ist gesperrt. Bitte wende dich an den Support.", action: null }
          : detail.status === "dormant"
            ? { tone: "info", text: "Test-Slot belegt – der TAG wird aktiv, sobald der Slot frei ist.", action: { href: "/tarife", label: "Freischalten" } }
            : null;

  return (
    <section className="admin-page detail-page">
      <nav aria-label="Brotkrumen" className="detail-breadcrumb">
        <Link to="/accounts/tags">← Meine Tags</Link>
      </nav>

      <header className="detail-head">
        <div>
          <p className="eyebrow">
            {ART_LABELS[detail.art]} · erstellt am {formatDate(detail.createdAt)}
          </p>
          <h1>{detail.displayName}</h1>
          {detail.subtitle && <p className="detail-subtitle">{detail.subtitle}</p>}
          <p className="detail-meta">
            <code>{detail.tagId.toUpperCase()}</code>
            <span className="chip">{STATUS_LABELS[detail.status]}</span>
            <span className="chip chip--ghost">{TIER_LABELS[detail.tier]}</span>
            <span className="chip chip--ghost">{detail.region === "world" ? "Global" : "Europa"}</span>
          </p>
          <p className="detail-validity">
            {detail.validUntil
              ? `gültig bis ${formatDate(detail.validUntil)}${typeof detail.daysToExpiry === "number" ? ` · noch ${detail.daysToExpiry} Tage` : ""}`
              : "Laufzeit wird beim Kauf festgelegt"}
          </p>
        </div>
        <div className="detail-actions">
          <Link className="button button-primary" to={`/accounts/tags/${detail.tagId}/preview`}>
            Vorschau
          </Link>
          <Link className="button button-secondary" to={`/accounts/tags/${detail.tagId}/settings`}>
            Einstellungen
          </Link>
        </div>
      </header>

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

      <nav aria-label="TAG-Navigation" className="detail-nav">
        <ul>
          {NAV.map((entry) => (
            <li key={entry.key}>
              <Link
                aria-current={entry.key === "overview" ? "page" : undefined}
                className={entry.key === "overview" ? "is-active" : undefined}
                to={`/accounts/tags/${detail.tagId}${entry.href}`}
              >
                {entry.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="detail-grid" data-structure-page="true">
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
    </section>
  );
}
