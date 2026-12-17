import { hashPin } from "../workers/pin-hash";
import { describe, expect, it } from "vitest";
import { handleAppApiRequest } from "../workers/app-api";
import { handleTagTestAdminRequest } from "../workers/tag-test-admin";

const secret = "bootstrap-test-secret";
const pepper = "server-only-pepper";
const routing = { tag_id: "ab12cd", status: "active", target_type: "internal", protection_mode: "pin_required", access_version: 3, content_revision: 8 };

function b64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
async function hmac(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
}
async function bootstrap(mode = "pin_required") {
  const nonce = "test-bootstrap-nonce";
  const exp = Math.floor(Date.now() / 1000) + 30;
  const payload = ["myqr24/pwa-bootstrap/v1", "tag=ab12cd", `mode=${mode}`, "accessVersion=3", "revision=8", `nonce=${nonce}`, `exp=${exp}`].join("\n");
  return { mode, accessVersion: 3, revision: 8, nonce, exp, sig: await hmac(payload) };
}

function fakeEnvironment(protectionMode: "public" | "pin_required" = "pin_required") {
  const sessions: Array<Record<string, unknown>> = [];
  const throttles = new Map<string, { failed_attempts: number; locked_until: string | null }>();
  const r2Keys: string[] = [];
  const signerBodies: Array<Record<string, unknown>> = [];
  let accessVersion = 3;
  let signerRequests = 0;
  const r2Objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const deletedR2Keys: string[] = [];
  const uploadedFilenames = new Map<number, string>();
  const uploadedVariants: Array<{ content_id: number; variant: string }> = [];
  let failNextBatch = false;
  let elementType = "gallery";
  let elementItemCount = 0;
  const batchStatements: Array<{ sql: string; values: unknown[] }> = [];
  const pinHashPromise = hashPin("ab12cd", "123456", pepper);
  const tagDocument = {
    schema: "myqr24-tag-content-v2",
    tagNumericId: "623187229",
    tagId: "ab12cd",
    revision: 8,
    view: { tag: { id: "ab12cd", displayName: "Test", presentation: "standard" }, vault: { blocks: [] }, enabledFeatures: ["vault"] },
    elements: [{
      elementId: "cel_gallery",
      elementType: "gallery",
      payload: {
        title: "Testgalerie",
        items: { mode: "dynamic", slotIds: ["images"] },
        slots: [{ slotId: "images", accepts: ["image"], min: 0, max: 48, required: false }],
        actions: {
          upload: {
            enabled: true,
            principals: ["owner", "guest"],
            acceptedTypes: ["image"],
            afterUpload: "ready",
            guestScope: "ownOnly",
          },
        },
      },
    }],
  };
  const env = {
    APP_BOOTSTRAP_SECRET_S01: secret,
    APP_PIN_PEPPER_S01: pepper,
    APP_MEDIA_SIGNER_KEY_S01: "service-key",
    TAG_CONTENT_API_KEY_S01: "content-api-test-key",
    PRIVATE_CONTENT: {
      get: async (key: string) => {
        r2Keys.push(key);
        if (key === "content/v1/tags/623187229/tag-rev8.json") return { json: async () => tagDocument };
        const stored = r2Objects.get(key);
        if (!stored) return null;
        return {
          size: stored.bytes.byteLength,
          body: new ReadableStream({ start(controller) { controller.enqueue(stored.bytes); controller.close(); } }),
          httpMetadata: { contentType: stored.contentType },
          httpEtag: '"test-etag"',
        };
      },
      put: async (key: string, value: ArrayBuffer | ArrayBufferView | string, options?: { httpMetadata?: { contentType?: string } }) => {
        const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        r2Objects.set(key, { bytes: new Uint8Array(bytes), contentType: options?.httpMetadata?.contentType ?? "application/octet-stream" });
      },
      delete: async (key: string) => { deletedR2Keys.push(key); r2Objects.delete(key); },
    },
    MEDIA_SIGNER: {
      fetch: async (_url: string, init: RequestInit) => {
        signerRequests++;
        signerBodies.push(typeof init.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        return Response.json({ url: "https://r2.example.test/signed", expiresAt: 60, contentType: "image/webp" });
      },
    },
    APP_DB: {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              sql,
              values,
              async first() {
                if (sql.includes("FROM tag_routing")) return { ...routing, protection_mode: protectionMode, access_version: accessVersion };
                if (sql.includes("FROM tag_content AS tc") && sql.includes("JOIN tag_routing")) return { tag_numeric_id: 623187229, status: "active", target_type: "internal" };
                if (sql.includes("FROM tag_content_elements AS element") && sql.includes("MAX(assignment.display_order)")) return { content_element_type: elementType, visibility: "public", max_display_order: -1, item_count: elementItemCount };
                if (sql.includes("FROM tag_content_elements WHERE")) return { visibility: "public" };
                if (sql.includes("FROM tag_routing WHERE tag_id")) return { status: "active", target_type: "internal" };
                if (sql.includes("FROM tag_content WHERE tag_base36_id")) return { tag_numeric_id: 623187229, tag_base36_id: "ab12cd", content_revision: 8, content_file: "tag-rev8.json", content_sha256: "a".repeat(64), content_bytes: 1, content_type: "application/json" };
                if (sql.includes("FROM tag_content AS tc") && sql.includes("JOIN tag_content_element_items") && sql.includes("assignment.content_id")) return { content_id: Number(values[1]), owner_tag_numeric_id: 623187229, content_item_type: "image", original_filename: "same.png", status: "ready", element_visibility: "public", assignment_visibility: "public", content_element_id: "cel_gallery", scope: "tag" };
                if (sql.includes("FROM tag_content_items WHERE content_id")) return { content_id: Number(values[0]), owner_tag_numeric_id: 623187229, original_filename: uploadedFilenames.get(Number(values[0])) ?? "test.jpg", status: "ready" };
                if (sql.includes("FROM tag_content AS tc") && sql.includes("assignment.content_id")) return { content_id: Number(values[1]), owner_tag_numeric_id: 623187229, content_item_type: "image", original_filename: "test.jpg", status: "ready", element_visibility: "public", assignment_visibility: "public", content_element_id: "cel_gallery", scope: "tag" };
                if (sql.includes("FROM tag_content_elements AS element") && sql.includes("MAX(assignment.display_order)")) return { content_element_type: elementType, visibility: "public", max_display_order: -1, item_count: elementItemCount };
                if (sql.includes("FROM tag_pin_credentials")) return { pin_hash: await pinHashPromise };
                if (sql.includes("FROM tag_pin_throttles")) return throttles.get(`${values[0]}:${values[1]}`) ?? null;
                if (sql.includes("FROM tag_access_sessions")) {
                  const found = sessions.find((session) => session.token_hash === values[0] && session.tag_id === values[1]);
                  return found ?? null;
                }
                return null;
              },
              async all() {
                if (sql.includes("FROM tag_content_media_variants")) {
                  return { results: uploadedVariants.filter((variant) => variant.content_id === Number(values[0])) };
                }
                if (sql.includes("FROM tag_content_element_items AS assignment")) {
                  return { results: [{ content_element_id: "cel_gallery", content_id: 1850000000000000, content_item_type: "image", title: "Testbild", alt_text: "Testbeschreibung", original_filename: "Titelbild.jpg", display_order: 0, visibility: "public", created_at: "2026-11-20T10:00:00.000Z" }] };
                }
                if (sql.includes("FROM tag_content_elements")) {
                  return { results: [{ content_element_id: "cel_gallery", content_element_type: "gallery", display_order: 0, visibility: "public" }] };
                }
                return { results: [] };
              },
              async run() {
                if (sql.startsWith("INSERT INTO tag_content_items")) {
                  uploadedFilenames.set(Number(values[0]), String(values[4]));
                  return { success: true, meta: { changes: 1 } };
                }
                if (sql.startsWith("INSERT INTO tag_access_sessions")) sessions.push({ id: values[0], tag_id: values[1], token_hash: values[2], access_version: values[3], scope: values[4], expires_at: values[5], revoked_at: null });
                if (sql.startsWith("UPDATE tag_content_items SET status = 'ready'")) return { success: true, meta: { changes: 1 } };
                if (sql.startsWith("DELETE FROM tag_content_items")) return { success: true, meta: { changes: 1 } };
                if (sql.startsWith("DELETE FROM tag_pin_throttles")) throttles.delete(`${values[0]}:${values[1]}`);
                if (sql.startsWith("INSERT INTO tag_pin_throttles")) {
                  const key = `${values[0]}:${values[1]}`;
                  throttles.set(key, { failed_attempts: Number(values[2]), locked_until: values[3] as string | null });
                }
                return { success: true };
              },
            };
          },
        };
      },
    },
  } as unknown as Parameters<typeof handleAppApiRequest>[1];
  const db = env.APP_DB as unknown as { batch: (statements: unknown[]) => Promise<unknown> };
  db.batch = async (statements: unknown[]) => {
    if (failNextBatch) {
      failNextBatch = false;
      throw new Error("simulated D1 batch failure");
    }
    for (const statement of statements as Array<{ sql?: string; values?: unknown[] }>) {
      if (statement.sql) batchStatements.push({ sql: statement.sql, values: statement.values ?? [] });
      if (statement.sql?.startsWith("INSERT INTO tag_content_media_variants")) {
        uploadedVariants.push({ content_id: Number(statement.values?.[0]), variant: String(statement.values?.[1]) });
      }
      if (statement.sql?.startsWith("DELETE FROM tag_content_media_variants")) {
        for (let index = uploadedVariants.length - 1; index >= 0; index--) {
          if (uploadedVariants[index]?.content_id === Number(statement.values?.[0])) uploadedVariants.splice(index, 1);
        }
      }
    }
    return [];
  };
  return {
    env,
    sessions,
    throttles,
    r2Keys,
    r2Objects,
    deletedR2Keys,
    uploadedVariants,
    batchStatements,
    failBatch: () => { failNextBatch = true; },
    signerBodies,
    setAccessVersion: (value: number) => { accessVersion = value; },
    setElement: (type: string, itemCount: number) => {
      elementType = type;
      elementItemCount = itemCount;
      const entry = tagDocument.elements[0] as { elementType: string; payload: Record<string, unknown> };
      entry.elementType = type;
      entry.payload.items = type === "image"
        ? { mode: "dynamic", slotIds: ["image"] }
        : { mode: "none" };
      entry.payload.slots = [{ slotId: "image", accepts: ["image"], min: 0, max: 12, required: false }];
    },
    withoutUploadRule: () => {
      const entry = tagDocument.elements[0] as { payload: Record<string, unknown> };
      delete entry.payload.actions;
    },
    signerRequests: () => signerRequests,
  };
}

