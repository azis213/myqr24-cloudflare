import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/edge-routing.json";
import {
  handleCodecRequest,
  type CodecEnv,
} from "../src/codec-worker";
import { base36LowerBound } from "../src/codec";

/** The value the fixtures and the tests authorize with. */
const CODEC_API_KEY = "codec-api-test-key";

const env: CodecEnv = {
  ...fixtures.secrets,
  TAG_CODEC_API_KEY: CODEC_API_KEY,
};

function request(
  endpoint: "encode" | "encode-batch" | "decode",
  body: unknown,
  init: RequestInit = {},
): Request {
  return new Request(
    `http://127.0.0.1:8788/api/v1/codec/${endpoint}`,
    {
      body: JSON.stringify(body),
      headers: {
        authorization: `Bearer ${CODEC_API_KEY}`,
        "content-type": "application/json",
        ...init.headers,
      },
      method: "POST",
      ...init,
    },
  );
}

async function call(requestValue: Request): Promise<Response> {
  return handleCodecRequest(
    requestValue as Parameters<typeof handleCodecRequest>[0],
    env,
    {} as ExecutionContext,
  );
}

describe("private TAG codec API", () => {
  it("TC-CODEC-001 creates and decodes a canonical six-character tag through the shared kernel", async () => {
    const value = base36LowerBound(6) + 12345n;
    const encodeResponse = await call(
      request("encode", { length: 6, value: value.toString() }),
    );

    expect(encodeResponse.status).toBe(200);
    expect(encodeResponse.headers.get("cache-control")).toBe("no-store");

    const encoded = (await encodeResponse.json()) as {
      tag: { id: string; length: number; value: string };
    };
    expect(encoded.tag).toMatchObject({
      length: 6,
      value: value.toString(),
    });
    expect(encoded.tag.id).toMatch(/^[0-9a-z]{6}$/);

    const decodeResponse = await call(
      request("decode", { tagId: encoded.tag.id.toUpperCase() }),
    );

    expect(decodeResponse.status).toBe(200);
    await expect(decodeResponse.json()).resolves.toMatchObject({
      tag: { id: encoded.tag.id, length: 6, value: value.toString() },
    });
  });

  it("TC-CODEC-002 creates a linear eight-character tag without slot alignment", async () => {
    const value = base36LowerBound(8) + 65n;
    const encodeResponse = await call(
      request("encode", { length: 8, value: value.toString() }),
    );
    const encoded = (await encodeResponse.json()) as {
      tag: { id: string; length: number; value: string };
    };

    expect(encodeResponse.status).toBe(200);
    expect(encoded.tag).toMatchObject({
      length: 8,
      value: value.toString(),
    });
    expect(encoded.tag.id).toMatch(/^[0-9a-z]{8}$/);

    const decodeResponse = await call(
      request("decode", { tagId: encoded.tag.id }),
    );

    expect(decodeResponse.status).toBe(200);
    await expect(decodeResponse.json()).resolves.toMatchObject({
      tag: encoded.tag,
    });
  });

  it("TC-CODEC-003 round-trips a high canonical ten-character value", async () => {
    const value = base36LowerBound(10) + 1_000_000_000_000_000n;
    const encodeResponse = await call(
      request("encode", { length: 10, value: value.toString() }),
    );
    const encoded = (await encodeResponse.json()) as {
      tag: { id: string; length: number; value: string };
    };

    expect(encodeResponse.status).toBe(200);
    expect(encoded.tag).toMatchObject({
      length: 10,
      value: value.toString(),
    });
    expect(encoded.tag.id).toMatch(/^[0-9a-z]{10}$/);

    const decodeResponse = await call(
      request("decode", { tagId: encoded.tag.id }),
    );

    expect(decodeResponse.status).toBe(200);
    await expect(decodeResponse.json()).resolves.toMatchObject({
      tag: encoded.tag,
    });
  });

  it("TC-CODEC-005 encodes ordered canonical batches with a fixed codec version", async () => {
    for (const length of [6, 8, 10] as const) {
      const first = base36LowerBound(length);
      const values = [first.toString(), (first + 1n).toString()];
      const response = await call(request("encode-batch", { length, values }));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        codecVersion: "S01",
        tags: [
          { length, value: values[0] },
          { length, value: values[1] },
        ],
      });
    }
  });

  it("TC-CODEC-004 fails closed for unknown paths, methods and missing credentials", async () => {
    const unknown = await call(
      new Request("http://127.0.0.1:8788/api/v1/codec/unknown"),
    );
    const get = await call(
      new Request("http://127.0.0.1:8788/api/v1/codec/encode"),
    );
    const unauthorizedRequest = request(
      "encode",
      { length: 6, value: base36LowerBound(6).toString() },
      { headers: { "content-type": "application/json" } },
    );
    const unauthorizedResponse = await call(unauthorizedRequest);

    expect(unknown.status).toBe(404);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect(unauthorizedResponse.status).toBe(401);
    expect(unauthorizedResponse.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("TC-CODEC-005 rejects malformed and non-canonical input without exposing crypto details", async () => {
    const malformed = await call(
      request("encode", { length: 6, value: "12.5" }),
    );
    const sixBelowCanonical = await call(
      request("encode", { length: 6, value: "1" }),
    );
    const tenBelowCanonical = await call(
      request("encode", { length: 10, value: base36LowerBound(8).toString() }),
    );
    const badTag = await call(request("decode", { tagId: "invalid!" }));

    for (const response of [
      malformed,
      sixBelowCanonical,
      tenBelowCanonical,
      badTag,
    ]) {
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: { code: "invalid_request" },
      });
    }
  });

  it("TC-CODEC-006 rejects duplicate, empty and noncanonical batches without a partial result", async () => {
    const first = base36LowerBound(6).toString();
    const responses = await Promise.all([
      call(request("encode-batch", { length: 6, values: [] })),
      call(request("encode-batch", { length: 6, values: [first, first] })),
      call(request("encode-batch", { length: 6, values: [first, "1"] })),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error: { code: "invalid_request" } });
    }
  });

  it("TC-CODEC-006 enforces separate single and batch body limits", async () => {
    const oversizedSingle = await call(
      request("encode", {
        length: 6,
        value: base36LowerBound(6).toString(),
        padding: "x".repeat(1_024),
      }),
    );
    const batchWithinLimit = await call(
      request("encode-batch", {
        length: 6,
        values: [base36LowerBound(6).toString()],
        padding: "x".repeat(2_000),
      }),
    );

    expect(oversizedSingle.status).toBe(400);
    expect(batchWithinLimit.status).toBe(200);
  });

  async function callWith(requestValue: Request, target: CodecEnv): Promise<Response> {
    return handleCodecRequest(
      requestValue as Parameters<typeof handleCodecRequest>[0],
      target,
      {} as ExecutionContext,
    );
  }

  it("TC-CODEC-009 accepts Secrets Store bindings and reports the fixed generation label", async () => {
    let lookups = 0;
    const binding = (value: string) => ({
      get: async () => {
        lookups += 1;
        return value;
      },
    });
    const boundEnv = {
      FEISTEL_SECRET: binding(fixtures.secrets.FEISTEL_SECRET),
      TAG_CODEC_API_KEY: binding(CODEC_API_KEY),
    } as unknown as CodecEnv;
    const value = base36LowerBound(6) + 4711n;
    const encodeResponse = await callWith(
      request("encode", { length: 6, value: value.toString() }),
      boundEnv,
    );

    expect(encodeResponse.status).toBe(200);

    const encoded = (await encodeResponse.json()) as {
      codecVersion: string;
      tag: { id: string; value: string };
    };
    expect(encoded.codecVersion).toBe("S01");
    expect(encoded.tag.value).toBe(value.toString());

    const decodeResponse = await callWith(
      request("decode", { tagId: encoded.tag.id }),
      boundEnv,
    );

    expect(decodeResponse.status).toBe(200);
    await expect(decodeResponse.json()).resolves.toMatchObject({
      codecVersion: "S01",
      tag: { id: encoded.tag.id, value: value.toString() },
    });
    // One lookup for the API key and one for the Feistel key, both cached per isolate.
    expect(lookups).toBe(2);
  });

  it("TC-CODEC-010 fails closed when the codec key or the Feistel binding is missing", async () => {
    const withoutKey = { FEISTEL_SECRET: fixtures.secrets.FEISTEL_SECRET } as CodecEnv;
    const unauthorized = await callWith(
      request("encode", { length: 6, value: base36LowerBound(6).toString() }),
      withoutKey,
    );

    expect(unauthorized.status).toBe(401);

    const withoutFeistel = { TAG_CODEC_API_KEY: CODEC_API_KEY } as CodecEnv;
    const encode = await callWith(
      request("encode", { length: 6, value: base36LowerBound(6).toString() }),
      withoutFeistel,
    );
    const decode = await callWith(
      request("decode", { tagId: "abcdef" }),
      withoutFeistel,
    );

    for (const response of [encode, decode]) {
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: { code: "codec_unavailable" },
      });
    }
  });
});
