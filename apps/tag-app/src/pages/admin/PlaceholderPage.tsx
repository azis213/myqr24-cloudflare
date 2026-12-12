import type { ReactNode } from "react";

/**
 * Platzhalterseite für Etappen, die noch nicht gebaut sind.
 *
 * Sie nennt die Etappe aus dem Umsetzungsplan, damit auf Staging sichtbar ist,
 * was hier entsteht – und erfindet keine Inhalte.
 */
export interface PlaceholderPageProps {
  eyebrow: string;
  title: string;
  description: string;
  etappe: string;
  children?: ReactNode;
}

export function PlaceholderPage({ eyebrow, title, description, etappe, children }: PlaceholderPageProps) {
  return (
    <section className="admin-page" data-placeholder="true">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p>{description}</p>
      <p className="admin-note">
        Etappe <strong>{etappe}</strong> des Umsetzungsplans. Diese Seite zeigt bereits die Struktur;
        die Inhalte folgen im nächsten Schritt.
      </p>
      {children}
    </section>
  );
}
