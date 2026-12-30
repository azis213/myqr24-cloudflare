import { Link } from "react-router-dom";
import type { TagListItem } from "../../api/types";
import { tagTypeIcon, tagTypeLabel } from "./tagTypeLabels";

/**
 * Kachel eines TAGs (Spezifikation §5.3).
 *
 * Aufbau: Bildstreifen (bis 3 Thumbnails) oder Art-Icon, Titel + Art-Chip,
 * Meta-Zeile, Status **als Text**, Speicherbalken und **eine** Aktion:
 * das Zahnrad für die Einstellungen. Die ganze Zeile ist über einen
 * „stretched link“ klickbar; das Zahnrad liegt darüber, damit keine Links
 * ineinander verschachtelt sind (Spezifikation §5.3, AC-TAG-94…96).
 */

const STATUS_LABELS: Record<TagListItem["status"], string> = {
  draft: "Zahlung offen",
  active: "aktiv",
  dormant: "Test-Slot belegt",
  limited: "Test beendet",
  expired: "abgelaufen",
  deletion_pending: "Löschung läuft",
  deactivated: "pausiert",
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
          <span className="tag-row-icon">{tagTypeIcon(item.tagType)}</span>
        )}
      </div>

      <div className="tag-row-main">
        <h3>
          <Link className="tag-row-title" to={`/accounts/tags/${item.tagId}`}>
            {item.displayName}
          </Link>
          <span className="chip">{tagTypeLabel(item.tagType)}</span>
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
        <Link
          aria-label="Einstellungen"
          className="tag-row-icon-link"
          title="Einstellungen"
          to={`/accounts/tags/${item.tagId}/settings`}
        >
          <svg aria-hidden="true" className="tag-row-icon-glyph" viewBox="0 0 24 24">
            <path
              d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39 1a7 7 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42H9.11a.5.5 0 0 0-.5.42l-.36 2.54a7 7 0 0 0-1.62.94l-2.39-1a.5.5 0 0 0-.61.22L1.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-1a7 7 0 0 0 1.62.94l.36 2.54a.5.5 0 0 0 .5.42h3.84a.5.5 0 0 0 .5-.42l.36-2.54a7 7 0 0 0 1.62-.94l2.39 1a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64ZM12 15.5A3.5 3.5 0 1 1 15.5 12 3.5 3.5 0 0 1 12 15.5Z"
              fill="currentColor"
            />
          </svg>
        </Link>
      </div>
    </article>
  );
}
