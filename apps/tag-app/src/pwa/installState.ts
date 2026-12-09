/**
 * Installierbarkeit der TAG-App: reine Entscheidungslogik ohne DOM-Zugriff.
 *
 * Warum das überhaupt gebraucht wird: Chrome bietet "App installieren" nur an,
 * wenn das Manifest vollständig ist, ein Service Worker aktiv ist und die App
 * nicht bereits als WebAPK registriert wurde. Der letzte Punkt ist die Falle im
 * Betrieb: Wird nur das Launcher-Icon entfernt, bleibt die WebAPK-Registrierung
 * in Chrome bestehen. Chrome zeigt dann weder "App installieren" noch "Zum
 * Startbildschirm hinzufügen" — die App wirkt kaputt, ist aber installiert.
 *
 * Deshalb muss die App ihren eigenen Zustand kennen und darf in diesem Fall
 * keine Installations-Aufforderung anzeigen, sondern den Ausweg erklären.
 */

/** Zustand, in dem sich die App gegenüber einer Installation befindet. */
export type InstallState =
  /** Läuft bereits als installierte App (`display-mode: standalone`). */
  | "installed"
  /** In-App-Browser/WebView: Installation ist dort nicht möglich. */
  | "webview"
  /** `beforeinstallprompt` wurde abgefangen, ein eigener Button kann ihn auslösen. */
  | "promptable"
  /** iOS-Safari: nur manuell über das Teilen-Menü. */
  | "ios-manual"
  /** Kein Ereignis verfügbar (Chrome/Android/Desktop ohne Prompt): nur Browser-Menü. */
  | "browser-menu";

/** Beobachtete Browser-Signale, aus denen der Zustand abgeleitet wird. */
export interface InstallSignals {
  /** `matchMedia("(display-mode: standalone)").matches` oder `navigator.standalone`. */
  standalone: boolean;
  /** In-App-Browser oder WebView (kein Installationsangebot möglich). */
  webView: boolean;
  /** Mobiles Safari auf iOS/iPadOS (Installation nur über das Teilen-Menü). */
  iosSafari: boolean;
  /** Ein `beforeinstallprompt`-Ereignis wurde abgefangen und ist noch nicht verbraucht. */
  promptAvailable: boolean;
}

const WEBVIEW_MARKERS = [
  "; wv)",
  "WebView",
  "FBAN",
  "FBAV",
  "FB_IAB",
  "Instagram",
  "LinkedInApp",
  "musical_ly",
  "BytedanceWebview",
  "TikTok",
  "GSA/",
  " Line/",
  "Twitter",
];

const IOS_OTHER_BROWSER_MARKERS = ["CriOS", "FxiOS", "EdgiOS", "OPiOS", "DuckDuckGo", "Mercury"];

/** Erkennt Android-WebViews und In-App-Browser anhand des User-Agents. */
export function isWebViewUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;

  if (WEBVIEW_MARKERS.some((marker) => userAgent.includes(marker))) return true;

  const isAndroid = userAgent.includes("Android");
  const isIos = /iPhone|iPad|iPod/.test(userAgent);

  // Android ohne eigene Browser-Kennung ist eine WebView; der Stock-Browser
  // meldet sich gar nicht, alte In-App-Browser als "Version/4.0".
  if (isAndroid && !/Chrome\/|Firefox\/|SamsungBrowser\/|EdgA\/|OPR\/|Opera/.test(userAgent)) {
    return true;
  }
  // Chromium-WebView ohne "; wv)": Chrome-Kennung, aber kein "Safari/".
  // (Android-Firefox hat ebenfalls kein "Safari/", aber auch kein "Chrome/".)
  if (isAndroid && /Chrome\//.test(userAgent) && !userAgent.includes("Safari/")) return true;

  // iOS: WebViews und In-App-Browser lassen "Safari/" weg.
  if (isIos && !userAgent.includes("Safari/")) return true;

  return false;
}

