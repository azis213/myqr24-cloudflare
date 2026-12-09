import { INSTALL_STATUS, installCopy, type InstallPlatform, type InstallState } from "../pwa/installState";

export interface InstallStatusProps {
  /** Zustand aus `useInstallPrompt`; die Komponente selbst hat keinen DOM-Zugriff. */
  state: InstallState;
  /** Plattform aus `useInstallPrompt` (steuert die Anleitung im Detailteil). */
  platform?: InstallPlatform;
  /** Wird nur im Zustand `promptable` angeboten. */
  onInstall?: () => void;
}

/**
 * Installationsstatus im Footer — auf jeder Seite sichtbar.
 *
 * Warum überhaupt hier: Der Installationszustand hängt nicht an der Startseite.
 * Wer über einen QR-Scan auf `/tag/<id>` landet, muss trotzdem sehen können, ob
 * die App installierbar ist und welcher Weg gerade gilt. Der Zustand
 * `installed` wird bewusst angezeigt (grün) und nicht versteckt: „schon
 * installiert“ ist eine Information, kein Grund zu schweigen.
 *
 * Die Anleitung steckt in einem `<details>`: Sie soll verfügbar, aber nicht
 * aufdringlich sein. Genau dieser Punkt ist im Betrieb wichtig, weil Chrome
 * `beforeinstallprompt` nicht garantiert auslöst und der Menüweg dann der
 * einzige ist.
 */
export function InstallStatus({ state, platform = "android", onInstall }: InstallStatusProps) {
  const status = INSTALL_STATUS[state];
  const copy = installCopy(state, platform);

  return (
    <div className="install-status" data-tone={status.tone}>
      <span className="install-dot" aria-hidden="true" />
      <span className="install-status-label" aria-live="polite">
        {status.label}
      </span>

      {/* Der echte Prompt braucht keine Anleitung: er ist nur ein Klick. */}
      {state === "promptable" && onInstall && (
        <button className="button button-primary install-status-button" onClick={onInstall} type="button">
          App installieren
        </button>
      )}

      {copy.steps.length > 0 && (
        <details className="install-status-details">
          <summary>Anleitung</summary>
          <div className="install-status-body">
            <p>{copy.hint}</p>
            <ol className="install-steps">
              {copy.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </details>
      )}
    </div>
  );
}
