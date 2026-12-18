#!/usr/bin/env node
/**
 * Smoke-Test der TAG-Verwaltung auf Staging (Umsetzungsplan T9).
 *
 * Prüft genau die Punkte, die ein Deploy kaputt machen kann:
 *  1. `/tarife` liefert die SPA-Shell (200)
 *  2. `/api/v1/tariffs` antwortet mit `configVersion` (KV gebunden)
 *  3. `/api/v1/tags` ohne Token ist 401 (Auth aktiv)
 *  4. `/api/v1/tags/issuance` ohne Token ist 401
 *  5. die öffentliche TAG-Ansicht `/tag/{id}` bleibt unverändert (200)
 *  6. `/accounts/tags` liefert die Shell (Deep-Link in die Verwaltung)
 *  7. `/accounts/collections/scans` liefert die Shell (Sammlung im Verwaltungsmenü)
 *  8. `/api/v1/me/collections/scans` ohne Token ist 401 (Merkliste geschützt)
 *  9. `/scanner` liefert die Shell (Scanner lädt als eigener Chunk)
 * 10. die Konto-Seiten (`configurations`, `messages`, `payments`) liefern die Shell
 *
 * Aufruf: node apps/tag-app/scripts/smoke-admin.mjs --base https://app-staging.myqr24.com
 */

const args = process.argv.slice(2);
const baseIndex = args.indexOf("--base");
const base = (baseIndex >= 0 ? args[baseIndex + 1] : "https://app-staging.myqr24.com").replace(/\/+$/, "");
const exampleTag = process.env.EXAMPLE_TAG_ID ?? "56cvus01p4";

const checks = [];
let failed = 0;

async function check(name, path, predicate) {
  const url = `${base}${path}`;
  try {
    const response = await fetch(url, { redirect: "manual" });
    const body = response.status === 200 ? await response.text() : "";
    const result = await predicate(response, body);
    const ok = result === true || (result && result.ok);
    checks.push({ name, status: response.status, ok, detail: result?.detail ?? "" });
    if (!ok) failed += 1;
  } catch (error) {
    checks.push({ name, status: "ERR", ok: false, detail: String(error) });
    failed += 1;
  }
}

await check("Tarifseite (Shell)", "/tarife", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: "keine Shell" },
);

await check("Tarife (API, KV)", "/api/v1/tariffs", async (response, body) => {
  if (response.status !== 200) return { ok: false, detail: `HTTP ${response.status}` };
  const parsed = JSON.parse(body);
  return parsed.configVersion && Array.isArray(parsed.tiers) && parsed.tiers.length > 0
    ? true
    : { ok: false, detail: "keine Stufen" };
});

await check("Meine Tags ohne Token", "/api/v1/tags", (response) =>
  response.status === 401 ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Issuance ohne Token", "/api/v1/tags/issuance?art=event", (response) =>
  response.status === 401 ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Verwaltung ohne Sitzung (Shell)", "/accounts/tags", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Öffentliche TAG-Ansicht unverändert", `/tag/${exampleTag}`, (response) =>
  response.status === 200 ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Merkliste ohne Token", "/api/v1/me/collections/scans", (response) =>
  response.status === 401 ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Meine Scans (Shell)", "/accounts/collections/scans", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Konto-Einstellungen (Shell)", "/accounts/configurations", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Benachrichtigungen (Shell)", "/accounts/messages", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Zahlungen (Shell)", "/accounts/payments", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

await check("Scanner (Shell, eigener Chunk)", "/scanner", (response, body) =>
  response.status === 200 && body.includes('<div id="root">') ? true : { ok: false, detail: `HTTP ${response.status}` },
);

for (const entry of checks) {
  console.log(`${entry.ok ? "ok  " : "FAIL"} ${entry.name} (${entry.status})${entry.detail ? ` – ${entry.detail}` : ""}`);
}

if (failed > 0) {
  console.error(`\n${failed} Prüfung(en) fehlgeschlagen.`);
  process.exit(1);
}
console.log("\nAlle Prüfungen erfolgreich.");
