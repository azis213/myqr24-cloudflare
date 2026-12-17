import { describe, expect, it } from "vitest";
import { handleAppApiRequest } from "../workers/app-api";

/**
 * Gästebeiträge und Moderation (Spezifikation 1.2, §8.4):
 * Upload mit PIN-Session, `afterUpload: quarantine`, eigene ausstehende Beiträge,
 * Freigabe durch den Owner, Varianten-Auslieferung und Löschrechte.
 */
const TAG = "ab12cd";
const NUM = 623187229;
const API_KEY = "content-api-test-key";

const DOCUMENT = {
  schema: "myqr24-tag-content-v2",
  tagNumericId: String(NUM),
  tagId: TAG,
  revision: 2,
  view: {
    tag: { id: TAG, displayName: "Fest", presentation: "gallery" },
    vault: { blocks: [{ type: "gallery", elementId: "cel_gallery", visibility: "public", title: "Galerie" }] },
    enabledFeatures: ["vault"],
  },
  elements: [
    {
      elementId: "cel_gallery",
      elementType: "gallery",
      payload: {
        items: { mode: "dynamic", slotIds: ["images"] },
        slots: [{ slotId: "images", accepts: ["image"], max: 6 }],
        actions: {
          upload: {
            enabled: true,
            principals: ["owner", "guest"],
            acceptedTypes: ["image"],
            afterUpload: "quarantine",
            guestScope: "ownOnly",
            maxItemsPerPrincipal: 2,
          },
          delete: { enabled: true, principals: ["owner", "guest"], guestScope: "ownOnly" },
        },
      },
    },
  ],
};

interface Assignment {
  elementId: string;
  contentId: number;
  visibility: string;
  moderationState: string;
  contributorSessionId: string | null;
  contributorLabel: string | null;
  displayOrder: number;
  filenameKey: string;
}

interface StoredItem {
  type: "image";
  filename: string;
  status: string;
  contributorSessionId: string | null;
}

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]);

