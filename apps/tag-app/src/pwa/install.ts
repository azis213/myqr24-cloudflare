import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isIosSafariUserAgent,
  isWebViewUserAgent,
  resolveInstallState,
  resolvePlatform,
  type InstallPlatform,
  type InstallState,
} from "./installState";

/**
 * Browser-Anbindung für die Installation der TAG-App.
 *
 * Die Entscheidungslogik liegt bewusst in `installState.ts` (reine Funktionen,
 * ohne DOM testbar). Hier steht nur, was wirklich Browser-Zugriff braucht:
 * `matchMedia`, `navigator.userAgent`, `beforeinstallprompt` und `appinstalled`.
 */

/**
 * Das Ereignis `beforeinstallprompt` ist nicht standardisiert und fehlt in den
 * DOM-Typen von TypeScript.
 */
export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: readonly string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface InstallController {
  /** Abgeleiteter Zustand für die Darstellung. */
  state: InstallState;
  /** Plattform, die über den Installationsweg entscheidet (Anleitung, Menüpfad). */
  platform: InstallPlatform;
  /** Löst den abgefangenen Browser-Dialog aus; ohne Ereignis `unavailable`. */
  install: () => Promise<InstallOutcome>;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;

  const displayMode =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;

  // iOS meldet die installierte Web-App nur über `navigator.standalone`.
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  return Boolean(displayMode) || iosStandalone;
}

/**
 * iPadOS 13+ meldet sich als "Macintosh"; erst `maxTouchPoints` verrät das
 * Touch-Display. Ohne diese Prüfung bekäme ein iPad die Android-Anleitung.
 */
function isIpadDesktopMode(): boolean {
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/**
 * Beobachtet den Installationszustand der aktuellen Seite.
 *
 * `beforeinstallprompt` wird mit `preventDefault()` abgefangen: Chrome zeigt
 * dann kein eigenes Banner, und die App kann selbst den passenden Zeitpunkt
 * wählen. Ohne dieses Abfangen wäre ein eigener Button wirkungslos.
 */
export function useInstallPrompt(): InstallController {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(detectStandalone);

  const userAgent = navigator.userAgent;
  const webView = isWebViewUserAgent(userAgent);
  // Auf dem iPad im Desktop-Modus greift die UA-Erkennung nicht; dort ist
  // Safari der einzige Browser mit Installationsweg, Chrome & Co. nicht.
  const iosSafari =
    isIosSafariUserAgent(userAgent) ||
    (isIpadDesktopMode() && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent));
  const platform = resolvePlatform(userAgent, { ipadDesktopMode: isIpadDesktopMode() });

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;

    const query = window.matchMedia("(display-mode: standalone)");
    const update = () => setStandalone(detectStandalone());

    // Ändert sich, sobald die App aus dem installierten Fenster heraus startet.
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setPrompt(null);
      setStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (!prompt) return "unavailable";

    await prompt.prompt();
    const choice = await prompt.userChoice;
    // Ein Ereignis ist nur einmal verwendbar.
    setPrompt(null);
    return choice.outcome;
  }, [prompt]);

  const state = useMemo(
    () =>
      resolveInstallState({
        standalone,
        webView,
        iosSafari,
        promptAvailable: prompt !== null,
      }),
    [standalone, webView, iosSafari, prompt],
  );

  return { state, install, platform };
}
