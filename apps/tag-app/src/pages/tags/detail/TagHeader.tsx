import { Link } from "react-router-dom";
import type { TagDetail } from "../../../api/types";
import { formatDate } from "../TagCard";

/**
 * Kopf jedes TAG-Bereichs: Brotkrumen, Name, Kennung, Status und Aktionen.
 *
 * Der Kopf wird vom `TagLayout` einmal gerendert und bleibt dadurch auf
 * Übersicht, Inhalten, Zugriff, Besitz, Einstellungen und Dashboard sichtbar.
 * Die Tab-Leiste liegt darunter in `TagTabs`.
 */

export const ART_LABELS: Record<TagDetail["tagType"], string> = {
  event: "Veranstaltung",
  content: "Inhalte",
  text: "Text",
  "lost-found": "Lost & Found",
  redirect: "Weiterleitung",
};

export const TIER_LABELS: Record<TagDetail["tier"], string> = {
  free: "Free",
  starter: "Starter",
  standard: "Standard",
  comfort: "Comfort",
  premium: "Premium",
  all: "All Inclusive",
};

export const STATUS_LABELS: Record<TagDetail["status"], string> = {
  draft: "Zahlung offen",
  active: "aktiv",
  dormant: "Test-Slot belegt",
  limited: "Test beendet",
  expired: "abgelaufen",
  deletion_pending: "Löschung läuft",
  suspended: "gesperrt",
};

export interface TagBanner {
  tone: "warn" | "danger" | "info";
  text: string;
  action: { href: string; label: string } | null;
}

/** Status-Hinweis, der über allen TAG-Bereichen steht. */
export function bannerFor(detail: TagDetail): TagBanner | null {
  if (detail.status === "draft") {
    return {
      tone: "warn",
      text: "Zahlung offen – der TAG geht live, sobald bezahlt ist.",
      action: { href: "/accounts/payments", label: "Bezahlen" },
    };
  }
  if (detail.status === "limited" || detail.status === "expired") {
    return {
      tone: "warn",
      text: "Die Laufzeit ist beendet. Inhalte bleiben lesbar, neue Uploads sind gesperrt.",
      action: { href: "/tarife", label: "Verlängern" },
    };
  }
  if (detail.status === "suspended") {
    return {
      tone: "danger",
      text: "Dieses TAG ist gesperrt. Bitte wende dich an den Support.",
      action: null,
    };
  }
  if (detail.status === "dormant") {
    return {
      tone: "info",
      text: "Test-Slot belegt – der TAG wird aktiv, sobald der Slot frei ist.",
      action: { href: "/tarife", label: "Freischalten" },
    };
  }
  return null;
}

export function TagHeader({ detail }: { detail: TagDetail }) {
  return (
    <>
      <nav aria-label="Brotkrumen" className="detail-breadcrumb">
        <Link to="/accounts/tags">← Meine Tags</Link>
      </nav>

      <header className="detail-head">
        <div>
          <p className="eyebrow">
            {ART_LABELS[detail.tagType]} · erstellt am {formatDate(detail.createdAt)}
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
    </>
  );
}