/** Muss dem `sha256` der API entsprechen (base64url, nicht hex). */
async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function stream(bytes: Uint8Array): ReadableStream {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

async function environment() {
  const state = {
    assignments: [] as Assignment[],
    items: new Map<number, StoredItem>(),
    variants: [] as Array<{ contentId: number; variant: string; contentType: string; bytes: Uint8Array }>,
    originals: new Map<string, { bytes: Uint8Array; contentType: string }>(),
    sessions: [
      { id: "session-a", token_hash: await tokenHash("guest-a"), pin_version: 0 },
      { id: "session-b", token_hash: await tokenHash("guest-b"), pin_version: 0 },
    ],
  };

  const rowFor = (assignment: Assignment) => {
    const item = state.items.get(assignment.contentId);
    return {
      content_element_id: assignment.elementId,
      content_id: assignment.contentId,
      content_item_type: "image" as const,
      title: null,
      alt_text: null,
      original_filename: item?.filename ?? "bild.jpg",
      display_order: assignment.displayOrder,
      visibility: assignment.visibility,
      created_at: "2026-12-17T10:00:00.000Z",
      contributor_session_id: assignment.contributorSessionId,
      contributor_label: assignment.contributorLabel,
      moderation_state: assignment.moderationState,
    };
  };

  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const run = async () => {
            if (sql.startsWith("INSERT INTO tag_content_items")) {
              state.items.set(Number(values[0]), {
                type: "image",
                filename: String(values[4]),
                status: "pending",
                contributorSessionId: null,
              });
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO tag_content_element_items")) {
              state.assignments.push({
                elementId: String(values[1]),
                contentId: Number(values[2]),
                filenameKey: String(values[3]),
                displayOrder: Number(values[4]),
                visibility: String(values[5]),
                contributorSessionId: values[7] === null ? null : String(values[7]),
                contributorLabel: values[8] === null ? null : String(values[8]),
                moderationState: String(values[9]),
              });
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO tag_content_media_variants")) {
              const contentId = Number(values[0]);
              const variant = String(values[1]);
              if (!state.variants.some((row) => row.contentId === contentId && row.variant === variant)) {
                state.variants.push({ contentId, variant, contentType: String(values[2]), bytes: PNG });
              }
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_content_items SET status = 'ready'")) {
              const item = state.items.get(Number(values[1]));
              if (item) item.status = "ready";
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_content_items SET status = 'revoked'")) {
              const item = state.items.get(Number(values[1]));
              if (item) item.status = "revoked";
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE tag_content_element_items SET moderation_state")) {
              for (const assignment of state.assignments) {
                if (assignment.contentId === Number(values[3])) {
                  assignment.moderationState = String(values[0]);
                  assignment.visibility = String(values[1]);
                }
              }
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_content_media_variants")) {
              state.variants = state.variants.filter((row) => row.contentId !== Number(values[0]));
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_content_element_items")) {
              state.assignments = state.assignments.filter((row) => row.contentId !== Number(values[0]));
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM tag_content_items")) {
              state.items.delete(Number(values[0]));
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          };

          const first = async () => {
            if (sql.includes("FROM tag_access_sessions")) {
              const session = state.sessions.find((row) => row.token_hash === values[0]);
              return session ? {
                id: session.id,
                tag_id: TAG,
                access_version: 3,
                scope: "pin",
                expires_at: new Date(Date.now() + 60_000).toISOString(),
                revoked_at: null,
                pin_version: session.pin_version,
                current_pin_version: 0,
              } : null;
            }
            if (sql.includes("FROM tag_content AS tc") && sql.includes("JOIN tag_routing")) {
              return { tag_numeric_id: NUM, status: "active", target_type: "internal" };
            }
            if (sql.includes("FROM tag_routing")) {
              return {
                tag_id: TAG,
                status: "active",
                target_type: "internal",
                protection_mode: "pin_required",
                access_version: 3,
                content_revision: 2,
              };
            }
            if (sql.includes("FROM tag_content WHERE tag_base36_id")) {
              return {
                tag_numeric_id: NUM,
                tag_base36_id: TAG,
                content_revision: 2,
                content_file: "tag-rev2.json",
                content_sha256: "a".repeat(64),
                content_bytes: 1,
                content_type: "application/json",
              };
            }
            if (sql.includes("FROM tag_content AS tc") && sql.includes("assignment.content_id = ?2") && sql.includes("item.original_filename")) {
              const assignment = state.assignments.find((row) => row.contentId === Number(values[1]));
              if (!assignment) return null;
              const item = state.items.get(assignment.contentId);
              if (!item || item.status !== "ready") return null;
              return {
                content_id: assignment.contentId,
                owner_tag_numeric_id: NUM,
                content_item_type: "image",
                original_filename: item.filename,
                status: item.status,
                element_visibility: "public",
                assignment_visibility: assignment.visibility,
                contributor_session_id: assignment.contributorSessionId,
                content_element_id: assignment.elementId,
                scope: "tag",
              };
            }
            if (sql.includes("SELECT assignment.tag_numeric_id")) {
              return state.assignments.some((row) => row.contentId === Number(values[1])) ? { tag_numeric_id: NUM } : null;
            }
            if (sql.includes("MAX(assignment.display_order)")) {
              return { content_element_type: "gallery", visibility: "public", max_display_order: -1, item_count: state.assignments.length };
            }
            if (sql.includes("SELECT visibility FROM tag_content_elements")) return { visibility: "public" };
            if (sql.includes("FROM tag_content_elements")) {
              return { content_element_id: "cel_gallery", content_element_type: "gallery", display_order: 10, visibility: "public" };
            }
            if (sql.includes("COUNT(*) AS used FROM tag_content_element_items")) {
              return { used: state.assignments.filter((row) => row.contributorSessionId === String(values[2])).length };
            }
            if (sql.includes("FROM tag_content_media_variants WHERE content_id")) {
              const variant = state.variants.find((row) => row.contentId === Number(values[0]) && row.variant === values[1]);
              return variant ? { content_type: variant.contentType } : null;
            }
            if (sql.includes("FROM tag_content_items WHERE content_id")) {
              const item = state.items.get(Number(values[0]));
              if (!item) return null;
              const assignment = state.assignments.find((row) => row.contentId === Number(values[0]));
              return {
                content_id: Number(values[0]),
                owner_tag_numeric_id: NUM,
                original_filename: item.filename,
                status: item.status,
                contributor_session_id: assignment?.contributorSessionId ?? null,
              };
            }
            if (sql.includes("FROM tag_ownership")) return null;
            return null;
          };

          const all = async () => {
            if (sql.includes("FROM tag_content_media_variants AS variant")) {
              return { results: state.variants.map((row) => ({ content_id: row.contentId, variant: row.variant })) };
            }
            if (sql.includes("FROM tag_content_element_items AS assignment")) {
              return { results: state.assignments.map(rowFor) };
            }
            if (sql.includes("FROM tag_content_elements")) {
              return { results: [{ content_element_id: "cel_gallery", content_element_type: "gallery", display_order: 10, visibility: "public" }] };
            }
            return { results: [] };
          };

          return { run, first, all };
        },
      };
    },
  };

  (db as unknown as { batch: (statements: unknown[]) => Promise<unknown> }).batch = async (statements: unknown[]) => {
    for (const statement of statements as Array<{ run: () => Promise<unknown> }>) await statement.run();
    return [];
  };

  const objectFor = (bytes: Uint8Array, contentType: string) => ({
    size: bytes.byteLength,
    body: stream(bytes),
    httpMetadata: { contentType },
    httpEtag: '"test"',
  });

  const bucket = {
    async get(key: string) {
      if (key === `content/v1/tags/${NUM}/tag-rev2.json`) return { json: async () => DOCUMENT, size: 1 };
      const variant = /items\/(\d+)\/variants\/([a-z0-9-]+)$/.exec(key);
      if (variant) {
        const row = state.variants.find((entry) => entry.contentId === Number(variant[1]) && entry.variant === variant[2]);
        return row ? objectFor(row.bytes, row.contentType) : null;
      }
      const original = state.originals.get(key);
      return original ? objectFor(original.bytes, original.contentType) : null;
    },
    async put(key: string, value: ArrayBuffer | ArrayBufferView | string, options?: { httpMetadata?: { contentType?: string } }) {
      const bytes = typeof value === "string"
        ? new TextEncoder().encode(value)
        : value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      const contentType = options?.httpMetadata?.contentType ?? "application/octet-stream";
      const variant = /items\/(\d+)\/variants\/([a-z0-9-]+)$/.exec(key);
      if (variant) state.variants.push({ contentId: Number(variant[1]), variant: variant[2], contentType, bytes });
      else state.originals.set(key, { bytes, contentType });
    },
    async delete(key: string) {
      state.originals.delete(key);
    },
  };

  return {
    state,
    env: {
      APP_DB: db,
      PRIVATE_CONTENT: bucket,
      APP_BOOTSTRAP_SECRET_S01: "bootstrap",
      APP_PIN_PEPPER_S01: "pepper",
      APP_MEDIA_SIGNER_KEY_S01: "signer",
      TAG_CONTENT_API_KEY_S01: API_KEY,
      MEDIA_SIGNER: { fetch: async () => Response.json({}) },
    } as never,
    cookieA: `myqr24_tag_access_${TAG}=guest-a`,
    cookieB: `myqr24_tag_access_${TAG}=guest-b`,
  };
}

