/**
 * Private myQR24 TAG codec Worker.
 *
 * This Worker intentionally has no KV binding and no redirect-signing secret.
 * It exposes the shared Feistel codec only to the server-side control plane
 * through an authenticated API.
 */
import {
  decodeTagId,
  encodeTagId,
  isCanonicalValue,
  isTagLength,
  type TagLength,
} from "./codec";
import { resolveCodecApiKey, resolveFeistelSecret, type SecretSource } from "./secrets";

/**
 * The codec worker binds its two slots (`FEISTEL_SECRET`, `TAG_CODEC_API_KEY`)
 * from the Secrets Store, exactly like the scan worker. It has no KV binding
 * and no redirect-signing secret.
 */
export type CodecEnv = SecretSource;

interface EncodeRequest {
  length: TagLength;
  value: string;
}

interface EncodeBatchRequest {
  length: TagLength;
  values: string[];
}

interface DecodeRequest {
  tagId: string;
}

const API_PREFIX = "/api/v1/codec/";

/**
 * Generation label reported by every successful codec response. It names the
 * codec algorithm generation, not the environment of the bound secret.
 */
const CODEC_VERSION = "S01";
const MAX_SINGLE_BODY_BYTES = 1_024;
const MAX_BATCH_BODY_BYTES = 262_144;
const MAX_BATCH_VALUES = 1_000;
const JSON_CONTENT_TYPE = "application/json";

function apiResponse(
  body: Record<string, unknown>,
  status = 200,
): Response {
  return Response.json(body, {
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
    },
    status,
  });
}

function apiError(status: number, code: string): Response {
  return apiResponse({ error: { code } }, status);
}

function unauthorized(): Response {
  return apiError(401, "unauthorized");
}

function invalidRequest(): Response {
  return apiError(400, "invalid_request");
}

function methodNotAllowed(): Response {
  return new Response("Method Not Allowed", {
    headers: {
      allow: "POST",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
    status: 405,
  });
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let difference = leftBytes.length ^ rightBytes.length;

  for (let index = 0; index < length; index += 1) {
    difference |=
      (leftBytes[index % Math.max(leftBytes.length, 1)] ?? 0) ^
      (rightBytes[index % Math.max(rightBytes.length, 1)] ?? 0);
  }

  return difference === 0;
}

async function hasValidAuthorization(
  request: Request,
  env: CodecEnv,
): Promise<boolean> {
  const authorization = request.headers.get("authorization");
  const apiKey = await resolveCodecApiKey(env);

  return (
    authorization !== null &&
    authorization.startsWith("Bearer ") &&
    apiKey.length > 0 &&
    constantTimeEquals(authorization.slice(7), apiKey)
  );
}

function parseDecimal(value: unknown): bigint | null {
  return typeof value === "string" && /^(?:0|[1-9]\d*)$/.test(value)
    ? BigInt(value)
    : null;
}

function isEncodeRequest(value: unknown): value is EncodeRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<EncodeRequest>;

  return isTagLength(candidate.length) && parseDecimal(candidate.value) !== null;
}

function isEncodeBatchRequest(value: unknown): value is EncodeBatchRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<EncodeBatchRequest>;

  return (
    isTagLength(candidate.length) &&
    Array.isArray(candidate.values) &&
    candidate.values.length > 0 &&
    candidate.values.length <= MAX_BATCH_VALUES &&
    candidate.values.every((entry) => parseDecimal(entry) !== null) &&
    new Set(candidate.values).size === candidate.values.length
  );
}

function isDecodeRequest(value: unknown): value is DecodeRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<DecodeRequest>;

  return (
    typeof candidate.tagId === "string" &&
    /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/i.test(candidate.tagId)
  );
}

async function readJsonBody(
  request: Request,
  maxBodyBytes: number,
): Promise<unknown | null> {
  const contentLength = request.headers.get("content-length");

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith(JSON_CONTENT_TYPE) ||
    (contentLength !== null &&
      (!/^\d+$/.test(contentLength) || Number(contentLength) > maxBodyBytes))
  ) {
    return null;
  }

  const body = await request.text();

  if (new TextEncoder().encode(body).byteLength > maxBodyBytes) {
    return null;
  }

  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

