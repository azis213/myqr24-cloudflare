/**
 * myQR24 Edge Tag Router
 *
 * Runtime secrets are bound per worker and per environment. The code never
 * hard-codes a secret name: each slot has a mapping variable in the Wrangler
 * `[env.<name>.vars]` block, and its value names the bound secret.
 * - FEISTEL_SECRET          -> e.g. "FEISTEL_SECRET_S01"
 * - REDIRECT_SIGNING_SECRET -> e.g. "REDIRECT_SIGNING_SECRET_S01"
 *
 * Runtime bindings:
 * - TAG_CONFIG: Cloudflare KV namespace containing ranges, assignments and features
 * - SCAN_ENVIRONMENT: deployment-specific host allowlist selector
 *
 * Deploy-time configuration (Wrangler `[vars]`, never a per-request input):
 * - RANGE_CHECK: `enforce` (default) | `tolerant` | `off`
 * - RANGE_FALLBACK_GROUP_ID: group source for `RANGE_CHECK = "off"`
 */
import {
  decodeTagId,
  isCanonicalValue,
  isTagLength,
  type TagLength,
} from "./codec";
import {
  resolveAppBootstrapSecret,
  resolveRedirectSigningSecret,
  type SecretSource,
} from "./secrets";

export {
  base36LowerBound,
  base36UpperBound,
  decodeFeistel,
  decodeTagId,
  encodeFeistel,
  encodeTagId,
  formatBase36,
  isCanonicalValue,
  isTagLength,
  parseBase36,
  type PublicTagId,
  type TagLength,
} from "./codec";

export {
  resolveAppBootstrapSecret,
  resolveCodecApiKey,
  resolveFeistelSecret,
  resolveRedirectSigningSecret,
  type SecretSource,
} from "./secrets";

export type ScanEnvironment = "staging" | "production";

export interface Env extends SecretSource {
  TAG_CONFIG: KVNamespace;
  /**
   * Optional D1 routing projection. The binding is only configured after the
   * explicit D1 deployment gate; without it the worker keeps the KV projection
   * path and answers fail-closed for internal routing records.
   */
  TAG_ROUTING?: D1Database;
  SCAN_ENVIRONMENT: ScanEnvironment;
  /**
   * Deploy-time range gate selector. Deployments set this in Wrangler `[vars]`;
   * a scan request can never change it. Any value other than the exact tokens
   * `tolerant` and `off` enforces the documented range contract.
   */
  RANGE_CHECK?: string;
  /**
   * Group that replaces the range as group source when `RANGE_CHECK = "off"`.
   * Without a valid identifier the worker keeps enforcing (fail safe).
   */
  RANGE_FALLBACK_GROUP_ID?: string;
  /**
   * Ziel des Home-Redirects fuer dekodierbare TAGs, die in keiner KV-Range
   * liegen (Deploy-Zeit-Konfiguration). Fehlt oder ist der Wert ungueltig,
   * antwortet der Worker fail-closed mit `404`.
   */
  HOME_APP_PATH?: string;
  /**
   * The secret slots are reached through their mapping variables (see
   * `SecretSource`). The unversioned legacy names of pre-versioning deployments
   * are not read; a missing mapping or a mapped name that is not bound fails the
   * affected path closed.
   */
  PAGES_URL_TEMPLATE: string;
  /**
   * Nur für den lokalen Docker-Stack: erlaubt dem PWA-Redirect `http://` auf
   * Loopback-Hosts (`localhost`, `127.0.0.1`, `::1`). Ohne diese Variable bleibt
   * HTTPS Pflicht; Staging und Produktion setzen sie nie.
   */
  ALLOW_INSECURE_PAGES_REDIRECT?: string;
}

/**
 * - `enforce`: an active, route-scoped range of the requested length is mandatory.
 * - `tolerant`: the range stays the group source, but `active` and `routes` are
 *   not evaluated. Structural index validation and `length` stay fail-closed.
 * - `off`: the range index is not read at all; `RANGE_FALLBACK_GROUP_ID` supplies
 *   the group and `range-rule:` assignments are skipped.
 */
export type RangeCheckMode = "enforce" | "tolerant" | "off";

export interface ResolvePolicy {
  mode: RangeCheckMode;
  fallbackGroupId: string | null;
}

/**
 * Normalises the deploy-time selector. Unknown values and a disabled check
 * without a usable fallback group fall back to `enforce`, so a configuration
 * typo can never open the public scan path.
 */
