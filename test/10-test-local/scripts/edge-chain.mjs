/**
 * Browser-Kette des lokalen Docker-Stacks.
 *
 * Der Browser geht nie direkt auf `/tag/{id}`: der Edge-Router signiert den
 * Bootstrap, die PWA tauscht die Signatur gegen ein Session-Cookie und lädt
 * danach den Content. Dieses Skript prüft genau diese Kette über HTTP:
 *
 *   1. GET  {EDGE}/t/{tagId}                     -> 302 mit mode/av/rv/nonce/exp/sig
 *   2. GET  {APP}/tag/{tagId}                    -> 200 (SPA-Fallback des Deep Links)
 *   3. POST {APP}/api/v1/tags/{tagId}/access/public | {APP}/api/verify-pin
 *                                                -> 200 + Set-Cookie
 *   4. GET  {APP}/api/v1/tags/{tagId}/content?elements=true&items=true
 *                                                -> 200 mit Blöcken und Items
 *   5. GET  {APP}{item.mediaUrl}                 -> 200 image/png
 *
 * `{APP}` ist der Vite-Dev-Server (5173) oder das nginx-PWA-Image (4174) – beide
 * proxy'en `/api/*` an die Application API, wie es `app-edge` in Staging tut.
 */
import http from "node:http";

const edgeBase = (process.env.EDGE_BASE_URL ?? "http://127.0.0.1:8786").replace(/\/$/, "");
const appOverride = (process.env.APP_BASE_URL ?? "").replace(/\/$/, "");
const scanHost = process.env.SCAN_HOST ?? "s.qr4.uk";

const FIXTURES = [
  { tagId: "ab12cd", mode: "public" },
  { tagId: "htalck1wk3", mode: "public" },
  { tagId: "7vm5m66gvt", mode: "pin_required", pin: "246813" },
  { tagId: "h3hv59rxds", mode: "pin_required", pin: "135791" },
];

// Optional: die vom Betreiber publizierten TAGs (lokal vorhanden, wenn sie dort
// veröffentlicht oder mit `npm run local:mirror` gespiegelt wurden). Ohne
// `mode` gilt der Modus, den der Edge-Redirect meldet.
if (process.env.CHECK_PUBLISHED === "1") {
  FIXTURES.push(
    { tagId: "g3brcxowbb" },
    { tagId: "56cvus01p4" },
    { tagId: "nk6tfgiery", pin: process.env.PUBLISHED_PIN },
  );
}

