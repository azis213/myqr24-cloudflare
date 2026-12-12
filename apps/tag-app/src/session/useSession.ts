import { useCallback, useSyncExternalStore } from "react";
import { logoutAccount } from "./accountApi";
import {
  clearSession,
  getSession,
  isExpired,
  sessionSnapshot,
  subscribeSession,
  type AccountSession,
} from "./session";

export type SessionStatus = "authenticated" | "anonymous" | "expired";

export interface SessionState {
  status: SessionStatus;
  session: AccountSession | null;
  /** Lokal abmelden und die account-app informieren. */
  signOut: () => Promise<void>;
}

/**
 * Reaktiver Zugriff auf die Benutzer-Session.
 *
 * Die Anzeige-Entscheidung hängt **nicht** an einem Netzaufruf: Ist ein Token
 * vorhanden und nicht abgelaufen, gilt der Nutzer als angemeldet. Die API
 * antwortet bei ungültigem Token mit `401`, und der Aufrufer meldet dann ab
 * (`apiFetch` in `src/api/client.ts`). So bleibt die Oberfläche sofort
 * bedienbar und ein Serverausfall blockiert die Anmeldung nicht.
 */
export function useSession(): SessionState {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot, sessionSnapshot);

  const signOut = useCallback(async () => {
    const token = getSession()?.token;
    clearSession();
    if (token) await logoutAccount(token);
  }, []);

  if (!session) return { status: "anonymous", session: null, signOut };
  if (isExpired(session)) return { status: "expired", session, signOut };
  return { status: "authenticated", session, signOut };
}