export function resolvePolicy(
  env: Pick<Env, "RANGE_CHECK" | "RANGE_FALLBACK_GROUP_ID">,
): ResolvePolicy {
  const configured = env.RANGE_CHECK;
  const mode: RangeCheckMode =
    configured === "tolerant" || configured === "off" ? configured : "enforce";

  if (mode !== "off") {
    return { fallbackGroupId: null, mode };
  }

  const fallbackGroupId = env.RANGE_FALLBACK_GROUP_ID;

  return isIdentifier(fallbackGroupId)
    ? { fallbackGroupId, mode }
    : { fallbackGroupId: null, mode: "enforce" };
}

/**
 * Loest `HOME_APP_PATH` zu einer Redirect-URL auf. Nur absolute HTTPS-Ziele
 * (oder HTTP auf Loopback, wenn der lokale Stack es erlaubt) sind zulaessig;
 * alles andere ergibt `null` und der Worker antwortet `404`.
 */
export function resolveHomeTarget(
  env: Pick<Env, "HOME_APP_PATH" | "ALLOW_INSECURE_PAGES_REDIRECT">,
): string | null {
  const value = env.HOME_APP_PATH;
  if (!value) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const secure =
    url.protocol === "https:" ||
    (env.ALLOW_INSECURE_PAGES_REDIRECT === "true" &&
      url.protocol === "http:" &&
      isLoopbackHost(url.hostname));
  if (!secure || url.username !== "" || url.password !== "") {
    return null;
  }

  return url.toString();
}

export type AppProtectionMode = "public" | "pin_required" | "login_required" | "closed";

export interface AppRoutingRecord {
  tag_id: string;
  status: "active" | "suspended" | "deactivated" | "expired";
  target_type: "internal" | "external";
  external_url: string | null;
  protection_mode: AppProtectionMode;
  access_version: number;
  content_revision: number;
}

export type RedirectStatus = 301 | 302 | 303 | 307 | 308;

/**
 * Scan route families served by the same decoder contract. The route segment
 * is authoritative because a Worker cannot observe which route pattern matched
 * the request at runtime.
 */
export type ScanRoute = "t" | "t1";

const SUPPORTED_SCAN_ROUTES: readonly ScanRoute[] = ["t", "t1"];

export interface TagRange {
  id: string;
  start: string;
  end: string;
  groupId: string;
  /**
   * Optionaler Range-Typ (`claimable`, `free`, ...). Der Router wertet ihn
   * nicht aus; er reicht ihn als `{rangeType}` an das Redirect-Ziel weiter,
   * damit die TAG-App über den weiteren Weg entscheidet.
   */
  type?: string;
  length: TagLength;
  active: boolean;
  /**
   * Scan route families this range applies to. An omitted field means "every
   * supported route" so that older indexes keep their documented behaviour.
   * Well-formed tokens the router does not support never match, which keeps a
   * newer projection readable by an older worker.
   */
  routes?: string[];
}

export interface TagRangeIndex {
  version: number;
  ranges: TagRange[];
}

export interface FeatureAssignment {
  featureIds: string[];
}

export interface TagGroup extends FeatureAssignment {
  id: string;
}

export interface RedirectSigning {
  ttlSeconds: number;
}

export interface RedirectFeature {
  id: string;
  type: "redirect";
  enabled: true;
  url?: string;
  urlTemplate?: string;
  signing?: RedirectSigning;
  status?: RedirectStatus;
}

export interface ImageFeature {
  id: string;
  type: "image";
  enabled: true;
  key?: string;
  url?: string;
  [key: string]: unknown;
}

export interface JsonFeature {
  id: string;
  type: "json";
  enabled: true;
  payload?: unknown;
  [key: string]: unknown;
}

export type TagFeature = RedirectFeature | ImageFeature | JsonFeature;

export interface ResolvedTag {
  id: string;
  length: TagLength;
  value: bigint;
  /** `null` only while `RANGE_CHECK = "off"` skips the range index. */
  range: TagRange | null;
  group: TagGroup;
  features: TagFeature[];
}

/**
 * Shared KV key of the routing projection. Exactly one writer at a time feeds
 * this document — today the `wrangler kv key put` publish path
 * (`test/20-test-staging/publish-range-index-staging.ps1`), later the TCP
 * outbox. The public scan worker only reads it.
 */