function uploadForm(filename = "bild.png"): FormData {
  const form = new FormData();
  form.append("original", new Blob([PNG], { type: "image/png" }), filename);
  form.append("small", new Blob([PNG], { type: "image/png" }), "small.png");
  form.append("medium", new Blob([PNG], { type: "image/png" }), "medium.png");
  return form;
}

function request(
  path: string,
  options: { method?: string; body?: unknown; cookie?: string; apiKey?: boolean } = {},
): Request {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.apiKey) headers.set("authorization", `Bearer ${API_KEY}`);
  const form = options.body instanceof FormData;
  if (options.body !== undefined && !form) headers.set("content-type", "application/json");
  return new Request(`https://app.test${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : form ? (options.body as FormData) : JSON.stringify(options.body),
  });
}

const contentPath = `/api/v1/tags/${TAG}/content?items=true&viewAs=guest`;
const uploadPath = `/api/v1/tags/${TAG}/elements/cel_gallery/items`;

async function uploadAsGuest(env: unknown, cookie: string): Promise<string> {
  const response = await handleAppApiRequest(
    request(uploadPath, { method: "POST", body: uploadForm(), cookie }),
    env as never,
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { contentId: string; moderationState: string; visibility: string };
  return body.contentId;
}

describe("Gästebeiträge und Galerie-Varianten", () => {
  it("legt einen Gäste-Upload als ausstehenden Beitrag an (quarantine)", async () => {
    const { env, state, cookieA } = await environment();
    const response = await handleAppApiRequest(
      request(uploadPath, { method: "POST", body: uploadForm(), cookie: cookieA }),
      env,
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { contentId: string; moderationState: string; visibility: string };
    expect(body).toMatchObject({ moderationState: "pending", visibility: "ownerOnly" });
    expect(state.assignments[0]).toMatchObject({
      visibility: "ownerOnly",
      moderationState: "pending",
      contributorSessionId: "session-a",
    });
    expect(state.items.get(Number(body.contentId))?.status).toBe("ready");
    expect(state.variants.map((row) => row.variant)).toEqual(["small", "medium"]);
  });

  it("zeigt den eigenen ausstehenden Beitrag nur der erzeugenden Session", async () => {
    const { env, state, cookieA, cookieB } = await environment();
    const contentId = await uploadAsGuest(env, cookieA);

    const own = await handleAppApiRequest(request(contentPath, { cookie: cookieA }), env);
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as {
      elements: Array<{ items: Array<{ contentId: string; contributor?: { isOwn: boolean; state: string } }> }>;
    };
    expect(ownBody.elements[0].items).toHaveLength(1);
    expect(ownBody.elements[0].items[0]).toMatchObject({ contentId, contributor: { isOwn: true, state: "pending" } });

    const other = await handleAppApiRequest(request(contentPath, { cookie: cookieB }), env);
    const otherBody = (await other.json()) as { elements: Array<{ items: unknown[] }> };
    expect(otherBody.elements[0].items).toHaveLength(0);
    expect(state.assignments).toHaveLength(1);
  });

  it("gibt nach der Owner-Freigabe für alle PIN-Gäste frei", async () => {
    const { env, state, cookieA, cookieB } = await environment();
    const contentId = await uploadAsGuest(env, cookieA);

    const moderate = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}/moderate`, { method: "POST", body: { decision: "approve" }, apiKey: true }),
      env,
    );
    expect(moderate.status).toBe(200);
    expect(state.assignments[0]).toMatchObject({ moderationState: "approved", visibility: "shared" });

    const other = await handleAppApiRequest(request(contentPath, { cookie: cookieB }), env);
    const otherBody = (await other.json()) as { elements: Array<{ items: Array<{ contentId: string }> }> };
    expect(otherBody.elements[0].items.map((row) => row.contentId)).toEqual([contentId]);

    const rejected = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}/moderate`, { method: "POST", body: { decision: "reject" }, apiKey: true }),
      env,
    );
    expect(rejected.status).toBe(200);
    expect(state.assignments[0]).toMatchObject({ moderationState: "rejected", visibility: "ownerOnly" });
  });

  it("liefert Varianten, weist unbekannte ab und schützt fremde Beiträge", async () => {
    const { env, cookieA, cookieB } = await environment();
    const contentId = await uploadAsGuest(env, cookieA);

    const variant = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}/media?variant=small`, { cookie: cookieA }),
      env,
    );
    expect(variant.status).toBe(200);
    expect(variant.headers.get("content-type")).toBe("image/png");

    const unknown = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}/media?variant=gross`, { cookie: cookieA }),
      env,
    );
    expect(unknown.status).toBe(404);

    const foreign = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}`, { method: "DELETE", cookie: cookieB }),
      env,
    );
    expect(foreign.status).toBe(404);

    const own = await handleAppApiRequest(
      request(`/api/v1/tags/${TAG}/items/${contentId}`, { method: "DELETE", cookie: cookieA }),
      env,
    );
    expect(own.status).toBe(200);
  });
});