describe("tag access API", () => {
  it("keeps staging test-admin closed without the dedicated key/environment gate", async () => {
    const env = { APP_DB: {}, PRIVATE_CONTENT: {}, TAG_TEST_ADMIN_ENVIRONMENT: "production", TAG_TEST_ADMIN_KEY_S01: "publisher-key" } as never;
    const response = await handleTagTestAdminRequest(new Request("https://api.example.test/api/test-admin/tags/ab12cd", { headers: { authorization: "Bearer publisher-key" } }), env, "staging");
    expect(response.status).toBe(404);
  });

  it("validates routing mode, HTTPS external URL, version defaults and exact delete confirmation", async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const env = {
      TAG_TEST_ADMIN_ENVIRONMENT: "staging",
      TAG_TEST_ADMIN_KEY_S01: "test-admin-key",
      APP_DB: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return {
            sql,
            values,
            async first() { calls.push({ sql, values }); return null; },
            async run() { calls.push({ sql, values }); return { meta: { changes: 1 } }; },
          }; } };
        },
      },
      PRIVATE_CONTENT: { list: async () => ({ objects: [], truncated: false }), delete: async () => undefined },
    } as never;
    const headers = { authorization: "Bearer test-admin-key", "content-type": "application/json" };
    const base = { tagNumericId: "623187229", status: "active", targetType: "internal", protectionMode: "public", externalUrl: null, accessVersion: 1, contentRevision: 1, schemaVersion: 1 };
    const invalidExternal = await handleTagTestAdminRequest(new Request("https://api.example.test/api/test-admin/tags/ab12cd", {
      method: "PUT", headers, body: JSON.stringify({ ...base, targetType: "external", externalUrl: "http://unsafe.example" }),
    }), env, "staging");
    expect(invalidExternal.status).toBe(400);

    const save = await handleTagTestAdminRequest(new Request("https://api.example.test/api/test-admin/tags/ab12cd", {
      method: "PUT", headers, body: JSON.stringify(base),
    }), env, "staging");
    expect(save.status).toBe(200);
    expect(calls.some((entry) => entry.sql.startsWith("INSERT INTO tag_routing"))).toBe(true);

    const badDelete = await handleTagTestAdminRequest(new Request("https://api.example.test/api/test-admin/tags/ab12cd", {
      method: "DELETE", headers, body: JSON.stringify({ tagNumericId: "623187229", confirm: "DELETE ab12cd" }),
    }), env, "staging");
    expect(badDelete.status).toBe(400);
  });

  it("issues an HttpOnly public access session only for a valid public bootstrap", async () => {
    const state = fakeEnvironment();
    const data = await bootstrap("public");
    const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/access/public", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }), state.env);
    expect(response.status).toBe(404); // Routing record is pin_required, so public bootstrap cannot disclose content.
    expect(state.sessions).toHaveLength(0);
  });

  it("does not load content before a successful PIN session and locks after five failures", async () => {
    const state = fakeEnvironment();
    const data = await bootstrap();
    const content = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content"), state.env);
    expect(content.status).toBe(404);
    for (let index = 0; index < 5; index++) {
      const response = await handleAppApiRequest(new Request("https://app.test/api/verify-pin", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" }, body: JSON.stringify({ tagId: "ab12cd", pin: "wrong", ...data }) }), state.env);
      expect(response.status).toBe(404);
    }
    const throttle = state.throttles.get("ab12cd:203.0.113.1");
    expect(throttle?.failed_attempts).toBe(5);
    expect(Date.parse(throttle?.locked_until ?? "")).toBeGreaterThan(Date.now() + 14 * 60 * 1000);
  });

  it("issues a PIN session, loads authorized JSON and revokes it through access-version change", async () => {
    const state = fakeEnvironment();
    const data = await bootstrap();
    const authorized = await handleAppApiRequest(new Request("https://app.test/api/verify-pin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tagId: "ab12cd", pin: "123456", ...data }) }), state.env);
    expect(authorized.status).toBe(200);
    const cookie = authorized.headers.get("set-cookie");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    const content = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content?elements=true&items=true", { headers: { cookie: cookie ?? "" } }), state.env);
    expect(content.status).toBe(200);
    const contentBody = await content.json<Record<string, unknown>>();
    expect(contentBody).toMatchObject({
      schema: "myqr24-tag-content-v2",
      tagId: "ab12cd",
      revision: 8,
      elements: [{
        id: "cel_gallery",
        type: "gallery",
        displayMode: "all",
        payload: { title: "Testgalerie" },
        items: [{
          contentId: "1850000000000000",
          type: "image",
          title: "Testbild",
          altText: "Testbeschreibung",
          filename: "Titelbild.jpg",
          displayOrder: 0,
          visibility: "public",
          mediaUrl: "/api/v1/tags/ab12cd/items/1850000000000000/media",
        }],
      }],
    });
    expect(JSON.stringify(contentBody)).not.toContain("object_key");
    expect(state.r2Keys).toEqual(["content/v1/tags/623187229/tag-rev8.json"]);
    state.setAccessVersion(4);
    const revoked = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content", { headers: { cookie: cookie ?? "" } }), state.env);
    expect(revoked.status).toBe(404);
  });

  it("ersetzt das sichtbare Einzelbild und blendet ältere Kandidaten aus", async () => {
    const state = fakeEnvironment();
    state.setElement("image", 1);
    const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST",
      headers: {
        authorization: "Bearer content-api-test-key",
        "x-file-name": "neu.png",
        "content-type": "image/png",
      },
      body: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]),
    }), state.env);

    expect(response.status).toBe(201);
    const body = await response.json<{ visibility: string }>();
    expect(body.visibility).toBe("public");
    const hidden = state.batchStatements.find((entry) =>
      entry.sql.startsWith("UPDATE tag_content_element_items SET visibility = 'ownerOnly'"),
    );
    expect(hidden?.values.slice(0, 2)).toEqual([623187229, "cel_gallery"]);
  });

  it("weist Uploads an statische Elemente und volle Slots ab", async () => {
    const upload = (state: ReturnType<typeof fakeEnvironment>) => handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST",
      headers: {
        authorization: "Bearer content-api-test-key",
        "x-file-name": "neu.png",
        "content-type": "image/png",
      },
      body: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]),
    }), state.env);

    const full = fakeEnvironment();
    full.setElement("image", 12);
    expect((await upload(full)).status).toBe(409);

    const staticElement = fakeEnvironment();
    staticElement.setElement("text", 0);
    expect((await upload(staticElement)).status).toBe(404);
  });

  it("uploads same-name images as distinct items, streams originals only with a session, and deletes by contentId", async () => {
    const state = fakeEnvironment();
    const upload = async () => handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST",
      headers: {
        authorization: "Bearer content-api-test-key",
        "x-file-name": "same.png",
        "content-type": "image/png",
      },
      body: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]),
    }), state.env);
    const first = await upload();
    const second = await upload();
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstBody = await first.json<{ contentId: string }>();
    const secondBody = await second.json<{ contentId: string }>();
    expect(firstBody.contentId).not.toBe(secondBody.contentId);
    expect(state.r2Objects.size).toBe(2);
    expect([...state.r2Objects.keys()]).toEqual([
      `content/v1/tags/623187229/items/${firstBody.contentId}/same.png`,
      `content/v1/tags/623187229/items/${secondBody.contentId}/same.png`,
    ]);

    const bootstrapData = await bootstrap();
    const authorized = await handleAppApiRequest(new Request("https://app.test/api/verify-pin", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tagId: "ab12cd", pin: "123456", ...bootstrapData }),
    }), state.env);
    const cookie = authorized.headers.get("set-cookie") ?? "";
    const media = await handleAppApiRequest(new Request(`https://app.test/api/v1/tags/ab12cd/items/${firstBody.contentId}/media`, { headers: { cookie } }), state.env);
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]));

    const legacyMedia = await handleAppApiRequest(new Request("https://app.test/api/get-image-url", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ tagId: "ab12cd", contentId: "1850000000000000", variant: "cover" }),
    }), state.env);
    expect(legacyMedia.status).toBe(200);
    expect(state.signerRequests()).toBe(1);

    const deleted = await handleAppApiRequest(new Request(`https://app.test/api/v1/tags/ab12cd/items/${firstBody.contentId}`, {
      method: "DELETE", headers: { authorization: "Bearer content-api-test-key" },
    }), state.env);
    expect(deleted.status).toBe(200);
    expect(state.deletedR2Keys).toContain(`content/v1/tags/623187229/items/${firstBody.contentId}/same.png`);
    const deletedObject = await handleAppApiRequest(new Request(`https://app.test/api/v1/tags/ab12cd/items/${firstBody.contentId}/media`, { headers: { cookie } }), state.env);
    expect(deletedObject.status).toBe(404);
  });

  it("accepts multipart original and the small/medium variants as one item", async () => {
    const state = fakeEnvironment();
    const form = new FormData();
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);
    form.append("original", new Blob([png], { type: "image/png" }), "summer.png");
    form.append("small", new Blob([png], { type: "image/png" }), "summer-small.png");
    form.append("medium", new Blob([png], { type: "image/png" }), "summer-medium.png");

    const uploaded = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST",
      headers: { authorization: "Bearer content-api-test-key" },
      body: form,
    }), state.env);

    expect(uploaded.status).toBe(201);
    const result = await uploaded.json<{ contentId: string; filename: string; moderationState: string; variants: Array<{ variant: string; filename: string }> }>();
    expect(result.filename).toBe("summer.png");
    expect(result.moderationState).toBe("approved");
    expect(result.variants.map(({ variant }) => variant)).toEqual(["small", "medium"]);
    expect(state.r2Objects.size).toBe(3);
    expect(state.uploadedVariants).toEqual([
      { content_id: Number(result.contentId), variant: "small" },
      { content_id: Number(result.contentId), variant: "medium" },
    ]);
    expect([...state.r2Objects.keys()]).toContain(`content/v1/tags/623187229/items/${result.contentId}/summer.png`);
    for (const variant of ["small", "medium"]) {
      expect([...state.r2Objects.keys()]).toContain(`content/v1/tags/623187229/items/${result.contentId}/variants/${variant}`);
    }

    const deleted = await handleAppApiRequest(new Request(`https://app.test/api/v1/tags/ab12cd/items/${result.contentId}`, {
      method: "DELETE", headers: { authorization: "Bearer content-api-test-key" },
    }), state.env);
    expect(deleted.status).toBe(200);
    for (const variant of ["small", "medium"]) {
      expect(state.deletedR2Keys).toContain(`content/v1/tags/623187229/items/${result.contentId}/variants/${variant}`);
    }
  });

  it("weist unbekannte Varianten ab und lädt ohne Upload-Regel nichts hoch", async () => {
    const state = fakeEnvironment();
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);
    const form = new FormData();
    form.append("original", new Blob([png], { type: "image/png" }), "bild.png");
    form.append("thumbnail-v2", new Blob([png], { type: "image/png" }), "thumb.png");

    const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST", headers: { authorization: "Bearer content-api-test-key" }, body: form,
    }), state.env);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_variant");

    state.withoutUploadRule();
    const blocked = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST",
      headers: { authorization: "Bearer content-api-test-key" },
      body: (() => { const plain = new FormData(); plain.append("original", new Blob([png], { type: "image/png" }), "bild.png"); return plain; })(),
    }), state.env);
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe("upload_not_allowed");
  });

  it("rejects multipart uploads without original, with invalid variant keys, or with non-image files", async () => {
    const state = fakeEnvironment();
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);
    const requests = [
      (() => { const form = new FormData(); form.append("small", new Blob([png], { type: "image/png" }), "small.png"); return form; })(),
      (() => { const form = new FormData(); form.append("original", new Blob([png], { type: "image/png" }), "original.png"); form.append("../small", new Blob([png], { type: "image/png" }), "small.png"); return form; })(),
      (() => { const form = new FormData(); form.append("original", new Blob([png], { type: "image/png" }), "original.png"); form.append("small", new Blob([png], { type: "image/png" }), "small.png"); form.append("small", new Blob([png], { type: "image/png" }), "small-again.png"); return form; })(),
      (() => { const form = new FormData(); form.append("original", new Blob(["%PDF-"], { type: "application/pdf" }), "original.pdf"); return form; })(),
    ];
    const expectedCodes = ["original_required", "invalid_variant", "duplicate_variant", "unsupported_media_type"];
    for (let index = 0; index < requests.length; index++) {
      const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
        method: "POST", headers: { authorization: "Bearer content-api-test-key" }, body: requests[index],
      }), state.env);
      expect(response.status).toBe(index === 3 ? 415 : 400);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe(expectedCodes[index]);
    }
    expect(state.r2Objects.size).toBe(0);
  });

  it("cleans up original and variants when the final D1 batch fails", async () => {
    const state = fakeEnvironment();
    const form = new FormData();
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);
    form.append("original", new Blob([png], { type: "image/png" }), "original.png");
    form.append("small", new Blob([png], { type: "image/png" }), "small.png");
    state.failBatch();

    const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/elements/cel_gallery/items", {
      method: "POST", headers: { authorization: "Bearer content-api-test-key" }, body: form,
    }), state.env);

    expect(response.status).toBe(500);
    expect((await response.json<{ error: { code: string } }>()).error.code).toBe("upload_failed");
    expect(state.r2Objects.size).toBe(0);
    expect(state.uploadedVariants).toHaveLength(0);
  });

  it("issues a public access session through the versioned Hono route", async () => {
    const state = fakeEnvironment("public");
    const data = await bootstrap("public");
    const authorized = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/access/public", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }), state.env);
    expect(authorized.status).toBe(200);
    const cookie = authorized.headers.get("set-cookie");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api");
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0]?.scope).toBe("public");

    const content = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content", { headers: { cookie: cookie ?? "" } }), state.env);
    expect(content.status).toBe(200);
    expect(content.headers.get("cache-control")).toBe("no-store");
    expect(content.headers.get("x-content-type-options")).toBe("nosniff");

    const head = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content", { method: "HEAD", headers: { cookie: cookie ?? "" } }), state.env);
    expect(head.status).toBe(404);
  });

  it("keeps unknown paths, trailing slashes and unsupported methods fail-closed", async () => {
    const state = fakeEnvironment();
    const requests = [
      new Request("https://app.test/api/unknown"),
      new Request("https://app.test/api/v1/tags/not-a-tag/content"),
      new Request("https://app.test/api/v1/tags/%E0%A4%A/content"),
      new Request("https://app.test/api/verify-pin", { method: "OPTIONS" }),
      new Request("https://app.test/api/verify-pin/", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
      new Request("https://app.test/api/verify-pin"),
      new Request("https://app.test/api/v1/tags/ab12cd/content", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
      new Request("https://app.test/api/v1/tags/ab12cd/content", { method: "HEAD" }),
    ];

    for (const request of requests) {
      const response = await handleAppApiRequest(request, state.env);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
    expect(state.sessions).toHaveLength(0);
  });

  it("rejects malformed JSON, wrong content types and non-object bodies without side effects", async () => {
    const state = fakeEnvironment();
    const requests = [
      { request: new Request("https://app.test/api/verify-pin", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }), status: 400 },
      { request: new Request("https://app.test/api/v1/tags/ab12cd/access/public", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }), status: 400 },
      { request: new Request("https://app.test/api/get-image-url", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }), status: 400 },
      { request: new Request("https://app.test/api/get-image-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tagId: "ab12cd", contentId: "cnt_photo", variant: "cover" }) }), status: 400 },
      { request: new Request("https://app.test/api/get-image-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tagId: "ab12cd", contentId: "0185000000000000", variant: "cover" }) }), status: 400 },
      { request: new Request("https://app.test/api/get-image-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tagId: "ab12cd", contentId: "1850000000000000", variant: "cover" }) }), status: 404 },
    ];

    for (const { request, status } of requests) {
      const response = await handleAppApiRequest(request, state.env);
      expect(response.status, `${request.method} ${new URL(request.url).pathname}`).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
    expect(state.sessions).toHaveLength(0);
    expect(state.throttles.size).toBe(0);
    expect(state.signerRequests()).toBe(0);
  });

  it("normalizes unexpected errors without disclosing internal details", async () => {
    const state = fakeEnvironment();
    state.env.APP_DB = {
      prepare() {
        throw new Error("private database details");
      },
    } as unknown as typeof state.env.APP_DB;

    const response = await handleAppApiRequest(new Request("https://app.test/api/v1/tags/ab12cd/content", { headers: { cookie: "myqr24_tag_access=invalid" } }), state.env);
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("Not Found");
  });
});