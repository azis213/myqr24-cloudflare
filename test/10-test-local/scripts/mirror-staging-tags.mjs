/**
 * Spiegelt veröffentlichte Staging-TAGs in die lokale Docker-Projektion.
 *
 * Ablauf je TAG (öffentlich und PIN):
 *   1. GET  https://s.myqr24.com/t/{tagId}            -> 302 mit signiertem Bootstrap
 *   2. POST https://app-staging.myqr24.com/.../access/public | /api/verify-pin
 *                                                     -> Session-Cookie
 *   3. GET  .../content?elements=true&items=true      -> Laufzeitdokument
 *   4. POST http://127.0.0.1:{apiPort}/api/local/import
 *      (überschreibt vorhandene lokale Stände nur mit --replace)
 *   5. Routing-Projektion in die Edge-D1 schreiben und den Edge neu starten
 *
 * Damit sind dieselben TAG-IDs lokal und in Staging sichtbar, ohne die
 * veröffentlichten Daten anzufassen: der Import schreibt ausschließlich in die
 * lokale D1/R2. Die R2-Originale der Items werden nicht kopiert; Item-Bilder
 * antworten lokal deshalb mit 404 (Metadaten bleiben sichtbar).
 *
 * Aufruf:
 *   node test/10-test-local/scripts/mirror-staging-tags.mjs
 *   node ... --tags g3brcxowbb --pin nk6tfgiery=246813 --replace
 *   node ... --no-sync      (nur importieren, Docker-Schritte überspringen)
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const testRoot = join(scriptDir, "..");
const repositoryRoot = join(testRoot, "..", "..");
const composeFile = join(testRoot, "compose.yaml");
const environmentFile = join(testRoot, ".env.local");
const routingSqlFile = join(testRoot, "seed", "generated-routing.sql");

const DEFAULT_TAGS = ["g3brcxowbb", "nk6tfgiery", "56cvus01p4"];
const DEFAULT_PINS = { nk6tfgiery: "246813" };
const STAGING_SCAN_ORIGIN = process.env.STAGING_SCAN_ORIGIN ?? "https://s.myqr24.com";
const STAGING_APP_ORIGIN = process.env.STAGING_APP_ORIGIN ?? "https://app-staging.myqr24.com";

function readEnvironment() {
  const values = {};
  for (const line of readFileSync(environmentFile, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z0-9_]+)=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function parseArguments(argv) {
  const options = { tags: [...DEFAULT_TAGS], pins: { ...DEFAULT_PINS }, replace: false, sync: true };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--tags") {
      options.tags = String(argv[++index] ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
    } else if (argument === "--pin") {
      const [tagId, pin] = String(argv[++index] ?? "").split("=");
      if (tagId && pin) options.pins[tagId.trim()] = pin.trim();
    } else if (argument === "--replace") {
      options.replace = true;
    } else if (argument === "--no-sync") {
      options.sync = false;
    }
  }
  return options;
}

/** 302 des Edge-Routers abholen (Redirect manuell, damit die Signatur lesbar bleibt). */
async function fetchBootstrap(tagId) {
  const response = await fetch(`${STAGING_SCAN_ORIGIN}/t/${tagId}`, {
    redirect: "manual",
    headers: { accept: "text/html" },
  });
  if (response.status !== 302) throw new Error(`Edge lieferte HTTP ${response.status} statt 302`);
  const location = response.headers.get("location");
  if (!location) throw new Error("Edge-Redirect ohne Location");

  const target = new URL(location, STAGING_APP_ORIGIN);
  if (target.hostname !== new URL(STAGING_APP_ORIGIN).hostname) {
    throw new Error(`unerwartetes Redirect-Ziel ${target.origin}`);
  }
  const param = (name) => {
    const value = target.searchParams.get(name);
    if (!value) throw new Error(`Bootstrap-Parameter ${name} fehlt`);
    return value;
  };
  return {
    appOrigin: target.origin,
    tagPath: target.pathname,
    proof: {
      mode: param("mode"),
      accessVersion: Number(param("av")),
      revision: Number(param("rv")),
      nonce: param("nonce"),
      exp: Number(param("exp")),
      sig: param("sig"),
    },
  };
}

function cookieFrom(response) {
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map((entry) => entry.split(";", 1)[0]).find((entry) => entry.startsWith("myqr24_tag_access="));
  if (!cookie) throw new Error("Staging-Session hat kein myqr24_tag_access-Cookie gesetzt");
  return cookie;
}

