/**
 * Transport-Policy für origin-lose Clients (Muster C, Spezifikation 15.4).
 *
 * Native Apps, CLIs und Server senden weder `Origin` noch `Referer` noch
 * `Sec-Fetch-Site`. Solche Anfragen sind nicht CSRF-fähig, bleiben aber bis zu
 * einem Sicherheitsreview gesperrt (`CLIENT_TRANSPORT_POLICY = "browser-only"`).
 *
 * Die Entscheidung liegt bewusst an genau einer Stelle.
 */
import type { ClientTransportPolicy } from "../config";

export function isOriginlessRequest(request: Request): boolean {
  return (
    request.headers.get("origin") === null &&
    request.headers.get("referer") === null &&
    request.headers.get("sec-fetch-site") === null
  );
}

export function isTransportAllowed(
  request: Request,
  policy: ClientTransportPolicy,
): boolean {
  if (!isOriginlessRequest(request)) {
    return true;
  }

  return policy === "browser-and-native";
}