const RANGE_INDEX_KEY = "tag-range-index";
const PLATFORM_HOME_URL = "https://www.myqr24.com/";
const PLATFORM_HOME_HOST = "www.myqr24.com";
const PLATFORM_HOME_HTML = `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="myQR24 verbindet physische QR- und NFC-TAGs mit sicheren digitalen Informationen.">
    <title>myQR24 – intelligente TAGs</title>
    <style>
      :root { color-scheme: light; font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #17212b; background: #f5f7fa; }
      * { box-sizing: border-box; }
      body { margin: 0; line-height: 1.6; }
      main { width: min(100% - 2rem, 52rem); margin: 0 auto; padding: 5rem 0 4rem; }
      .brand { color: #087a69; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }
      h1 { max-width: 14ch; margin: .4rem 0 1rem; font-size: clamp(2.25rem, 7vw, 4.5rem); line-height: 1.05; }
      .lead { max-width: 43rem; color: #435160; font-size: clamp(1.1rem, 2vw, 1.3rem); }
      .cards { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); margin: 2.5rem 0; }
      article { padding: 1.35rem; border: 1px solid #dce3ea; border-radius: 1rem; background: #fff; box-shadow: 0 4px 18px rgb(23 33 43 / 6%); }
      h2 { margin-top: 0; font-size: 1.1rem; }
      footer { color: #617080; font-size: .9rem; }
      a { color: #087a69; }
    </style>
  </head>
  <body>
    <main>
      <div class="brand">myQR24</div>
      <h1>Physische TAGs. Digitale Möglichkeiten.</h1>
      <p class="lead">myQR24 verbindet QR- und NFC-TAGs mit aktuellen, sicher verwalteten digitalen Informationen – für Menschen, Gegenstände, Orte und Erlebnisse.</p>
      <section class="cards" aria-label="Basisinformationen">
        <article><h2>Einfach scannen</h2><p>Ein Scan führt zuverlässig zur aktuellen, für den jeweiligen TAG freigegebenen Information.</p></article>
        <article><h2>Sicher verwaltet</h2><p>Persönliche Inhalte und Verwaltungsdaten bleiben in der fachlich autoritativen Control Plane; am Edge werden nur minimale Routingdaten verarbeitet.</p></article>
        <article><h2>Vielseitig einsetzbar</h2><p>TAGs unterstützen unter anderem digitale Profile, TAG Vaults, Lost & Found, Check-ins und ortsbezogene Informationen.</p></article>
      </section>
      <footer>Weitere Informationen zu myQR24 folgen in Kürze.</footer>
    </main>
  </body>
</html>`;
const TAG_ID_PATTERN = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/i;
const ROUTE_SEGMENTS = new Set<string>(SUPPORTED_SCAN_ROUTES);
const RANGE_ROUTE_PATTERN = /^[a-z][a-z0-9]{0,7}$/;
/**
 * Struktur des optionalen Range-Typs. Der Router prüft nur die Form und reicht
 * den Wert durch; welche Typen fachlich gelten, entscheidet die TAG-App.
 */
const RANGE_TYPE_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const REDIRECT_STATUSES = new Set<RedirectStatus>([301, 302, 303, 307, 308]);
const MIN_REDIRECT_TTL_SECONDS = 10;
const MAX_REDIRECT_TTL_SECONDS = 300;
const TEMPLATE_TOKENS = new Set([
  "tagId",
  "decodedValue",
  "length",
  "groupId",
  "rangeType",
  "tagSignature",
]);
const encoder = new TextEncoder();

interface TagRequest {
  id: string;
  length: TagLength;
  route: ScanRoute;
}

const SCAN_HOSTS: Record<
  ScanEnvironment,
  {
    short: string;
    descriptive: string;
  }
> = {
  staging: {
    short: "s.qr4.uk",
    descriptive: "s.myqr24.com",
  },
  production: {
    short: "p.qr4.uk",
    descriptive: "p.myqr24.com",
  },
};

function isScanHost(hostname: string, environment: ScanEnvironment): boolean {
  const hosts = SCAN_HOSTS[environment];

  return hostname === hosts.short || hostname === hosts.descriptive;
}

function isPlatformHomeHost(
  hostname: string,
  environment: ScanEnvironment,
): boolean {
  return environment === "production" && hostname === PLATFORM_HOME_HOST;
}

function isScanRoute(value: string): value is ScanRoute {
  return ROUTE_SEGMENTS.has(value);
}

interface TemplateContext {
  tagId: string;
  decodedValue: string;
  length: string;
  groupId: string;
  /** Optionaler Range-Typ; fehlt er, rendert das Template eine leere Zeichenkette. */
  rangeType?: string;
}

/**
 * Extracts a tag ID only from the case-insensitive, route-based URL shapes
 * permitted for the deployment. Direct tag paths are deliberately rejected.
 * A staging Worker must never resolve production scan hosts and vice versa.
 * The matched route family is returned because it scopes the range lookup.
 */