async function handleEncode(
  request: Request,
  env: CodecEnv,
  codecVersion: string,
): Promise<Response> {
  const body = await readJsonBody(request, MAX_SINGLE_BODY_BYTES);

  if (!isEncodeRequest(body)) {
    return invalidRequest();
  }

  const value = parseDecimal(body.value)!;

  if (!isCanonicalValue(value, body.length)) {
    return invalidRequest();
  }

  const encoded = await encodeTagId(value, body.length, env);

  return encoded
    ? apiResponse({
        tag: {
          id: encoded.tagId,
          length: body.length,
          value: encoded.decodedValue.toString(),
        },
        codecVersion,
      })
    : apiError(500, "codec_unavailable");
}

async function handleEncodeBatch(
  request: Request,
  env: CodecEnv,
  codecVersion: string,
): Promise<Response> {
  const body = await readJsonBody(request, MAX_BATCH_BODY_BYTES);

  if (!isEncodeBatchRequest(body)) {
    return invalidRequest();
  }

  const values = body.values.map((entry) => parseDecimal(entry)!);

  if (!values.every((value) => isCanonicalValue(value, body.length))) {
    return invalidRequest();
  }

  const tags = await Promise.all(
    values.map(async (value) => {
      const encoded = await encodeTagId(value, body.length, env);

      if (!encoded) {
        throw new Error("codec unavailable");
      }

      return {
        id: encoded.tagId,
        length: body.length,
        value: encoded.decodedValue.toString(),
      };
    }),
  ).catch(() => null);

  return tags === null
    ? apiError(500, "codec_unavailable")
    : apiResponse({ tags, codecVersion });
}

async function handleDecode(
  request: Request,
  env: CodecEnv,
  codecVersion: string,
): Promise<Response> {
  const body = await readJsonBody(request, MAX_SINGLE_BODY_BYTES);

  if (!isDecodeRequest(body)) {
    return invalidRequest();
  }


  /* Without key material the input cannot be judged, so the answer is a
   * server-side `codec_unavailable` rather than `invalid_request`. */
  if (!(await resolveFeistelSecret(env))) {
    return apiError(500, "codec_unavailable");
  }
  const tagId = body.tagId.toLowerCase();
  const decodedValue = await decodeTagId(
    { id: tagId, length: tagId.length as TagLength },
    env,
  );

  return decodedValue === null
    ? invalidRequest()
    : apiResponse({
        tag: {
          id: tagId,
          length: tagId.length,
          value: decodedValue.toString(),
        },
        codecVersion,
      });
}

export const handleCodecRequest: ExportedHandlerFetchHandler<CodecEnv> = async (
  request,
  env,
): Promise<Response> => {
  const pathname = new URL(request.url).pathname;

  if (
    pathname !== `${API_PREFIX}encode` &&
    pathname !== `${API_PREFIX}encode-batch` &&
    pathname !== `${API_PREFIX}decode`
  ) {
    return apiError(404, "not_found");
  }

  if (request.method !== "POST") {
    return methodNotAllowed();
  }

  if (!(await hasValidAuthorization(request, env))) {
    return unauthorized();
  }

  /*
   * The codec reports a fixed generation label. It is deliberately not derived
   * from the bound secret, so an unreadable store binding surfaces as
   * `codec_unavailable` where the key is actually needed instead of failing
   * every request of the worker.
   */
  const codecVersion = CODEC_VERSION;

  if (pathname === `${API_PREFIX}encode`) {
    return handleEncode(request, env, codecVersion);
  }

  return pathname === `${API_PREFIX}encode-batch`
    ? handleEncodeBatch(request, env, codecVersion)
    : handleDecode(request, env, codecVersion);
};

const worker: ExportedHandler<CodecEnv> = {
  fetch: handleCodecRequest,
};

export default worker;
