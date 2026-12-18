/**
 * Abmelden und anschließend zur öffentlichen Startseite wechseln.
 *
 * `signOut` leert die Sitzung lokal, bevor es die IdP-Sitzung beendet. Ein
 * Fehler im Netzaufruf darf den Wechsel nicht verhindern – sonst bliebe der
 * Nutzer auf einer Verwaltungsseite, die sofort wieder zur Anmeldung führt.
 * Deshalb steht der Wechsel in `finally`.
 */
export async function signOutToHome(
  signOut: () => Promise<void>,
  navigateHome: () => void,
): Promise<void> {
  try {
    await signOut();
  } catch {
    // IdP nicht erreichbar: lokal ist die Sitzung bereits geleert.
  } finally {
    navigateHome();
  }
}
