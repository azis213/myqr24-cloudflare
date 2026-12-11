#!/usr/bin/env node
/**
 * Smoke-Test für eine ausgelieferte home-app.
 *
 * Warum Node statt PowerShell: `Invoke-WebRequest`/`curl.exe` nutzen unter Windows
 * Schannel und scheitern an manchen Netzen mit `HandshakeFailure`, obwohl die Seite
 * erreichbar ist. Node bringt eigene TLS-Unterstützung mit und prüft identisch.
 *
 * Aufruf:
 *   node scripts/smoke.mjs --base https://www-staging.myqr24.com
 *   node scripts/smoke.mjs --base https://www-staging.myqr24.com --strict --retries 6 --delay 10
 */
const args = process.argv.slice(2);

function arg(name, fallback = "") {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : (args[index + 1] ?? fallback);
}

const base = arg("base").replace(/\/+$/, "");
const strict = args.includes("--strict");
const retries = Number.parseInt(arg("retries", "6"), 10);
const delaySeconds = Number.parseInt(arg("delay", "10"), 10);

if (base === "") {
  console.error("Aufruf: node scripts/smoke.mjs --base <url> [--strict]");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url, { method = "GET" } = {}) {
  let lastError = "";

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, { method, redirect: "manual" });
      return { response, attempts: attempt };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);

      if (attempt < retries) {
        console.log(`    ${url}: Versuch ${attempt}/${retries} fehlgeschlagen (${lastError})`);
        await sleep(delaySeconds * 1000);
      }
    }
  }

  throw new Error(`${url} nicht erreichbar: ${lastError}`);
}

const failures = [];
const checks = [];

function check(name, condition, detail) {
  checks.push({ name, ok: condition, detail });

  if (!condition) {
    failures.push(`${name}: ${detail}`);
  }
}

const baseUrl = base;

try {
  const { response: home, attempts } = await fetchWithRetry(`${baseUrl}/de/`);
  const html = await home.text();

  check("GET /de/ -> 200", home.status === 200, `Status ${home.status}`);
  check("Titel enthaelt myQR24", /<title>[^<]*myQR24/.test(html), "kein myQR24 im Titel");
  check("genau eine h1", (html.match(/<h1[\s>]/g) ?? []).length === 1, "h1-Anzahl ungleich 1");
  check("keine externen Skripte", !/src="https?:\/\//.test(html), "Drittanbieter-Ressource gefunden");

  const csp = home.headers.get("content-security-policy") ?? "";
  check("CSP gesetzt", csp !== "", "Header fehlt");
  check("CSP ohne unsafe-inline", !csp.includes("unsafe-inline"), "unsafe-inline in CSP");
  check("nosniff gesetzt", (home.headers.get("x-content-type-options") ?? "") === "nosniff", "Header fehlt");

  if (attempts > 1) {
    console.log(`    (/de/ war erst im Versuch ${attempts} erreichbar)`);
  }

  const { response: health } = await fetchWithRetry(`${baseUrl}/healthz`);
  const payload = await health.text();

  let healthOk = false;

  try {
    healthOk = JSON.parse(payload).status === "ok";
  } catch {
    healthOk = false;
  }

  check("GET /healthz -> ok", health.status === 200 && healthOk, `Status ${health.status}`);

  const { response: root } = await fetchWithRetry(`${baseUrl}/`);
  check("GET / leitet um", root.status === 301 || root.status === 302, `Status ${root.status}`);

  /*
   * Login-Rücksprung: Die Seite muss erreichbar sein und den PKCE-Tausch
   * anstoßen. Achtung: `/auth/callback` ohne Schrägstrich antwortet 308.
   */
  const { response: callback } = await fetchWithRetry(`${baseUrl}/auth/callback/?code=smoke`);
  const callbackHtml = await callback.text();
  check(
    "GET /auth/callback/?code=… -> 200 mit PKCE-Seite",
    callback.status === 200 && callbackHtml.includes("data-auth-message"),
    `Status ${callback.status}`,
  );
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
}

for (const entry of checks) {
  console.log(`    ${entry.ok ? "ok  " : "FEHL"} ${entry.name}${entry.ok ? "" : ` (${entry.detail})`}`);
}

if (failures.length > 0) {
  console.log("");
  console.log(`Smoke-Test: ${failures.length} Fehler`);

  for (const failure of failures) {
    console.log(`  - ${failure}`);
  }

  console.log("");
  console.log("Moegliche Ursachen:");
  console.log("  - Die Custom Domain ist noch nicht mit dem Pages-Projekt verbunden.");
  console.log("    Cloudflare-Dashboard: Workers & Pages -> myqr24-home -> Custom domains -> Set up a domain");
  console.log("    (Wrangler 4.x hat keinen CLI-Befehl fuer Pages-Domains.)");
  console.log("  - Ein bestehender DNS-Eintrag (z. B. Wildcard *.myqr24.com) zeigt auf einen anderen Ursprung.");
  console.log("  - Die erste Auslieferung liegt unter https://<projekt>.pages.dev bzw. https://<branch>.<projekt>.pages.dev");

  if (strict) {
    process.exit(1);
  }

  console.log("");
  console.log("Hinweis: ohne --strict bleibt der Fehler eine Warnung.");
  process.exit(0);
}

console.log("Smoke-Test: ok");
