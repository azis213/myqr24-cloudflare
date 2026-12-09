import { describe, expect, it } from "vitest";
import {
  INSTALL_COPY,
  INSTALL_STATUS,
  installCopy,
  isIosSafariUserAgent,
  isIosUserAgent,
  isWebViewUserAgent,
  resolveInstallState,
  resolvePlatform,
  type InstallState,
} from "./installState";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36";
const FACEBOOK_ANDROID = `${ANDROID_WEBVIEW} [FB_IAB/FB4A;FBAV/430.0.0.0.0;]`;
const INSTAGRAM_ANDROID =
  "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Instagram 300.0.0.0.0 Android";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0";
const ANDROID_SAMSUNG =
  "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36";
const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const IOS_WEBVIEW =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const DESKTOP_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";

describe("isWebViewUserAgent", () => {
  it("erkennt Android-WebView und In-App-Browser", () => {
    expect(isWebViewUserAgent(ANDROID_WEBVIEW)).toBe(true);
    expect(isWebViewUserAgent(FACEBOOK_ANDROID)).toBe(true);
    expect(isWebViewUserAgent(INSTAGRAM_ANDROID)).toBe(true);
    expect(isWebViewUserAgent(IOS_WEBVIEW)).toBe(true);
  });

  it("erkennt vollwertige Browser nicht als WebView", () => {
    // Android-Firefox hat kein "Safari/" im User-Agent und darf trotzdem kein
    // WebView sein: in Firefox ist die Installation ueber das Menue moeglich.
    expect(isWebViewUserAgent(ANDROID_CHROME)).toBe(false);
    expect(isWebViewUserAgent(ANDROID_FIREFOX)).toBe(false);
    expect(isWebViewUserAgent(ANDROID_SAMSUNG)).toBe(false);
    expect(isWebViewUserAgent(IOS_SAFARI)).toBe(false);
    expect(isWebViewUserAgent(IOS_CHROME)).toBe(false);
    expect(isWebViewUserAgent(DESKTOP_CHROME)).toBe(false);
    expect(isWebViewUserAgent(DESKTOP_SAFARI)).toBe(false);
    expect(isWebViewUserAgent("")).toBe(false);
  });
});

describe("isIosUserAgent", () => {
  it("erkennt iPhone, iPad und iPod", () => {
    expect(isIosUserAgent(IOS_SAFARI)).toBe(true);
    expect(isIosUserAgent("Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15")).toBe(true);
    expect(isIosUserAgent("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)")).toBe(true);
  });

  it("unterscheidet Android und Desktop", () => {
    expect(isIosUserAgent(ANDROID_CHROME)).toBe(false);
    expect(isIosUserAgent(DESKTOP_CHROME)).toBe(false);
    expect(isIosUserAgent(DESKTOP_SAFARI)).toBe(false);
  });
});

describe("isIosSafariUserAgent", () => {
  it("akzeptiert nur mobiles Safari als Installationsweg", () => {
    expect(isIosSafariUserAgent(IOS_SAFARI)).toBe(true);
    expect(isIosSafariUserAgent(IOS_CHROME)).toBe(false);
    expect(isIosSafariUserAgent(IOS_WEBVIEW)).toBe(false);
    expect(isIosSafariUserAgent(ANDROID_CHROME)).toBe(false);
    expect(isIosSafariUserAgent(DESKTOP_SAFARI)).toBe(false);
  });
});

describe("resolveInstallState", () => {
  it("meldet eine installierte App immer als installed", () => {
    expect(
      resolveInstallState({ standalone: true, webView: true, iosSafari: true, promptAvailable: true }),
    ).toBe("installed");
  });

  it("sperrt die Installation im WebView auch bei vorhandenem Prompt", () => {
    expect(
      resolveInstallState({ standalone: false, webView: true, iosSafari: false, promptAvailable: true }),
    ).toBe("webview");
  });

  it("bevorzugt den echten Prompt vor den manuellen Wegen", () => {
    expect(
      resolveInstallState({ standalone: false, webView: false, iosSafari: true, promptAvailable: true }),
    ).toBe("promptable");
  });

  it("faellt auf iOS-Safari und sonst auf das Browsermenue zurueck", () => {
    expect(
      resolveInstallState({ standalone: false, webView: false, iosSafari: true, promptAvailable: false }),
    ).toBe("ios-manual");
    expect(
      resolveInstallState({ standalone: false, webView: false, iosSafari: false, promptAvailable: false }),
    ).toBe("browser-menu");
  });
});

