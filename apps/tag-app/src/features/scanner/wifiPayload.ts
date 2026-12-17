import type { WlanInfo, WlanSecurity } from "./captureStore";

/**
 * WLAN-QR-Codes (Spezifikation 1.9, §3.9): `WIFI:T:WPA;S:MeinNetz;P:geheim;H:true;;`.
 *
 * Der Parser ist bewusst tolerant (unbekannte Felder ignorieren, in beliebiger
 * Reihenfolge) und beachtet die Escapes `\;`, `\,`, `\:` und `\\`. Das Passwort
 * wird zurückgegeben, damit es im Ergebnis-Screen kopiert werden kann – im
 * Cache landet es **nicht**.
 */
export interface WifiPayload {
  ssid: string;
  security: WlanSecurity;
  hidden: boolean;
  password?: string;
}

const WIFI_PREFIX = /^WIFI:/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export function isWifiPayload(raw: string): boolean {
  return WIFI_PREFIX.test(raw.trim());
}

function splitFields(body: string): string[] {
  const parts: string[] = [];
  let current = "";
  let escaped = false;
  for (const char of body) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === ";") {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

function securityOf(value: string | undefined): WlanSecurity {
  const normalized = (value ?? "").trim().toUpperCase();
  if (normalized === "NOPASS" || normalized === "") return "nopass";
  if (normalized === "WEP") return "WEP";
  if (normalized === "WPA" || normalized === "WPA2" || normalized === "WPA3" || normalized === "SAE") return "WPA";
  return "unbekannt";
}

export function parseWifiPayload(raw: string): WifiPayload | null {
  const text = raw.replace(CONTROL_CHARS, "").trim();
  if (!isWifiPayload(text)) return null;

  const fields = new Map<string, string>();
  for (const part of splitFields(text.slice(5))) {
    const separator = part.indexOf(":");
    if (separator <= 0) continue;
    const key = part.slice(0, separator).trim().toUpperCase();
    const value = part.slice(separator + 1);
    if (!fields.has(key)) fields.set(key, value);
  }

  const ssid = (fields.get("S") ?? "").trim();
  if (ssid.length === 0) return null;

  const password = fields.get("P");
  const hidden = (fields.get("H") ?? "").trim().toLowerCase() === "true";
  return {
    ssid: ssid.slice(0, 64),
    security: securityOf(fields.get("T")),
    hidden,
    ...(password ? { password } : {}),
  };
}

/** Cache-Form ohne Passwort; `hasPassword` bleibt als Hinweis erhalten. */
export function wlanInfo(payload: WifiPayload): WlanInfo {
  return {
    ssid: payload.ssid,
    security: payload.security,
    hidden: payload.hidden,
    hasPassword: Boolean(payload.password),
  };
}
