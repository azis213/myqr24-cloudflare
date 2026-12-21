/**
 * Zentrale Routen der TAG-App.
 *
 * Nur Pfade, die an mehreren Stellen vorkommen. Sie verhindern, dass ein
 * Umzug (wie `/tags` → `/accounts/tags`) an einer Stelle vergessen wird.
 */

/** Öffentliche Startseite. */
export const HOME = "/";

/** Einstieg in die Verwaltung; liegt hinter der `/accounts`-Guard-Route. */
export const ACCOUNTS_HOME = "/accounts/tags";

/** PKCE-Start; wird von der Guard-Route angesteuert. */
export const AUTH_START = "/auth/start";