describe("INSTALL_COPY", () => {
  it("bietet fuer jeden Zustand einen Text ohne Installationsschritte im Regelfall", () => {
    expect(INSTALL_COPY.promptable.steps).toHaveLength(0);
    expect(INSTALL_COPY.installed.steps).toHaveLength(0);
    expect(INSTALL_COPY.installed.hint.length).toBeGreaterThan(0);
  });

  it("nennt im Browsermenue-Fall die WebAPK-Reste als Ursache", () => {
    // Betriebsbefund: Icon geloescht, WebAPK-Registrierung blieb, Chrome bietet
    // keine Installation mehr an. Die Anleitung muss genau diesen Weg zeigen.
    const steps = INSTALL_COPY["browser-menu"].steps.join(" | ");
    expect(steps).toContain("App-Übersicht");
    expect(steps).toContain("chrome://webapks");
    expect(steps).toContain("Website-Daten");
  });
});

describe("resolvePlatform", () => {
  it("erkennt Android, iOS und Desktop", () => {
    expect(resolvePlatform(ANDROID_CHROME)).toBe("android");
    expect(resolvePlatform(IOS_SAFARI)).toBe("ios");
    expect(resolvePlatform(IOS_CHROME)).toBe("ios");
    expect(resolvePlatform(DESKTOP_CHROME)).toBe("desktop");
    expect(resolvePlatform(DESKTOP_SAFARI)).toBe("desktop");
    expect(resolvePlatform("")).toBe("desktop");
  });

  it("behandelt das iPad im Desktop-Modus als iOS", () => {
    // iPadOS 13+ meldet sich als Macintosh; ohne diese Angabe bekaeme das iPad
    // die Desktop-Anleitung, obwohl dort nur Safari installieren kann.
    expect(resolvePlatform(DESKTOP_SAFARI, { ipadDesktopMode: true })).toBe("ios");
  });
});

describe("installCopy", () => {
  it("fuehrt auf dem Desktop ueber die Adressleiste", () => {
    const copy = installCopy("browser-menu", "desktop");

    expect(copy.steps.join(" | ")).toContain("Adressleiste");
    expect(copy.steps.join(" | ")).not.toContain("chrome://webapks");
    expect(copy.hint).toContain("eigenen Fenster");
  });

  it("verweist auf iOS auf Safari statt auf Chrome", () => {
    const copy = installCopy("browser-menu", "ios");

    expect(copy.steps.join(" | ")).toContain("Safari");
    expect(copy.steps.join(" | ")).not.toContain("chrome://webapks");
  });

  it("laesst die uebrigen Zustaende plattformunabhaengig", () => {
    // iOS-Safari hat einen eigenen Zustand; dort darf die Plattform nichts
    // verschieben.
    expect(installCopy("ios-manual", "desktop")).toEqual(installCopy("ios-manual", "ios"));
    expect(installCopy("installed", "desktop")).toEqual(INSTALL_COPY.installed);
  });
});

describe("INSTALL_STATUS", () => {
  it("beschreibt jeden Zustand mit Text und Farbton", () => {
    const states: InstallState[] = ["installed", "promptable", "ios-manual", "webview", "browser-menu"];

    for (const state of states) {
      expect(INSTALL_STATUS[state].label.length).toBeGreaterThan(0);
      expect(["ok", "info", "warn"]).toContain(INSTALL_STATUS[state].tone);
    }
  });

  it("meldet die installierte App als Erfolg und die manuellen Wege als Handlungsbedarf", () => {
    expect(INSTALL_STATUS.installed.tone).toBe("ok");
    expect(INSTALL_STATUS.promptable.tone).toBe("ok");
    expect(INSTALL_STATUS["browser-menu"].tone).toBe("warn");
    expect(INSTALL_STATUS.webview.tone).toBe("warn");
  });
});
