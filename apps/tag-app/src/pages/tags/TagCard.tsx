import { Link } from "react-router-dom";
import type { TagListItem } from "../../api/types";

/**
 * Kachel eines TAGs (Spezifikation §5.3).
 *
 * Aufbau: Bildstreifen (bis 3 Thumbnails) oder Art-Icon, Titel + Art-Chip,
 * Meta-Zeile, Status **als Text**, Speicherbalken und Aktionen. Die ganze Zeile
 * ist über einen „stretched link" klickbar; die Aktionen liegen darüber, damit
 * keine Links ineinander verschachtelt sind.
 */

const ART_LABELS: Record<TagListItem["tagType"], string> = {
  redirect: "Weiterleitung",
  text: "Text",
  content: "Inhalte",
  "lost-found": "Lost & Found",
  event: "Veranstaltung",
};

const ART_ICONS: Record<TagListItem["tagType"], string> = {
  redirect: "↗",
  text: "¶",
  content: "▤",
  "lost-found": "⌕",
  event: "⚑",
};

const STATUS_LABELS: Record<TagListItem["status"], string> = {
  draft: "Zahlung offen",
  active: "aktiv",
  dormant: "Test-Slot belegt",
  limited: "Test beendet",
  expired: "abgelaufen",
  deletion_pending: "Löschung läuft",
  suspended: "gesperrt",
};

const TIER_LABELS: Record<TagListItem["tier"], string> = {
  free: "Free",
  starter: "Starter",
  standard: "Standard",
  comfort: "Comfort",
  premium: "Premium",
  all: "All Inclusive",
};

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 MB";
  const format = (amount: number, unit: string) =>
    `${Number.isInteger(amount) ? amount : amount.toFixed(1).replace(".", ",")} ${unit}`;

  const mb = value / 1_000_000;
  if (mb < 1000) return format(mb < 10 ? mb : Math.round(mb), "MB");
  const gb = mb / 1000;
  return format(gb < 10 ? gb : Math.round(gb), "GB");
}

export function formatDate(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(parsed));
}

/** Füllstand in Prozent (0–100); ohne Grenze 0. */
export function storagePercent(item: TagListItem): number {
  const limit = item.storageLimitBytes ?? 0;
  if (limit <= 0) return 0;
  return Math.min(100, Math.round(((item.storageBytes ?? 0) / limit) * 100));
}

export function statusText(item: TagListItem): string {
  if (item.status === "draft") return "Zahlung offen";
  if (item.status === "active" && item.tier === "free" && typeof item.daysToExpiry === "number") {
    return `Free-Test · endet in ${item.daysToExpiry} ${item.daysToExpiry === 1 ? "Tag" : "Tagen"}`;
  }
  if (typeof item.daysToExpiry === "number" && item.daysToExpiry >= 0) {
    return `${STATUS_LABELS[item.status]} · noch ${item.daysToExpiry} Tage`;
  }
  if (typeof item.daysToExpiry === "number") {
    return `${STATUS_LABELS[item.status]} · seit ${Math.abs(item.daysToExpiry)} Tagen`;
  }
  return STATUS_LABELS[item.status];
}

export interface TagCardProps {
  item: TagListItem;
}

export function TagCard({ item }: TagCardProps) {
  const percent = storagePercent(item);
  const level = percent >= 100 ? "full" : percent >= 80 ? "warn" : "ok";
  const thumbs = (item.thumbs ?? []).slice(0, 3);

  return (
    <article className="tag-row" data-tag-id={item.tagId} data-status={item.status}>
      <div className={thumbs.length > 0 ? "tag-row-thumbs" : "tag-row-thumbs tag-row-thumbs--empty"} aria-hidden="true">
        {thumbs.length > 0 ? (
          thumbs.map((thumb, index) => <img alt="" key={`${thumb}-${index}`} loading="lazy" src={thumb} />)
        ) : (
          <span className="tag-row-icon">{ART_ICONS[item.tagType]}</span>
        )}
      </div>

      <div className="tag-row-main">
        <h3>
          <Link className="tag-row-title" to={`/accounts/tags/${item.tagId}`}>
            {item.displayName}
          </Link>
          <span className="chip">{ART_LABELS[item.tagType]}</span>
          <span className="chip chip--ghost">{TIER_LABELS[item.tier]}</span>
        </h3>
        <p className="tag-row-meta">
          <code>{item.tagId.toUpperCase()}</code>
          <span>erstellt am {formatDate(item.createdAt)}</span>
          <span>{item.mediaCount ?? 0} Inhalte</span>
          <span>{formatBytes(item.storageBytes ?? 0)}</span>
        </p>
        <p className="tag-row-status">{statusText(item)}</p>
        {item.storageLimitBytes ? (
          <div
            aria-label={`TAG-Speicher ${percent} Prozent belegt`}
            className={`tag-row-storage is-${level}`}
            role="img"
          >
            <span style={{ width: `${percent}%` }} />
          </div>
        ) : null}
      </div>

      <div className="tag-row-actions">
        <Link className="button button-secondary" to={`/accounts/tags/${item.tagId}`}>
          {item.action === "pay" ? "Zahlung abschließen" : item.action === "details" ? "Details" : "Öffnen →"}
        </Link>
        <Link className="tag-row-icon-link" to={`/accounts/tags/${item.tagId}/settings`}>
          Einstellungen
        </Link>
      </div>
    </article>
  );
}
