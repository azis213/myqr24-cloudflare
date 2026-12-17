import {
  SCAN_ORIGIN,
  currentScanSignals,
  resolveScanOrigin,
  type ScanOriginSignals,
} from "../../config/scanOrigin";
import type { WlanInfo } from "./captureStore";
import { parseWifiPayload, wlanInfo } from "./wifiPayload";

/**
 * Klassifiziert einen gescannten QR-Inhalt (Spezifikation 1.9, §3.9).
 *
 * Reihenfolge: WLAN → myQR24-TAG → fremder `http(s)`-Link → Text. Alles landet
 * zuerst im Geräte-Cache; nur `http(s)` wird jemals geöffnet.
 */
export type ScanKind = "tag" | "link" | "text" | "wlan";

export interface ClassifiedScan {
  kind: ScanKind;
  /** Rohinhalt (Steuerzeichen entfernt, getrimmt). */
  raw: string;
  /** Anzeigename: Hostname, SSID oder Textvorschau. */
  label: string;
  tagId?: string;
  /** Kanonischer Scan-Link eines Plattform-TAGs. */
  scanUrl?: string;
  /** Nur `kind === "link"`. */
  url?: string;
  host?: string;
  wlan?: WlanInfo;
  /** Nur WLAN: Passwort im Klartext – niemals speichern, nur zum Kopieren. */
  wlanPassword?: string;
}

export const MAX_SCAN_LENGTH = 2048;
export const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;
const SCAN_PATH = /^\/t\/([0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})\/?$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  return /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

function platformTag(value: string, signals: ScanOriginSignals): { tagId: string; scanUrl: string } | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;

  const loopback = isLocalHost(url.hostname);
  if (loopback) {
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } else {
    const origins = new Set<string>([SCAN_ORIGIN.production, SCAN_ORIGIN.staging]);
    try {
      origins.add(resolveScanOrigin(signals));
    } catch {
      /* ohne Signale bleibt die feste Liste */
    }
    if (url.protocol !== "https:" || !origins.has(url.origin)) return null;
  }

  const tagId = SCAN_PATH.exec(url.pathname)?.[1];
  if (!tagId) return null;
  // Kanonisch: ohne Query/Fragment, damit der Cache-Link stabil bleibt.
  return { tagId, scanUrl: `${url.origin}/t/${tagId}` };
}

function previewText(value: string): string {
  const single = value.replace(/\s+/g, " ").trim();
  return single.length > 60 ? `${single.slice(0, 57)}…` : single;
}

export function classifyScan(
  raw: unknown,
  signals: ScanOriginSignals = currentScanSignals(),
): ClassifiedScan | null {
  if (typeof raw !== "string") return null;
  const value = raw.replace(CONTROL_CHARS, "").trim();
  if (value.length === 0 || value.length > MAX_SCAN_LENGTH) return null;

  const wifi = parseWifiPayload(value);
  if (wifi) {
    return {
      kind: "wlan",
      raw: value,
      label: wifi.ssid,
      wlan: wlanInfo(wifi),
      ...(wifi.password ? { wlanPassword: wifi.password } : {}),
    };
  }

  const tag = platformTag(value, signals);
  if (tag) {
    return { kind: "tag", raw: value, label: `TAG ${tag.tagId}`, ...tag };
  }

  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") {
      const host = url.hostname.replace(/^www\./, "");
      return { kind: "link", raw: value, label: host || url.hostname, url: url.toString(), host };
    }
  } catch {
    /* kein Link */
  }

  return { kind: "text", raw: value, label: previewText(value) };
}

/**
 * Text, der in die Konto-Sammlung gehört (max. 255 Zeichen): Link-URL,
 * `WLAN: <ssid>` oder der Rohtext. Ein WLAN-Passwort wird nie übernommen.
 */
export function collectionText(scan: ClassifiedScan): string | null {
  const candidate = scan.kind === "wlan"
    ? `WLAN: ${scan.wlan?.ssid ?? scan.label}`
    : scan.url ?? scan.raw;
  const value = candidate.trim();
  return value.length > 0 && value.length <= 255 ? value : null;
}