/** Erkennt iOS/iPadOS (inklusive iPadOS 13+, das sich als Macintosh meldet). */
export function isIosUserAgent(userAgent: string): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS im Desktop-Modus: "Macintosh; Intel Mac OS X" mit Mobilsignatur.
  return /Macintosh/.test(userAgent) && /Mobile\/\w+/.test(userAgent);
}

/** Plattform, die über den Installationsweg entscheidet. */
export type InstallPlatform = "android" | "ios" | "desktop";

/**
 * Erkennt die Zielplattform.
 *
 * `ipadDesktopMode` ist nötig, weil iPadOS 13+ sich als Macintosh ausgibt: ohne
 * diese Angabe bekäme ein iPad die Desktop-Anleitung, obwohl dort nur Safari
 * über das Teilen-Menü installiert.
 */
export function resolvePlatform(
  userAgent: string,
  options: { ipadDesktopMode?: boolean } = {},
): InstallPlatform {
  if (options.ipadDesktopMode) return "ios";
  if (isIosUserAgent(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

/** Erkennt mobiles Safari, den einzigen Browser, der auf iOS installieren kann. */
export function isIosSafariUserAgent(userAgent: string): boolean {
  if (!isIosUserAgent(userAgent)) return false;
  if (!/Safari\//.test(userAgent)) return false;
  return !IOS_OTHER_BROWSER_MARKERS.some((marker) => userAgent.includes(marker));
}

/**
 * Leitet den Installationszustand aus den Signalen ab.
 *
 * Reihenfolge ist bindend: `installed` gewinnt immer (eine installierte App darf
 * keine Installation anbieten), danach die WebView-Sperre, dann der echte
 * Prompt, zuletzt die manuellen Wege.
 */
export function resolveInstallState(signals: InstallSignals): InstallState {
  if (signals.standalone) return "installed";
  if (signals.webView) return "webview";
  if (signals.promptAvailable) return "promptable";
  if (signals.iosSafari) return "ios-manual";
  return "browser-menu";
}

/** Textbausteine je Zustand; `steps` erscheinen als geordnete Liste. */
export interface InstallCopy {
  headline: string;
  hint: string;
  steps: readonly string[];
}

export const INSTALL_COPY: Record<InstallState, InstallCopy> = {
  installed: {
    headline: "App ist installiert",
    hint: "Diese Ansicht läuft bereits als installierte App.",
    steps: [],
  },
  promptable: {
    headline: "TAG-App installieren",
    hint: "Als App auf dem Startbildschirm startet myQR24 ohne Browser-Leiste und mit eigenem Icon.",
    steps: [],
  },
  webview: {
    headline: "Im Browser öffnen",
    hint: "In-App-Browser und WebViews können keine PWA installieren. Öffne diese Adresse in Chrome oder Safari.",
    steps: [
      "Diese Adresse in Chrome (Android) oder Safari (iOS) öffnen",
      "Dort „App installieren“ bzw. „Zum Home-Bildschirm“ wählen",
      "Den Scan-Link anschließend in der installierten App nutzen",
    ],
  },
  "ios-manual": {
    headline: "Zum Home-Bildschirm hinzufügen",
    hint: "Safari auf iOS bietet keine Installations-Schaltfläche; die App wird über das Teilen-Menü abgelegt.",
    steps: [
      "Teilen-Symbol in der Symbolleiste antippen",
      "„Zum Home-Bildschirm“ wählen",
      "Mit „Hinzufügen“ bestätigen",
    ],
  },
  "browser-menu": {
    headline: "Installation über das Browsermenü",
    hint:
      "Chrome bietet aktuell keine Installations-Schaltfläche an. Häufigste Ursache: Die Seite ist bereits " +
      "als App registriert — auch wenn das Icon auf dem Startbildschirm fehlt.",
    steps: [
      "App-Übersicht öffnen (vom unteren Rand nach oben wischen) und nach „myQR24“ suchen",
      "Icon auf den Startbildschirm ziehen — die App war dann nur ausgeblendet",
      "Alternativ: Chrome → chrome://webapks → Eintrag „myQR24 TAG“ deinstallieren",
      "Ergänzend: Android-Einstellungen → Apps → „myQR24“ deinstallieren",
      "Website-Daten für app-staging.myqr24.com löschen und Chrome neu starten",
    ],
  },
};

/**
 * Anleitung für den Zustand `browser-menu` je Plattform.
 *
 * Der Fall ist der Normalfall, nicht der Fehler: Chrome zeigt
 * `beforeinstallprompt` nicht garantiert an (Engagement, Plattform, bereits
 * registrierte WebAPK). Auf dem Desktop führt der Weg über die Adressleiste, auf
 * Android über die Menüeinträge und die WebAPK-Verwaltung, auf iOS gar nicht in
 * Chrome — dort installiert nur Safari.
 */
const BROWSER_MENU_STEPS: Record<InstallPlatform, readonly string[]> = {
  android: INSTALL_COPY["browser-menu"].steps,
  desktop: [
    "In der Adressleiste rechts auf das Installations-Symbol klicken (Bildschirm mit Pfeil)",
    "Alternativ: Chrome-Menü (drei Punkte) → „App installieren“ bzw. „Seite als App installieren“",
    "Bestätigen — myQR24 startet danach in einem eigenen Fenster mit Eintrag im Startmenü",
  ],
  ios: [
    "Chrome auf iOS kann keine PWA installieren — diese Adresse in Safari öffnen",
    "Dort das Teilen-Symbol in der Symbolleiste antippen",
    "„Zum Home-Bildschirm“ wählen und mit „Hinzufügen“ bestätigen",
  ],
};

const BROWSER_MENU_HINT: Record<InstallPlatform, string> = {
  android: INSTALL_COPY["browser-menu"].hint,
  desktop:
    "Chrome bietet die Installation über die Adressleiste oder das Browsermenü an. " +
    "Die installierte App startet in einem eigenen Fenster statt in einem Tab.",
  ios: "Auf iOS ist Safari der einzige Browser mit Installationsweg; Chrome kann dort keine App ablegen.",
};

/**
 * Texte für einen Zustand auf einer Plattform.
 *
 * Ohne Plattformangabe gilt die Android-Anleitung: die WebAPK-Reste sind der
 * belegte Betriebsbefund. Die App übergibt immer die erkannte Plattform
 * (`InstallController.platform`).
 */
export function installCopy(state: InstallState, platform: InstallPlatform = "android"): InstallCopy {
  const base = INSTALL_COPY[state];
  if (state !== "browser-menu" || platform === "android") return base;

  return {
    ...base,
    hint: BROWSER_MENU_HINT[platform],
    steps: BROWSER_MENU_STEPS[platform],
  };
}

/** Farbton der Statusanzeige: grün = alles in Ordnung, orange = Handlungsbedarf. */
export type InstallTone = "ok" | "info" | "warn";

export interface InstallStatusCopy {
  label: string;
  tone: InstallTone;
}

/**
 * Kurztext für die Statuszeile im Footer.
 *
 * Anders als `InstallPrompt` verschwindet diese Anzeige nicht: Sie beantwortet
 * auf jeder Seite die Frage „Kann ich die App hier installieren — und wenn ja,
 * wie?“.
 */
export const INSTALL_STATUS: Record<InstallState, InstallStatusCopy> = {
  installed: { label: "App installiert", tone: "ok" },
  promptable: { label: "Installation möglich", tone: "ok" },
  "ios-manual": { label: "Über Teilen-Menü installieren", tone: "info" },
  webview: { label: "Installation nur im Browser", tone: "warn" },
  "browser-menu": { label: "Über Browsermenü installieren", tone: "warn" },
};