/** Der Scan-Host wird über den Host-Header adressiert; `fetch` darf das nicht. */
function edgeRedirect(tagId) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${edgeBase}/t/${tagId}`);
    const request = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: "GET",
        // Eigener Agent ohne Keep-Alive: wrangler dev schließt Antworten ohne
        // Body-Bildung, und ein wiederverwendeter Socket bringt den
        // undici-Parser des nächsten `fetch` durcheinander.
        agent: new http.Agent({ keepAlive: false }),
        headers: { host: scanHost, connection: "close" },
      },
      (response) => {
        // Body vollständig auslesen, sonst bricht der Socket mitten im Stream ab.
        response.resume();
        response.on("end", () => resolve({ status: response.statusCode, location: response.headers.location }));
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    request.end();
  });
}

function bootstrapFrom(location) {
  const url = new URL(location);
  const param = (name) => {
    const value = url.searchParams.get(name);
    if (!value) throw new Error(`Bootstrap-Parameter ${name} fehlt in ${location}`);
    return value;
  };
  return {
    mode: param("mode"),
    accessVersion: Number(param("av")),
    revision: Number(param("rv")),
    nonce: param("nonce"),
    exp: Number(param("exp")),
    sig: param("sig"),
  };
}

async function openSession(appBase, tagId, mode, proof, pin) {
  const target = mode === "public"
    ? `${appBase}/api/v1/tags/${tagId}/access/public`
    : `${appBase}/api/verify-pin`;
  const body = mode === "public" ? proof : { tagId, pin, ...proof };
  return fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function drain(response) {
  try {
    await response.arrayBuffer();
  } catch {
    // Fehlerantworten ohne Body sind unkritisch.
  }
}

/** PNG, JPEG, GIF oder WebP an den Magic Bytes erkennen. */
function isImage(bytes) {
  if (bytes.length < 12) return false;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return true;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return true;
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (head === "GIF8") return true;
  return head === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

async function run() {
  let failures = 0;

  for (const fixture of FIXTURES) {
    const label = `${fixture.tagId} (${fixture.mode})`;
    try {
      const redirect = await edgeRedirect(fixture.tagId);
      if (redirect.status !== 302 || !redirect.location) {
        throw new Error(`Edge lieferte ${redirect.status} statt 302`);
      }
      const target = new URL(redirect.location);
      if (target.pathname !== `/tag/${fixture.tagId}`) {
        throw new Error(`Edge-Redirect zeigt auf ${redirect.location} statt auf /tag/${fixture.tagId}`);
      }
      // Der Browser folgt dem Redirect auf genau diese Origin (localhost:5173 für
      // den Dev-Server bzw. localhost:4174 für das PWA-Image).
      const appBase = appOverride || target.origin;
      const proof = bootstrapFrom(redirect.location);
      if (fixture.mode && proof.mode !== fixture.mode) {
        throw new Error(`Bootstrap-Modus ${proof.mode} statt ${fixture.mode}`);
      }
      if (proof.mode === "pin_required" && !fixture.pin) {
        throw new Error("TAG ist PIN-geschützt, aber es ist kein PIN bekannt (PUBLISHED_PIN setzen)");
      }

      const deepLink = await fetch(`${appBase}/tag/${fixture.tagId}`);
      if (deepLink.status !== 200) {
        throw new Error(`Deep Link /tag/${fixture.tagId} lieferte HTTP ${deepLink.status}`);
      }
      await drain(deepLink);

      const session = await openSession(appBase, fixture.tagId, proof.mode, proof, fixture.pin);
      if (session.status !== 200) {
        const detail = await session.text();
        throw new Error(`Session-Aufbau lieferte HTTP ${session.status}: ${detail}`);
      }
      const cookie = (session.headers.get("set-cookie") ?? "").split(";", 1)[0];
      await drain(session);
      if (!cookie.startsWith("myqr24_tag_access=")) {
        throw new Error("Set-Cookie fehlt oder hat ein fremdes Format");
      }

      const content = await fetch(`${appBase}/api/v1/tags/${fixture.tagId}/content?elements=true&items=true`, {
        headers: { cookie },
      });
      if (content.status !== 200) {
        throw new Error(`Content lieferte HTTP ${content.status}`);
      }
      const body = await content.json();
      const blocks = body.view?.vault?.blocks ?? [];
      const items = (body.elements ?? []).flatMap((element) => element.items ?? []);
      if (blocks.length === 0) throw new Error("view.vault.blocks ist leer");

      let mediaChecked = 0;
      for (const item of items) {
        const media = await fetch(`${appBase}${item.mediaUrl}`, { headers: { cookie } });
        const type = media.headers.get("content-type") ?? "";
        const bytes = new Uint8Array(await media.arrayBuffer());
        if (media.status !== 200) throw new Error(`Item-Medium ${item.contentId} lieferte HTTP ${media.status}`);
        if (item.type === "document") {
          if (!/^(application\/pdf|text\/plain|application\/octet-stream)$/.test(type)) {
            throw new Error(`Dokument ${item.contentId} hat ${type}`);
          }
        } else {
          if (!type.startsWith("image/")) throw new Error(`Item-Medium ${item.contentId} hat ${type}`);
          if (!isImage(bytes)) throw new Error(`Item-Medium ${item.contentId} ist kein bekanntes Bildformat`);
        }
        mediaChecked += 1;
      }

      console.log(`  OK  ${fixture.tagId} (${proof.mode}): 302 -> Session -> ${blocks.length} Blöcke, ${items.length} Items, ${mediaChecked} Medien`);
    } catch (error) {
      failures += 1;
      console.error(`  FAIL ${label}: ${error.message}`);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} TAG(s) fehlgeschlagen (Edge: ${edgeBase}, App: ${appOverride || "Redirect-Ziel"}).`);
    process.exit(1);
  }

  console.log(`\nBrowser-Kette OK für ${FIXTURES.length} TAGs (Edge: ${edgeBase}, App: ${appOverride || "Redirect-Ziel"}).`);
}

await run();
