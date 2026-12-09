/**
 * Scan-Origin: die Domain, unter der der Edge Router den signierten Bootstrap
 * ausstellt.
 *
 * Warum die App das wissen muss: Ein TAG-Inhalt ist ausschließlich über
 * `/t/<tagId>` erreichbar. Der Edge Router prüft dort Range-Gate und Signatur
 * und leitet mit `mode`, `av`, `rv`, `nonce`, `exp` und `sig` auf
 * `/tag/<tagId>` um. Diese Signatur kann die App nicht selbst erzeugen — sie
 * ist bewusst einmalig (Nonce) und an den Scan-Pfad gebunden. Ein interner Link
 * auf `/tag/<tagId>` ist deshalb immer ein Fehlerpfad, auch wenn Scan-Domain und
 * App-Domain technisch zusammengehören.
 *
 * Die Zuordnung folgt `DOMAIN_RULES.md`: Production-App → Production-Scan,
 * Staging-Fassade → Staging-Scan. Entschieden wird über den Hostnamen, nicht
 * über ein Build-Flag — dasselbe Artefakt läuft damit auf beiden Fassaden.
 * `VITE_SCAN_ORIGIN` bleibt als Notausgang (z. B. Tunnel, Sonder-Deployment).
 */
export interface ScanOriginSignals {
  /** `window.location.hostname` — ohne Port. */
  hostname: string;
  /** `window.location.protocol`; nur für lokale HTTP-Ziele relevant. */
  protocol?: string;
  /** `import.meta.env.VITE_SCAN_ORIGIN`; gewinnt gegen jede Ableitung. */
  override?: string;
}

export const SCAN_ORIGIN = {
  production: "https://p.myqr24.com",
  staging: "https://s.myqr24.com",
} as const;

/**
 * Port des Edge-Router-Containers im lokalen Docker-Stack
 * (`LOCAL_EDGE_ROUTER_PORT` in `test/10-test-local`).
 */
export const LOCAL_SCAN_PORT = 8786;

const SCAN_ORIGIN_BY_APP_HOST: Readonly<Record<string, string>> = {
  "app.myqr24.com": SCAN_ORIGIN.production,
  "app-staging.myqr24.com": SCAN_ORIGIN.staging,
};

/** Routing-IDs sind 6, 8 oder 10 Zeichen lang (siehe `tagContentView.ts`). */
const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;

function withoutTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/** Loopback und private IPv4: nur dort ist der lokale Edge erreichbar. */
function isLocalHost(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "::1" || hostname === "[::1]") return true;
  if (hostname === "") return false;
  if (/^127\./.test(hostname)) return true;
  if (/^10\./.test(hostname)) return true;
  if (/^192\.168\./.test(hostname)) return true;
  return /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
}

/**
 * Leitet die Scan-Origin aus den Browser-Signalen ab.
 *
 * Unbekannte Hosts fallen bewusst auf Staging zurück und nicht auf einen
 * relativen Pfad: Ein relativer Link würde die Signatur stillschweigend
 * weglassen und den Fehlerpfad der App öffnen.
 */
export function resolveScanOrigin({ hostname, protocol = "https:", override }: ScanOriginSignals): string {
  const configured = override?.trim();
  if (configured) return withoutTrailingSlash(configured);

  const host = hostname.trim().toLowerCase();

  const mapped = SCAN_ORIGIN_BY_APP_HOST[host];
  if (mapped) return mapped;

  // Cloudflare-Pages-Vorschau (`*.pages.dev`) zeigt denselben Stand wie die
  // Staging-Fassade und nutzt deshalb denselben Scan-Einstieg.
  if (host.endsWith(".pages.dev")) return SCAN_ORIGIN.staging;

  // Lokal gibt es keine Fassade; der Scan-Einstieg ist der Edge-Container.
  if (isLocalHost(host)) {
    const scheme = protocol === "https:" ? "https" : "http";
    return `${scheme}://${host}:${LOCAL_SCAN_PORT}`;
  }

  return SCAN_ORIGIN.staging;
}

/** Signale der aktuellen Seite; außerhalb des Browsers leere Signale. */
export function currentScanSignals(): ScanOriginSignals {
  if (typeof window === "undefined") return { hostname: "" };
  return {
    hostname: window.location.hostname,
    protocol: window.location.protocol,
    override: import.meta.env.VITE_SCAN_ORIGIN,
  };
}

/**
 * Baut die Scan-URL eines TAGs. Eine ungültige ID ist ein Programmierfehler
 * und wird deshalb nicht stillschweigend zu einer wirkungslosen URL.
 */
export function scanTagUrl(tagId: string, signals: ScanOriginSignals = currentScanSignals()): string {
  const normalized = tagId.trim().toLowerCase();
  if (!TAG_ID.test(normalized)) {
    throw new Error(`Ungültige TAG-ID für die Scan-URL: "${tagId}"`);
  }
  return `${resolveScanOrigin(signals)}/t/${normalized}`;
}

/** Anzeigeform ohne Protokoll: `s.myqr24.com/t/g3brcxowbb`. */
export function displayScanUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}
