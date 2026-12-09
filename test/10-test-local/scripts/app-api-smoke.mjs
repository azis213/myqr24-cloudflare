/**
 * Smoke-Test der lokalen TAG Application API.
 *
 * Modi (APP_API_SMOKE_EXPECT):
 *   basic  Fail-closed-Checks ohne Session (Neustart ohne Seeding)
 *   seed   vollständiger Zugangspfad für alle Fixtures (nach dem Seeding)
 *
 * Die Fixtures selbst stehen in `apps/tag-app/workers/local-seed.ts`; die
 * Erwartungen hier sind der Gegentest dazu (Revision, Schutzmodus, PIN).
 */
const baseUrl = (process.env.APP_API_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const expectation = (process.env.APP_API_SMOKE_EXPECT ?? "basic").toLowerCase();
const bootstrapSecret = process.env.APP_BOOTSTRAP_SECRET_S01;

const FIXTURES = [
  { tagId: "ab12cd", mode: "public", accessVersion: 1, revision: 8, contentId: "1850000000000000", elementId: "cel_gallery" },
  { tagId: "htalck1wk3", mode: "public", accessVersion: 1, revision: 1, contentId: "1850000000000101", elementId: "cel_gallery" },
  { tagId: "7vm5m66gvt", mode: "pin_required", accessVersion: 1, revision: 2, pin: "246813", contentId: "1850000000000103", elementId: "cel_gallery" },
  { tagId: "h3hv59rxds", mode: "pin_required", accessVersion: 1, revision: 1, pin: "135791", contentId: "1850000000000104", elementId: "cel_image" },
];

function base64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

async function signBootstrap(secret, { tagId, mode, accessVersion, revision }) {
  const nonce = base64Url(crypto.getRandomValues(new Uint8Array(18)));
  const exp = Math.floor(Date.now() / 1000) + 30;
  const payload = [
    "myqr24/pwa-bootstrap/v1",
    `tag=${tagId}`,
    `mode=${mode}`,
    `accessVersion=${accessVersion}`,
    `revision=${revision}`,
    `nonce=${nonce}`,
    `exp=${exp}`,
  ].join("\n");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = base64Url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return { mode, accessVersion, revision, nonce, exp, sig: signature };
}

async function sessionFor(fixture, pin) {
  const proof = await signBootstrap(bootstrapSecret, fixture);
  const target = pin === undefined
    ? `${baseUrl}/api/v1/tags/${fixture.tagId}/access/public`
    : `${baseUrl}/api/verify-pin`;
  const body = pin === undefined ? proof : { tagId: fixture.tagId, pin, ...proof };
  return fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function basicSmoke() {
  const anonymous = await fetch(`${baseUrl}/api/v1/tags/ab12cd/content`);
  if (anonymous.status !== 404) {
    throw new Error(`content must stay fail-closed without a session, got HTTP ${anonymous.status}`);
  }

  const publisher = await fetch(`${baseUrl}/api/v1/tags/ab12cd/content/template`);
  if (publisher.status !== 401) {
    throw new Error(`publisher template route must require auth, got HTTP ${publisher.status}`);
  }

  const media = await fetch(`${baseUrl}/api/get-image-url`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tagId: "ab12cd", contentId: "1850000000000000", variant: "cover" }),
  });
  if (media.status !== 404) {
    throw new Error(`local media signer should stay fail-closed, got HTTP ${media.status}`);
  }

  const localApi = await fetch(`${baseUrl}/api/local/seed`, { method: "POST" });
  if (localApi.status !== 404) {
    throw new Error(`local seed API must require the seed key, got HTTP ${localApi.status}`);
  }

  console.log("App API smoke OK (basic): fail-closed content, publisher auth, media signer and local API.");
}

