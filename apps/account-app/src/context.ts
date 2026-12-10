/**
 * Request-Kontext: Konfiguration, Region, Datenbank und Secrets werden genau
 * einmal pro Request aufgelöst (Spezifikation 3.3, 3.4, 2.3).
 */
import type { AccountConfig } from "./config";
import { loadConfig } from "./config";
import type { AccountEnv } from "./env";
import { fail, readCookie } from "./http";
import {
  REGION_COOKIE_NAME,
  regionBindingName,
  regionDatabase,
  resolveRegion,
  type RegionCode,
  type RegionSelection,
} from "./regions";
import {
  resolveEmailAccountPassword,
  resolveFrontendApiKey,
  resolveSessionSigningSecret,
  resolveSessionSigningSecretPrevious,
} from "./secrets";

export interface ResolvedSecrets {
  sessionSigning: string;
  sessionSigningPrevious: string;
  emailAccountPwd: string;
  frontendApiKey: string;
}

export interface RequestContext {
  config: AccountConfig;
  region: RegionSelection;
  db: D1Database;
  dbBinding: string;
  secrets: ResolvedSecrets;
}

export type ContextResult =
  | { ok: true; context: RequestContext }
  | { ok: false; response: Response };

export async function resolveRequestContext(
  request: Request,
  env: AccountEnv,
): Promise<ContextResult> {
  const configResult = loadConfig(env);

  if (!configResult.ok) {
    console.error(`account: invalid configuration (${configResult.reason})`);
    return {
      ok: false,
      response: fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert."),
    };
  }

  const config = configResult.config;
  const url = new URL(request.url);

  const regionResult = resolveRegion({
    query: url.searchParams.get("region"),
    cookie: readCookie(request, REGION_COOKIE_NAME),
    enabled: config.regionsEnabled,
    workerRegion: config.workerRegion,
  });

  if (!regionResult.ok) {
    return {
      ok: false,
      response: fail(403, "region_not_enabled", "Diese Region ist nicht verfügbar.", {
        region: url.searchParams.get("region"),
      }),
    };
  }

  const db = regionDatabase(env, regionResult.selection.code);

  if (db === null) {
    console.error(
      `account: region ${regionResult.selection.code} has no binding (${regionBindingName(regionResult.selection.code)})`,
    );
    return {
      ok: false,
      response: fail(503, "region_unavailable", "Diese Region ist derzeit nicht verfügbar."),
    };
  }

  const [sessionSigning, sessionSigningPrevious, emailAccountPwd, frontendApiKey] =
    await Promise.all([
      resolveSessionSigningSecret(env),
      resolveSessionSigningSecretPrevious(env),
      resolveEmailAccountPassword(env),
      resolveFrontendApiKey(env),
    ]);

  return {
    ok: true,
    context: {
      config,
      region: regionResult.selection,
      db,
      dbBinding: regionBindingName(regionResult.selection.code),
      secrets: { sessionSigning, sessionSigningPrevious, emailAccountPwd, frontendApiKey },
    },
  };
}

export type RegionTarget =
  | { ok: true; region: RegionCode; db: D1Database; dbBinding: string }
  | { ok: false; response: Response };

/**
 * Effektive Region eines schreibenden Aufrufs: `body.region` hat Vorrang vor
 * der aufgelösten Region, muss aber aktiviert sein. Die Datenbank folgt immer
 * der effektiven Region – ohne Fallback.
 */
export function resolveRegionTarget(
  env: AccountEnv,
  config: AccountConfig,
  context: RequestContext,
  requested: unknown,
): RegionTarget {
  const candidate = typeof requested === "string" ? requested.trim().toLowerCase() : "";

  if (candidate === "") {
    return {
      ok: true,
      region: context.region.code,
      db: context.db,
      dbBinding: context.dbBinding,
    };
  }

  const enabled = config.regionsEnabled.find((code) => code === candidate);

  if (enabled === undefined) {
    return {
      ok: false,
      response: fail(403, "region_not_enabled", "Diese Region ist nicht verfügbar.", {
        region: candidate,
      }),
    };
  }

  const db = regionDatabase(env, enabled);

  if (db === null) {
    return {
      ok: false,
      response: fail(503, "region_unavailable", "Diese Region ist derzeit nicht verfügbar."),
    };
  }

  return { ok: true, region: enabled, db, dbBinding: regionBindingName(enabled) };
}
