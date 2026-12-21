import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AUTH_START } from "../routes";
import { sanitizeReturnTo } from "../session/pkce";
import { useSession } from "../session/useSession";

/**
 * Auth-Gate der Verwaltung (Spezifikation §3, Rendering-Spez §2.3).
 *
 * Ohne gültige Sitzung wird **nicht** gerendert, sondern auf `/auth/start`
 * umgeleitet – mit dem aktuellen Pfad als `returnTo`. Die Prüfung ist lokal
 * (Token vorhanden und nicht abgelaufen); ein ungültiges Token fällt beim
 * ersten API-Aufruf auf und wird dort abgemeldet.
 */

/** Ziel-Pfad für die Anmeldung inklusive Rücksprung. */
export function startPathFor(location: { pathname: string; search: string }): string {
  const returnTo = sanitizeReturnTo(`${location.pathname}${location.search}`);
  return `${AUTH_START}?returnTo=${encodeURIComponent(returnTo)}`;
}

export interface RequireSessionProps {
  children: ReactNode;
  /** Optionales Ziel, wenn kein `returnTo` aus der aktuellen Route sinnvoll ist. */
  returnTo?: string;
}

export function RequireSession({ children, returnTo }: RequireSessionProps) {
  const location = useLocation();
  const { status } = useSession();

  if (status === "authenticated") return <>{children}</>;

  const target = returnTo
    ? `${AUTH_START}?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`
    : startPathFor(location);

  return <Navigate replace to={target} />;
}
