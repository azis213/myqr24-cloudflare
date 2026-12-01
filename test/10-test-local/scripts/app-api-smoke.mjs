const baseUrl = (process.env.APP_API_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const tagId = "ab12cd";
const accessVersion = 1;
const revision = 8;
// `seed`: vollständiger Datencheck direkt nach dem Seeding (Galerie, Item, Revision 8).
// `basic`: revisionsunabhängiger Health-/Fail-closed-Check für Neustarts ohne Seeding.
const expectation = (process.env.APP_API_SMOKE_EXPECT ?? "basic").toLowerCase();

async function basicSmoke() {
  const anonymous = await fetch(`${baseUrl}/api/v1/tags/${tagId}/content`);
  if (anonymous.status !== 404) {
    throw new Error(`content must stay fail-closed without a session, got HTTP ${anonymous.status}`);
  }

  const publisher = await fetch(`${baseUrl}/api/v1/tags/${tagId}/content/template`);
  if (publisher.status !== 401) {
    throw new Error(`publisher template route must require auth, got HTTP ${publisher.status}`);
  }

  const media = await fetch(`${baseUrl}/api/get-image-url`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tagId, contentId: "1850000000000000", variant: "cover" }),
  });
  if (media.status !== 404) {
    throw new Error(`local media signer should stay fail-closed, got HTTP ${media.status}`);
  }

  console.log("App API smoke OK (basic): fail-closed content, publisher auth and media signer.");
}

async function seedSmoke() {
  const secret = process.env.APP_BOOTSTRAP_SECRET_S01;
  if (!secret) {
    console.error("APP_BOOTSTRAP_SECRET_S01 is required for the seed smoke");
    process.exit(1);
  }

  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 30;
  const payload = [
    "myqr24/pwa-bootstrap/v1",
    `tag=${tagId}`,
    "mode=public",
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
  const signature = Buffer.from(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)),
  ).toString("base64url");

  const access = await fetch(`${baseUrl}/api/v1/tags/${tagId}/access/public`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "public", accessVersion, revision, nonce, exp, sig: signature }),
  });
  if (access.status !== 200) {
    const detail = await access.text();
    throw new Error(`public access failed with HTTP ${access.status}: ${detail}`);
  }
  const setCookie = access.headers.get("set-cookie");
  if (!setCookie) throw new Error("public access did not set a session cookie");
  const cookie = setCookie.split(";", 1)[0];

  const content = await fetch(`${baseUrl}/api/v1/tags/${tagId}/content?items=true`, {
    headers: { cookie },
  });
  if (content.status !== 200) {
    throw new Error(`content failed with HTTP ${content.status}`);
  }
  const body = await content.json();
  if (body.tagId !== tagId) {
    throw new Error("content response does not match the requested TAG");
  }
  if (body.revision !== revision) {
    throw new Error("content response does not match the seeded TAG revision");
  }
  const element = body.elements?.find((entry) => entry.id === "cel_gallery");
  const item = element?.items?.find((entry) => entry.contentId === "1850000000000000");
  if (!element || !item) {
    throw new Error("seeded gallery or item is missing from the content response");
  }

  const media = await fetch(`${baseUrl}/api/get-image-url`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ tagId, contentId: "1850000000000000", variant: "cover" }),
  });
  if (media.status !== 404) {
    throw new Error(`local media signer should stay fail-closed, got HTTP ${media.status}`);
  }

  console.log("App API smoke OK (seed): public session, D1/R2 content and fail-closed media signer.");
}

if (expectation === "seed") {
  await seedSmoke();
} else {
  await basicSmoke();
}