export function extractTagRequest(
  url: URL,
  environment: ScanEnvironment = "production",
): TagRequest | null {
  const hostname = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (!isScanHost(hostname, environment) || segments.length !== 2) {
    return null;
  }

  const routeSegment = segments[0].toLowerCase();
  const tagId = segments[1];

  if (!isScanRoute(routeSegment) || !TAG_ID_PATTERN.test(tagId)) {
    return null;
  }

  return {
    id: tagId.toLowerCase(),
    length: tagId.length as TagLength,
    route: routeSegment,
  };
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return new Uint8Array(data).buffer;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && IDENTIFIER_PATTERN.test(value);
}

function parseRangeBoundary(value: unknown): bigint | null {
  return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null;
}

/**
 * Validates the optional `routes` field of a range without allocating. A
 * structurally invalid value neutralises the complete index, while well-formed
 * tokens unknown to this worker are accepted and simply never match.
 */
function isValidRangeRoutes(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }

  if (!Array.isArray(value) || value.length === 0) {
    return false;
  }

  for (let index = 0; index < value.length; index += 1) {
    const entry: unknown = value[index];

    if (
      typeof entry !== "string" ||
      !RANGE_ROUTE_PATTERN.test(entry) ||
      value.indexOf(entry) !== index
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Der optionale Range-Typ muss strukturell gültig sein. Fehlt er, bleibt der
 * Index gültig (ältere Dokumente). Welche Typen fachlich gelten, entscheidet
 * die TAG-App; der Router reicht den Wert nur als `{rangeType}` weiter.
 */
function isValidRangeType(value: unknown): boolean {
  return value === undefined || (typeof value === "string" && RANGE_TYPE_PATTERN.test(value));
}

function rangeAppliesToRoute(routes: string[] | undefined, route: ScanRoute): boolean {
  return routes === undefined || routes.includes(route);
}

function isValidRange(range: unknown, previousEnd: bigint): range is TagRange {
  if (!range || typeof range !== "object") {
    return false;
  }

  const candidate = range as Partial<TagRange>;
  const start = parseRangeBoundary(candidate.start);
  const end = parseRangeBoundary(candidate.end);

  if (
    !isIdentifier(candidate.id) ||
    start === null ||
    end === null ||
    start > end ||
    start <= previousEnd ||
    !isIdentifier(candidate.groupId) ||
    !isValidRangeType(candidate.type) ||
    !isTagLength(candidate.length) ||
    typeof candidate.active !== "boolean" ||
    !isValidRangeRoutes(candidate.routes)
  ) {
    return false;
  }

  if (
    !isCanonicalValue(start, candidate.length) ||
    !isCanonicalValue(end, candidate.length)
  ) {
    return false;
  }

  return true;
}

/**
 * Validates the complete globally sorted index before a binary lookup.
 */
export function isValidRangeIndex(ranges: TagRange[]): boolean {
  let previousEnd = -1n;
  const ids = new Set<string>();

  for (const range of ranges) {
    if (!isValidRange(range, previousEnd) || ids.has(range.id)) {
      return false;
    }

    previousEnd = BigInt(range.end);
    ids.add(range.id);
  }

  return true;
}

/**
 * Finds an active range in a validated index. Length matching is explicit,
 * even though canonical spaces are disjoint, to fail closed on bad data.
 * Route scoping is fail-closed as well: a numeric hit whose `routes` field
 * does not contain the requested route behaves exactly like a missing range.
 * `tolerant` (deploy-time `RANGE_CHECK = "tolerant"`) keeps the numeric and
 * length contract but treats `active = false` and foreign route scopes as hits.
 */
export function findRange(
  ranges: TagRange[],
  tagValue: bigint,
  length: TagLength,
  route: ScanRoute,
  tolerant = false,
): TagRange | null {
  if (!isValidRangeIndex(ranges)) {
    return null;
  }

  let lower = 0;
  let upper = ranges.length - 1;

  while (lower <= upper) {
    const index = lower + Math.floor((upper - lower) / 2);
    const range = ranges[index];
    const start = BigInt(range.start);
    const end = BigInt(range.end);

    if (tagValue < start) {
      upper = index - 1;
    } else if (tagValue > end) {
      lower = index + 1;
    } else {
      return range.length === length &&
        (tolerant || (range.active && rangeAppliesToRoute(range.routes, route)))
        ? range
        : null;
    }
  }

  return null;
}

/**
 * Sucht nur nach dem Bereich (ohne `length`, `active` oder `routes`). Damit
 * laesst sich "kein Treffer" (Home-Redirect) von "Treffer, aber nicht nutzbar"
 * (fail-closed) unterscheiden.
 */
export function locateRange(ranges: TagRange[], tagValue: bigint): TagRange | null {
  if (!isValidRangeIndex(ranges)) {
    return null;
  }

  let lower = 0;
  let upper = ranges.length - 1;

  while (lower <= upper) {
    const index = lower + Math.floor((upper - lower) / 2);
    const range = ranges[index];
    const start = BigInt(range.start);
    const end = BigInt(range.end);

    if (tagValue < start) {
      upper = index - 1;
    } else if (tagValue > end) {
      lower = index + 1;
    } else {
      return range;
    }
  }

  return null;
}

function isTagRangeIndex(value: unknown): value is TagRangeIndex {
  if (!value || typeof value !== "object") {
    return false;
  }

  const index = value as Partial<TagRangeIndex>;
  return typeof index.version === "number" && Array.isArray(index.ranges);
}

function isFeatureAssignment(value: unknown): value is FeatureAssignment {
  if (!value || typeof value !== "object") {
    return false;
  }

  const assignment = value as Partial<FeatureAssignment>;

  return (
    Array.isArray(assignment.featureIds) &&
    assignment.featureIds.every((featureId) => isIdentifier(featureId))
  );
}

function isTagGroup(value: unknown): value is TagGroup {
  if (!isFeatureAssignment(value)) {
    return false;
  }

  const group = value as Partial<TagGroup>;
  return isIdentifier(group.id);
}

function isRedirectStatus(value: unknown): value is RedirectStatus {
  return typeof value === "number" && REDIRECT_STATUSES.has(value as RedirectStatus);
}

function isRedirectSigning(value: unknown): value is RedirectSigning {
  if (!value || typeof value !== "object") {
    return false;
  }

  const signing = value as Partial<RedirectSigning>;

  return (
    typeof signing.ttlSeconds === "number" &&
    Number.isInteger(signing.ttlSeconds) &&
    signing.ttlSeconds >= MIN_REDIRECT_TTL_SECONDS &&
    signing.ttlSeconds <= MAX_REDIRECT_TTL_SECONDS
  );
}

function isTagFeature(value: unknown): value is TagFeature {
  if (!value || typeof value !== "object") {
    return false;
  }

  const feature = value as Partial<TagFeature>;

  if (!isIdentifier(feature.id) || feature.enabled !== true) {
    return false;
  }

  if (feature.type === "redirect") {
    const hasUrl = typeof feature.url === "string";
    const hasTemplate = typeof feature.urlTemplate === "string";

    return (
      hasUrl !== hasTemplate &&
      (feature.signing === undefined || isRedirectSigning(feature.signing)) &&
      (feature.status === undefined || isRedirectStatus(feature.status))
    );
  }

  return feature.type === "image" || feature.type === "json";
}

async function getAssignment(
  config: KVNamespace,
  key: string,
): Promise<FeatureAssignment | null | "invalid"> {
  const value = await config.get<unknown>(key, "json");

  if (value === null) {
    return null;
  }

  return isFeatureAssignment(value) ? value : "invalid";
}

async function resolveFeatures(
  featureIds: string[],
  config: KVNamespace,
): Promise<TagFeature[] | null> {
  const features: TagFeature[] = [];

  for (const featureId of featureIds) {
    const feature = await config.get<unknown>(`feature:${featureId}`, "json");

    if (!isTagFeature(feature) || feature.id !== featureId) {
      return null;
    }

    features.push(feature);
  }

  return features;
}

/**
 * Ergebnis der Range-Aufloesung. `no-range` ist der einzige Fall, in dem der
 * Worker auf die Home-App umleiten darf; `invalid` bleibt fail-closed (`404`).
 */
export type ResolveOutcome =
  | { kind: "resolved"; tag: Omit<ResolvedTag, "id"> }
  | { kind: "no-range" }
  | { kind: "invalid" };

/**
 * Loest einen dekodierten TAG auf und unterscheidet "kein Bereichstreffer"
 * (`no-range`) von "Bereich vorhanden, aber nicht nutzbar oder Kette kaputt"
 * (`invalid`). `enforce` verlangt eine aktive Range fuer die Route; `tolerant`
 * ignoriert `active`/`routes`, `off` nutzt die Deploy-Zeit-Fallback-Gruppe.
 */
export async function resolveTagOutcome(
  tagValue: bigint,
  tagLength: TagLength,
  route: ScanRoute,
  config: KVNamespace,
  policy: ResolvePolicy = { fallbackGroupId: null, mode: "enforce" },
): Promise<ResolveOutcome> {
  let range: TagRange | null = null;
  let groupId: string;

  if (policy.mode === "off") {
    if (!policy.fallbackGroupId) {
      return { kind: "invalid" };
    }

    groupId = policy.fallbackGroupId;
  } else {
    const rangeIndex = await config.get<unknown>(RANGE_INDEX_KEY, "json");

    if (!isTagRangeIndex(rangeIndex)) {
      return { kind: "invalid" };
    }

    const located = locateRange(rangeIndex.ranges, tagValue);

    if (!located) {
      return { kind: "no-range" };
    }

    const usable =
      located.length === tagLength &&
      (policy.mode === "tolerant" ||
        (located.active && rangeAppliesToRoute(located.routes, route)));

    if (!usable) {
      return { kind: "invalid" };
    }

    range = located;
    groupId = located.groupId;
  }

  const groupValue = await config.get<unknown>(`group:${groupId}`, "json");

  if (!isTagGroup(groupValue) || groupValue.id !== groupId) {
    return { kind: "invalid" };
  }

  const tagAssignment = await getAssignment(config, `tag:${tagValue.toString()}`);

  if (tagAssignment === "invalid") {
    return { kind: "invalid" };
  }

  const rangeAssignment = range
    ? await getAssignment(config, `range-rule:${range.id}`)
    : null;

  if (rangeAssignment === "invalid") {
    return { kind: "invalid" };
  }

  const featureIds =
    tagAssignment && tagAssignment.featureIds.length > 0
      ? tagAssignment.featureIds
      : rangeAssignment && rangeAssignment.featureIds.length > 0
        ? rangeAssignment.featureIds
        : groupValue.featureIds;

  if (featureIds.length === 0) {
    return { kind: "invalid" };
  }

  const features = await resolveFeatures(featureIds, config);

  return features
    ? {
        kind: "resolved",
        tag: {
          length: tagLength,
          value: tagValue,
          range,
          group: groupValue,
          features,
        },
      }
    : { kind: "invalid" };
}

/**
 * Kompatibilitaets-Wrapper fuer bestehende Aufrufer und Tests: liefert `null`
 * sowohl fuer `no-range` als auch fuer `invalid`.
 */
export async function resolveTag(
  tagValue: bigint,
  tagLength: TagLength,
  route: ScanRoute,
  config: KVNamespace,
  policy: ResolvePolicy = { fallbackGroupId: null, mode: "enforce" },
): Promise<Omit<ResolvedTag, "id"> | null> {
  const outcome = await resolveTagOutcome(tagValue, tagLength, route, config, policy);
  return outcome.kind === "resolved" ? outcome.tag : null;
}

function renderTemplate(
  template: string,
  context: TemplateContext,
): string | null {
  let invalid = false;

  const rendered = template.replace(/\{([^{}]*)\}/g, (whole, token: string) => {
    if (!TEMPLATE_TOKENS.has(token) || token === "tagSignature") {
      invalid = true;
      return whole;
    }

    const value = context[token as keyof TemplateContext] ?? "";
    return encodeURIComponent(value);
  });

  if (invalid || rendered.includes("{") || rendered.includes("}")) {
    return null;
  }

  return rendered;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function createRedirectSignaturePayload(
  featureId: string,
  destination: URL,
  context: TemplateContext,
  expiresAt: number,
): string {
  return [
    "myqr24/redirect/v1",
    `feature=${featureId}`,
    `destination=${destination.toString()}`,
    `tag=${context.tagId}`,
    `id=${context.decodedValue}`,
    `length=${context.length}`,
    `group=${context.groupId}`,
    `exp=${expiresAt}`,
  ].join("\n");
}

export async function calculateRedirectSignature(
  featureId: string,
  destination: URL,
  context: TemplateContext,
  expiresAt: number,
  secret: string,
): Promise<string | null> {
  if (!secret || !Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
    return null;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(encoder.encode(secret)),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const payload = createRedirectSignaturePayload(
    featureId,
    destination,
    context,
    expiresAt,
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(payload))),
  );

  return toBase64Url(signature);
}

export async function toSafeRedirect(
  feature: RedirectFeature,
  context: TemplateContext,
  redirectSigningSecret: string,
  now = Date.now(),
): Promise<Response | null> {
  const hasUrl = typeof feature.url === "string";
  const hasTemplate = typeof feature.urlTemplate === "string";

  if (hasUrl === hasTemplate) {
    return null;
  }

  const destinationValue = hasUrl
    ? feature.url
    : renderTemplate(feature.urlTemplate!, context);

  if (!destinationValue) {
    return null;
  }

  let destination: URL;

  try {
    destination = new URL(destinationValue);
  } catch {
    return null;
  }

  if (destination.protocol !== "https:" && destination.protocol !== "http:") {
    return null;
  }

  if (feature.signing) {
    if (
      destination.searchParams.has("exp") ||
      destination.searchParams.has("sig")
    ) {
      return null;
    }

    const expiresAt = Math.floor(now / 1000) + feature.signing.ttlSeconds;
    const signature = await calculateRedirectSignature(
      feature.id,
      destination,
      context,
      expiresAt,
      redirectSigningSecret,
    );

    if (!signature) {
      return null;
    }

    destination.searchParams.set("exp", expiresAt.toString());
    destination.searchParams.set("sig", signature);
  }

  const status = feature.status ?? 302;

  return isRedirectStatus(status)
    ? Response.redirect(destination.toString(), status)
    : null;
}

function findRedirectFeature(features: TagFeature[]): RedirectFeature | null {
  return features.find(
    (feature): feature is RedirectFeature => feature.type === "redirect",
  ) ?? null;
}

function platformHomeRedirect(): Response {
  return Response.redirect(PLATFORM_HOME_URL, 302);
}

function platformHomeResponse(method: string): Response {
  return new Response(method === "HEAD" ? null : PLATFORM_HOME_HTML, {
    headers: {
      "cache-control": "public, max-age=300, s-maxage=3600",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "content-type": "text/html; charset=utf-8",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
    },
    status: 200,
  });
}

function notFound(): Response {
  return new Response("Not Found", { status: 404 });
}

/** Loopback-Ziele des lokalen Docker-Stacks (kein TLS-Endpunkt vorhanden). */
function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

export function toPagesDefaultRedirect(
  tagId: string,
  template: string,
  allowInsecureLoopbackHttp = false,
): Response | null {
  if (
    !TAG_ID_PATTERN.test(tagId) ||
    template.split("{tagId}").length !== 2
  ) {
    return null;
  }

  try {
    const destination = new URL(
      template.replace("{tagId}", encodeURIComponent(tagId.toLowerCase())),
    );
    // Produktion und Staging dürfen ausschließlich über HTTPS umleiten. Der
    // lokale Docker-Stack hat keinen TLS-Endpunkt; deshalb erlaubt
    // `ALLOW_INSECURE_PAGES_REDIRECT` (nur `wrangler.local.toml`) HTTP – und
    // auch dann ausschließlich für Loopback-Hosts.
    const secureTransport =
      destination.protocol === "https:" ||
      (allowInsecureLoopbackHttp && destination.protocol === "http:" && isLoopbackHost(destination.hostname));
    if (
      !secureTransport ||
      destination.username !== "" ||
      destination.password !== "" ||
      destination.pathname !== `/tag/${tagId.toLowerCase()}` ||
      destination.search !== "" ||
      destination.hash !== ""
    ) {
      return null;
    }

    return Response.redirect(destination.toString(), 302);
  } catch {
    return null;
  }
}

function isAppProtectionMode(value: unknown): value is AppProtectionMode {
  return value === "public" || value === "pin_required" || value === "login_required" || value === "closed";
}

function isAppRoutingRecord(value: unknown, tagId: string): value is AppRoutingRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<AppRoutingRecord>;
  return record.tag_id === tagId
    && record.status === "active"
    && (record.target_type === "internal" || record.target_type === "external")
    && isAppProtectionMode(record.protection_mode)
    && Number.isSafeInteger(record.access_version) && record.access_version! >= 1
    && Number.isSafeInteger(record.content_revision) && record.content_revision! >= 1
    && (record.target_type !== "external" || typeof record.external_url === "string");
}

async function resolveAppRoutingRecord(env: Env, tagId: string): Promise<AppRoutingRecord | null> {
  // Staging environments may run without the D1 binding until the explicit D1
  // gate. That is not an error: the KV projection stays authoritative and
  // internal routing records simply do not exist yet.
  if (!env.TAG_ROUTING) {
    return null;
  }

  const result = await env.TAG_ROUTING.prepare(
    "SELECT tag_id, status, target_type, external_url, protection_mode, access_version, content_revision FROM tag_routing WHERE tag_id = ?1 LIMIT 1",
  ).bind(tagId).first<unknown>();
  return isAppRoutingRecord(result, tagId) ? result : null;
}

function bootstrapPayload(tagId: string, mode: AppProtectionMode, accessVersion: number, revision: number, nonce: string, expiresAt: number): string {
  return [
    "myqr24/pwa-bootstrap/v1",
    `tag=${tagId}`,
    `mode=${mode}`,
    `accessVersion=${accessVersion}`,
    `revision=${revision}`,
    `nonce=${nonce}`,
    `exp=${expiresAt}`,
  ].join("\n");
}

function randomNonce(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function toAppBootstrapRedirect(
  tagId: string,
  record: AppRoutingRecord,
  template: string,
  bootstrapSecret: string,
  now = Date.now(),
  allowInsecureLoopbackHttp = false,
): Promise<Response | null> {
  if (record.target_type !== "internal" || record.protection_mode === "closed" || !bootstrapSecret) return null;
  const base = toPagesDefaultRedirect(tagId, template, allowInsecureLoopbackHttp);
  if (!base) return null;
  const destination = new URL(base.headers.get("location")!);
  const nonce = randomNonce();
  const expiresAt = Math.floor(now / 1000) + 60;
  const key = await crypto.subtle.importKey("raw", toArrayBuffer(encoder.encode(bootstrapSecret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const payload = bootstrapPayload(tagId, record.protection_mode, record.access_version, record.content_revision, nonce, expiresAt);
  const sig = toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(payload)))));
  destination.searchParams.set("mode", record.protection_mode);
  destination.searchParams.set("av", record.access_version.toString());
  destination.searchParams.set("rv", record.content_revision.toString());
  destination.searchParams.set("nonce", nonce);
  destination.searchParams.set("exp", expiresAt.toString());
  destination.searchParams.set("sig", sig);
  return Response.redirect(destination.toString(), 302);
}

export const handleRequest: ExportedHandlerFetchHandler<Env> = async (
  request,
  env,
): Promise<Response> => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      headers: { allow: "GET, HEAD" },
      status: 405,
    });
  }

  const url = new URL(request.url);
  const hostname = url.hostname.toLowerCase();

  if (
    url.pathname === "/" &&
    isPlatformHomeHost(hostname, env.SCAN_ENVIRONMENT)
  ) {
    return platformHomeResponse(request.method);
  }

  if (url.pathname === "/" && isScanHost(hostname, env.SCAN_ENVIRONMENT)) {
    return platformHomeRedirect();
  }

  const tagRequest = extractTagRequest(
    url,
    env.SCAN_ENVIRONMENT,
  );

  if (!tagRequest) {
    return notFound();
  }

  const tagValue = await decodeTagId(tagRequest, env);

  if (tagValue === null) {
    return notFound();
  }

  const outcome = await resolveTagOutcome(
    tagValue,
    tagRequest.length,
    tagRequest.route,
    env.TAG_CONFIG,
    resolvePolicy(env),
  );

  if (outcome.kind === "no-range") {
    // Dekodierbarer TAG ohne KV-Freigabe: Home-App, aber nur wenn konfiguriert.
    const target = resolveHomeTarget(env);
    return target ? Response.redirect(target, 302) : notFound();
  }

  if (outcome.kind === "invalid") {
    return notFound();
  }

  const resolved = outcome.tag;

  const appRouting = await resolveAppRoutingRecord(env, tagRequest.id);
  if (appRouting?.target_type === "external") {
    const external = {
      id: "d1-external",
      type: "redirect" as const,
      enabled: true as const,
      url: appRouting.external_url ?? undefined,
    };
    const response = await toSafeRedirect(
      external,
      {
        tagId: tagRequest.id,
        decodedValue: tagValue.toString(),
        length: tagRequest.length.toString(),
        groupId: resolved.group.id,
        rangeType: resolved.range?.type ?? "",
      },
      await resolveRedirectSigningSecret(env),
    );

    return response ?? notFound();
  }
  if (appRouting?.target_type === "internal") {
    return await toAppBootstrapRedirect(
      tagRequest.id,
      appRouting,
      env.PAGES_URL_TEMPLATE,
      await resolveAppBootstrapSecret(env),
      Date.now(),
      env.ALLOW_INSECURE_PAGES_REDIRECT === "true",
    ) ?? notFound();
  }

  // Legacy projection fallback: W3D publishes D1 records before enabling this
  // compatibility branch for existing KV redirect configurations.
  const redirect = findRedirectFeature(resolved.features);
  if (!redirect) return notFound();
  const response = await toSafeRedirect(redirect, {
    tagId: tagRequest.id,
    decodedValue: tagValue.toString(),
    length: tagRequest.length.toString(),
    groupId: resolved.group.id,
    rangeType: resolved.range?.type ?? "",
  }, await resolveRedirectSigningSecret(env));
  return response ?? notFound();
};

const worker: ExportedHandler<Env> = {
  fetch: handleRequest,
};

export default worker;
