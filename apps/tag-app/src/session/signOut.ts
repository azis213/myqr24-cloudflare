/**
 * Abmelden aus der Verwaltung: erst zur Startseite, dann Sitzung beenden.
 *
 * Der Klick navigiert nur nach `/` und markiert die Absicht im Router-State
 * (`SIGN_OUT_STATE`). Erst der Wächter `SignOutOnHome` führt `signOut()` aus –
 * also **nachdem** `/` gerendert ist. Ohne diese Reihenfolge leert `signOut`
 * die Sitzung, während noch eine `/accounts`-Route aktiv ist; die Guard-Route
 * rendert dann `/auth/start`, und die IdP-Weiterleitung überschreibt den
 * SPA-Wechsel.
 */

/** Marker im Router-State: „auf `/` abmelden". */
export const SIGN_OUT_STATE = { signOut: true } as const;

export interface SignOutLocationState {
  signOut: true;
}

/** Prüft den Router-State unabhängig von seiner Herkunft. */
export function isSignOutRequest(state: unknown): state is SignOutLocationState {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { signOut?: unknown }).signOut === true
  );
}
