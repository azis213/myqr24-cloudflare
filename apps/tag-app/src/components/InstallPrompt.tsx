import { installCopy, type InstallPlatform, type InstallState } from "../pwa/installState";

export interface InstallPromptProps {
  /** Zustand aus `useInstallPrompt`; die Komponente selbst hat keinen DOM-Zugriff. */
  state: InstallState;
  /** Plattform aus `useInstallPrompt`; steuert die Anleitung der manuellen Wege. */
  platform?: InstallPlatform;
  /** Wird nur im Zustand `promptable` angeboten. */
  onInstall?: () => void;
}

/**
 * Installationshinweis der TAG-App.
 *
 * Die Komponente ist bewusst zustandslos: Sie rendert ausschließlich, was
 * `resolveInstallState` entschieden hat. Ist die App bereits installiert,
 * erscheint **nichts** — eine Schaltfläche „App installieren“ wäre dort ein
 * Versprechen, das Chrome nicht einlösen kann (siehe `installState.ts`).
 * Den kompakten Zustand auf jeder Seite zeigt stattdessen `InstallStatus`.
 */
export function InstallPrompt({ state, platform = "android", onInstall }: InstallPromptProps) {
  if (state === "installed") {
    return null;
  }

  const copy = installCopy(state, platform);

  return (
    <section className={`install-panel install-panel-${state}`} aria-label={copy.headline}>
      <div className="install-panel-head">
        <p className="eyebrow">Installation</p>
        <h2>{copy.headline}</h2>
      </div>
      <p>{copy.hint}</p>

      {copy.steps.length > 0 && (
        <ol className="install-steps">
          {copy.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}

      {state === "promptable" && onInstall && (
        <button className="button button-primary" onClick={onInstall} type="button">
          App installieren
        </button>
      )}
    </section>
  );
}