async function assertContent(fixture, cookie) {
  const response = await fetch(`${baseUrl}/api/v1/tags/${fixture.tagId}/content?elements=true&items=true`, {
    headers: { cookie },
  });
  if (response.status !== 200) {
    throw new Error(`${fixture.tagId}: content failed with HTTP ${response.status}`);
  }
  const body = await response.json();
  if (body.tagId !== fixture.tagId) throw new Error(`${fixture.tagId}: content response has a foreign tagId`);
  if (body.revision !== fixture.revision) {
    throw new Error(`${fixture.tagId}: expected revision ${fixture.revision}, got ${body.revision}`);
  }
  if (!Array.isArray(body.view?.vault?.blocks) || body.view.vault.blocks.length === 0) {
    throw new Error(`${fixture.tagId}: view.vault.blocks is missing`);
  }

  const element = body.elements?.find((entry) => entry.id === fixture.elementId);
  if (!element) throw new Error(`${fixture.tagId}: element ${fixture.elementId} is missing`);
  const item = element.items?.find((entry) => entry.contentId === fixture.contentId);
  if (!item) {
    throw new Error(`${fixture.tagId}: item ${fixture.contentId} is missing in ${fixture.elementId}`);
  }

  // Item-Medien laufen über R2 (ohne Signer) und müssen lokal echte PNGs liefern.
  const media = await fetch(`${baseUrl}${item.mediaUrl}`, { headers: { cookie } });
  if (media.status !== 200) {
    throw new Error(`${fixture.tagId}: item media failed with HTTP ${media.status}`);
  }
  const contentType = media.headers.get("content-type") ?? "";
  if (!contentType.startsWith("image/png")) {
    throw new Error(`${fixture.tagId}: item media has content-type ${contentType}`);
  }
  const bytes = new Uint8Array(await media.arrayBuffer());
  if (bytes.length < 100 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    throw new Error(`${fixture.tagId}: item media is not a PNG`);
  }
}

async function seedSmoke() {
  if (!bootstrapSecret) {
    console.error("APP_BOOTSTRAP_SECRET_S01 is required for the seed smoke");
    process.exit(1);
  }

  for (const fixture of FIXTURES) {
    if (fixture.mode === "public") {
      const publicResponse = await sessionFor(fixture);
      if (publicResponse.status !== 200) {
        const detail = await publicResponse.text();
        throw new Error(`${fixture.tagId}: public access failed with HTTP ${publicResponse.status}: ${detail}`);
      }
      const cookie = (publicResponse.headers.get("set-cookie") ?? "").split(";", 1)[0];
      if (!cookie.startsWith("myqr24_tag_access=")) {
        throw new Error(`${fixture.tagId}: public access did not set a session cookie`);
      }
      await assertContent(fixture, cookie);
      console.log(`  public  ${fixture.tagId}: Session + Content + Item-Medien OK`);
      continue;
    }

    const publicAccess = await sessionFor(fixture);
    if (publicAccess.status !== 404) {
      throw new Error(`${fixture.tagId}: public access must be impossible, got HTTP ${publicAccess.status}`);
    }

    const wrongResponse = await sessionFor(fixture, String(Number(fixture.pin) + 1));
    if (wrongResponse.status !== 404) {
      throw new Error(`${fixture.tagId}: wrong PIN must answer 404, got HTTP ${wrongResponse.status}`);
    }

    const otherTag = FIXTURES.find((entry) => entry.mode === "pin_required" && entry.tagId !== fixture.tagId);
    if (otherTag) {
      const foreignPin = await sessionFor(fixture, otherTag.pin);
      if (foreignPin.status !== 404) {
        throw new Error(`${fixture.tagId}: the PIN of ${otherTag.tagId} must not open this TAG`);
      }
    }

    const pinResponse = await sessionFor(fixture, fixture.pin);
    if (pinResponse.status !== 200) {
      const detail = await pinResponse.text();
      throw new Error(`${fixture.tagId}: correct PIN failed with HTTP ${pinResponse.status}: ${detail}`);
    }
    const cookie = (pinResponse.headers.get("set-cookie") ?? "").split(";", 1)[0];
    await assertContent(fixture, cookie);
    console.log(`  pin     ${fixture.tagId}: falscher/fremder PIN 404, PIN ${fixture.pin} OK, Content + Medien OK`);

    const stillAnonymous = await fetch(`${baseUrl}/api/v1/tags/${fixture.tagId}/content`);
    if (stillAnonymous.status !== 404) {
      throw new Error(`${fixture.tagId}: content without a session must stay 404`);
    }
  }

  const media = await fetch(`${baseUrl}/api/get-image-url`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tagId: "ab12cd", contentId: "1850000000000000", variant: "cover" }),
  });
  if (media.status !== 404) {
    throw new Error(`local media signer should stay fail-closed, got HTTP ${media.status}`);
  }

  console.log("App API smoke OK (seed): public + PIN access, D1/R2 content, item media and fail-closed signer.");
}

if (expectation === "seed") {
  await seedSmoke();
} else {
  await basicSmoke();
}