async function mirrorTag(tagId, options, environment) {
  const { appOrigin, tagPath, proof } = await fetchBootstrap(tagId);
  if (tagPath !== `/tag/${tagId}`) throw new Error(`Redirect zeigt auf ${tagPath} statt /tag/${tagId}`);

  const pin = options.pins[tagId];
  let session;
  if (proof.mode === "pin_required") {
    if (!pin) throw new Error("TAG ist PIN-geschützt, aber es wurde kein --pin angegeben");
    session = await fetch(`${appOrigin}/api/verify-pin`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tagId, pin, ...proof }),
    });
  } else if (proof.mode === "public") {
    session = await fetch(`${appOrigin}/api/v1/tags/${tagId}/access/public`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(proof),
    });
  } else {
    throw new Error(`Schutzmodus ${proof.mode} wird nicht gespiegelt`);
  }
  if (session.status !== 200) throw new Error(`Session-Aufbau in Staging lieferte HTTP ${session.status}`);
  const cookie = cookieFrom(session);
  await session.arrayBuffer();

  const content = await fetch(`${appOrigin}/api/v1/tags/${tagId}/content?elements=true&items=true`, {
    headers: { cookie },
  });
  if (content.status !== 200) throw new Error(`Staging-Content lieferte HTTP ${content.status}`);
  const document = await content.json();

  const apiPort = Number(environment.LOCAL_TAG_APP_API_PORT ?? 8787);
  const imported = await fetch(`http://127.0.0.1:${apiPort}/api/local/import`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-myqr24-local-seed": environment.LOCAL_APP_LOCAL_SEED_KEY ?? "",
    },
    body: JSON.stringify({
      tagId,
      revision: document.revision ?? proof.revision,
      protectionMode: proof.mode,
      accessVersion: proof.accessVersion,
      ...(pin ? { pin } : {}),
      replace: options.replace,
      content: document,
    }),
  });
  const result = await imported.json();
  if (!imported.ok) throw new Error(`lokaler Import lieferte HTTP ${imported.status}: ${JSON.stringify(result)}`);

  const state = result.status === "imported"
    ? `revision ${result.revision}, ${result.elements} Elemente, ${result.items} Items`
    : `übersprungen (${result.reason})`;
  console.log(`  ${tagId} (${proof.mode}): ${state}`);
  return result;
}


/** Routing-SQL aus der Projektion der Application API erzeugen. */
function writeRoutingSql(routing) {
  const timestamp = "2026-11-17T00:00:00.000Z";
  const pattern = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;
  const statements = [];
  for (const entry of routing) {
    const tagId = String(entry.tagId ?? "");
    if (!pattern.test(tagId)) throw new Error(`Ungültige TAG-ID in der Routing-Projektion: ${tagId}`);
    const externalUrl = entry.externalUrl ? `'${String(entry.externalUrl).replaceAll("'", "''")}'` : "NULL";
    statements.push(`DELETE FROM tag_routing WHERE tag_id = '${tagId}';`);
    statements.push(
      "INSERT INTO tag_routing (tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, schema_version, updated_at) "
      + `VALUES ('${tagId}', '${entry.status}', '${entry.targetType}', ${externalUrl}, '${entry.protectionMode}', `
      + `${entry.accessVersion}, ${entry.contentRevision}, ${entry.schemaVersion}, '${timestamp}');`,
    );
  }
  writeFileSync(routingSqlFile, statements.join("\n"), "utf8");
  return statements.length / 2;
}

function runCompose(args) {
  const result = spawnSync(
    "docker",
    ["compose", "--env-file", environmentFile, "-f", composeFile, ...args],
    { cwd: repositoryRoot, stdio: "inherit" },
  );
  if (result.status !== 0) throw new Error(`docker compose ${args.join(" ")} ist fehlgeschlagen (${result.status})`);
}

async function syncEdge(environment) {
  const apiPort = Number(environment.LOCAL_TAG_APP_API_PORT ?? 8787);
  const response = await fetch(`http://127.0.0.1:${apiPort}/api/local/routing`, {
    headers: { "x-myqr24-local-seed": environment.LOCAL_APP_LOCAL_SEED_KEY ?? "" },
  });
  if (!response.ok) throw new Error(`Routing-Projektion lieferte HTTP ${response.status}`);
  const body = await response.json();
  const count = writeRoutingSql(body.routing ?? []);
  console.log(`  Routing-Projektion: ${count} TAGs -> ${routingSqlFile}`);

  runCompose([
    "--profile", "cloudflare", "exec", "-T", "edge-router",
    "npx", "wrangler", "d1", "execute", "66666666-7777-4888-8999-aaaaaaaaaaaa",
    "--local", "--persist-to", "/data/edge-router",
    "--config", "wrangler.local.toml",
    "--file", "/seed/generated-routing.sql",
  ]);
  runCompose(["--profile", "cloudflare", "restart", "edge-router"]);
  await new Promise((resolve) => setTimeout(resolve, 15_000));
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const environment = readEnvironment();

  console.log(`Spiegele ${options.tags.length} TAG(s) aus ${STAGING_SCAN_ORIGIN} in den lokalen Stack:`);
  const results = [];
  for (const tagId of options.tags) {
    results.push(await mirrorTag(tagId, options, environment));
  }

  const imported = results.filter((result) => result.status === "imported").length;
  console.log(`\nImport: ${imported} neu/aktualisiert, ${results.length - imported} unverändert.`);

  if (!options.sync) {
    console.log("Docker-Sync übersprungen (--no-sync): die Edge-D1 kennt die Routing-Zeilen noch nicht.");
    return;
  }

  await syncEdge(environment);
  console.log("\nFertig. Scan-Einstieg: http://localhost:8786/t/<tagId>, Prüfung mit: npm run local:chain");
}

await main();

