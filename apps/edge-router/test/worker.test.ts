import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/edge-routing.json";
import {
  toAppBootstrapRedirect,
  calculateRedirectSignature,
  decodeTagId,
  encodeFeistel,
  extractTagRequest,
  findRange,
  formatBase36,
  handleRequest,
  isValidRangeIndex,
  parseBase36,
  resolveAppBootstrapSecret,
  resolveFeistelSecret,
  resolvePolicy,
  resolveRedirectSigningSecret,
  resolveTag,
  toPagesDefaultRedirect,
  toSafeRedirect,
  type Env,
  type FeatureAssignment,
  type RedirectFeature,
  type ScanEnvironment,
  type SecretSource,
  type TagLength,
  type TagRange,
} from "../src/index";

const secrets = fixtures.secrets;

function createConfig(
  entries: Record<string, unknown>,
  reads: string[] = [],
): Env["TAG_CONFIG"] {
  return {
    get: async (key: string, type?: "json") => {
      reads.push(key);
      return type === "json" ? ((entries[key] ?? null) as never) : null;
    },
  } as unknown as Env["TAG_CONFIG"];
}

function createEnv(
  entries: Record<string, unknown>,
  reads: string[] = [],
  environment: ScanEnvironment = "production",
  vars: Pick<Env, "RANGE_CHECK" | "RANGE_FALLBACK_GROUP_ID" | "HOME_APP_PATH"> = {},
): Env {
  const hasInternalFixture = Object.values(entries).some(
    (entry) => typeof entry === "object" && entry !== null && (entry as { type?: unknown }).type === "json",
  );
  return {
    ...secrets,
    ...vars,
    SCAN_ENVIRONMENT: environment,
    PAGES_URL_TEMPLATE: "https://app.example.test/tag/{tagId}",
    TAG_CONFIG: createConfig(entries, reads),
    TAG_ROUTING: {
      prepare: () => ({
        bind: (tagId: string) => ({
          first: async () => hasInternalFixture ? {
            tag_id: tagId,
            status: "active",
            target_type: "internal",
            external_url: null,
            protection_mode: "public",
            access_version: 1,
            content_revision: 1,
          } : null,
        }),
      }),
    } as unknown as D1Database,
  };
}

function range(
  id: string,
  value: bigint,
  length: TagLength,
  groupId = "group-default",
  active = true,
  routes?: string[],
): TagRange {
  const entry: TagRange = {
    id,
    start: value.toString(),
    end: value.toString(),
    groupId,
    length,
    active,
  };

  return routes === undefined ? entry : { ...entry, routes };
}

function rangeIndex(ranges: TagRange[]): Record<string, unknown> {
  return {
    "tag-range-index": {
      version: 2,
      ranges,
    },
  };
}

function activeFeature(featureId: keyof typeof fixtures.features): unknown {
  return fixtures.features[featureId];
}

async function publicTag(
  decodedValue: bigint,
  length: TagLength,
): Promise<{ id: string; value: bigint }> {
  const encrypted = await encodeFeistel(
    decodedValue,
    length,
    secrets.FEISTEL_SECRET,
  );
  expect(encrypted).not.toBeNull();

  const id = formatBase36(encrypted!, length);
  expect(id).not.toBeNull();

  return { id: id!, value: decodedValue };
}

async function sixTag(): Promise<{ id: string; value: bigint }> {
  return publicTag(36n ** 4n + 12345n, 6);
}

async function eightTag(): Promise<{ id: string; value: bigint }> {
  return publicTag(36n ** 6n + 65n, 8);
}

async function tenTag(): Promise<{ id: string; value: bigint }> {
  return publicTag(36n ** 8n + 1_000_000_000_000_000n, 10);
}

function requestFor(
  id: string,
  init?: RequestInit,
  hostname = "p.qr4.uk",
  route = "t",
): Request {
  return new Request(`https://${hostname}/${route}/${id}`, init);
}

async function workerResponse(
  request: Request,
  entries: Record<string, unknown>,
  reads: string[] = [],
  environment: ScanEnvironment = "production",
  vars: Pick<Env, "RANGE_CHECK" | "RANGE_FALLBACK_GROUP_ID" | "HOME_APP_PATH"> = {},
): Promise<Response> {
  return handleRequest(
    request as Parameters<typeof handleRequest>[0],
    createEnv(entries, reads, environment, vars),
    {} as ExecutionContext,
  );
}

function expectBootstrapLocation(location: string | null, tagId: string): void {
  const url = new URL(location ?? "");
  expect(url.origin).toBe("https://app.example.test");
  expect(url.pathname).toBe(`/tag/${tagId}`);
  expect(url.searchParams.get("mode")).toBe("public");
  expect(url.searchParams.get("av")).toBe("1");
  expect(url.searchParams.get("rv")).toBe("1");
  expect(url.searchParams.get("nonce")).toMatch(/^[A-Za-z0-9_-]{24}$/);
  expect(url.searchParams.get("exp")).toMatch(/^\d+$/);
  expect(url.searchParams.get("sig")).toMatch(/^[A-Za-z0-9_-]{43}$/);
}

describe("URL extraction", () => {
  it.each([
    [
      "https://p.qr4.uk/T/Ab12Cd",
      "production",
      { id: "ab12cd", length: 6, route: "t" },
    ],
    [
      "https://p.qr4.uk/T/Ab12Cd34",
      "production",
      { id: "ab12cd34", length: 8, route: "t" },
    ],
    [
      "https://p.myqr24.com/t1/ab12cd34",
      "production",
      { id: "ab12cd34", length: 8, route: "t1" },
    ],
    [
      "https://s.qr4.uk/t/Ab12Cd34",
      "staging",
      { id: "ab12cd34", length: 8, route: "t" },
    ],
    [
      "https://s.myqr24.com/T1/Ab12Cd",
      "staging",
      { id: "ab12cd", length: 6, route: "t1" },
    ],
    [
      "https://s.myqr24.com/T1/ab12cd34",
      "staging",
      { id: "ab12cd34", length: 8, route: "t1" },
    ],
    [
      "https://s.myqr24.com/T1/Ab12Cd34Ef",
      "staging",
      { id: "ab12cd34ef", length: 10, route: "t1" },
    ],
  ])(
    "TC-URL-001/002 extracts an eight-character tag from a case-insensitive route",
    (input, environment, expected) => {
      expect(
        extractTagRequest(new URL(input), environment as ScanEnvironment),
      ).toEqual(expected);
    },
  );

  it.each([
    "https://p.qr4.uk/ab12cd",
    "https://p.qr4.uk/ab12cd34",
    "https://p.qr4.uk/t/ab12c",
    "https://p.qr4.uk/t2/ab12cd34",
    "https://p.qr4.uk/t/ab12cd34/extra",
    "https://qr4.uk/t/ab12cd34",
    "https://qx4.uk/t/ab12cd34",
    "https://p.myqr24.com/t/ab12cd3!",
    "https://p.myqr24.com/t/ab12cd3",
    "https://s.qr4.uk/t/ab12cd34",
    "https://s.myqr24.com/ab12cd34",
    "https://untrusted.example/t/ab12cd34",
  ])("TC-URL-003 rejects unsupported production URL shape: %s", (input) => {
    expect(extractTagRequest(new URL(input), "production")).toBeNull();
  });

  it("TC-URL-004 rejects scan hosts assigned to the other environment", () => {
    expect(
      extractTagRequest(new URL("https://s.qr4.uk/t/ab12cd34"), "production"),
    ).toBeNull();
    expect(
      extractTagRequest(new URL("https://p.qr4.uk/t/ab12cd34"), "staging"),
    ).toBeNull();
  });
});

describe("platform landing page", () => {
  it("TC-HOME-004 returns the static HTML landing page on the production www root", async () => {
    const response = await workerResponse(
      new Request("https://www.myqr24.com/"),
      {},
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300, s-maxage=3600",
    );
    expect(response.headers.get("content-security-policy")).toContain(
      "default-src 'none'",
    );
    await expect(response.text()).resolves.toContain(
      "<title>myQR24 – intelligente TAGs</title>",
    );
  });

  it("TC-HOME-005 serves no body for HEAD and fails closed outside the production www root", async () => {
    const headResponse = await workerResponse(
      new Request("https://www.myqr24.com/", { method: "HEAD" }),
      {},
    );
    const stagingResponse = await workerResponse(
      new Request("https://www.myqr24.com/"),
      {},
      [],
      "staging",
    );
    const pathResponse = await workerResponse(
      new Request("https://www.myqr24.com/about"),
      {},
    );

    expect(headResponse.status).toBe(200);
    expect(await headResponse.text()).toBe("");
    expect(stagingResponse.status).toBe(404);
    expect(pathResponse.status).toBe(404);
  });
});

describe("platform home redirect", () => {
  it.each([
    ["https://p.qr4.uk/", "production"],
    ["https://p.myqr24.com/", "production"],
    ["https://s.qr4.uk/", "staging"],
    ["https://s.myqr24.com/", "staging"],
  ])(
    "TC-HOME-001 redirects the root of an allowed %s host",
    async (input, environment) => {
      const response = await workerResponse(
        new Request(input),
        {},
        [],
        environment as ScanEnvironment,
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("https://www.myqr24.com/");
    },
  );

  it("TC-HOME-002 discards root query parameters and supports HEAD", async () => {
    const response = await workerResponse(
      new Request("https://p.qr4.uk/?source=bot", { method: "HEAD" }),
      {},
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://www.myqr24.com/");
    expect(await response.text()).toBe("");
  });

  it.each([
    ["https://qr4.uk/", "production"],
    ["https://s.qr4.uk/", "production"],
    ["https://p.qr4.uk/", "staging"],
    ["https://untrusted.example/", "production"],
  ])(
    "TC-HOME-003 keeps roots of unsupported hosts fail-closed",
    async (input, environment) => {
      const response = await workerResponse(
        new Request(input),
        {},
        [],
        environment as ScanEnvironment,
      );

      expect(response.status).toBe(404);
    },
  );
});

describe("canonical ID primitives", () => {
  it("TC-CRYPTO-004 parses Base36 into BigInt without precision loss", () => {
    expect(parseBase36("zzzzzzzz")).toBe(2_821_109_907_455n);
    expect(parseBase36("ABC123")).toBe(parseBase36("abc123"));
    expect(parseBase36("abc-123")).toBeNull();
  });

  it("TC-CRYPTO-001 decodes a generated six-character tag into I(6)", async () => {
    const tag = await sixTag();
    const request = extractTagRequest(new URL(`https://p.qr4.uk/t/${tag.id}`));

    await expect(decodeTagId(request!, secrets)).resolves.toBe(tag.value);
    expect(tag.value).toBeGreaterThanOrEqual(36n ** 4n);
    expect(tag.value).toBeLessThan(36n ** 6n);
  });

  it("pads canonical values with leading zeroes to the public tag length", () => {
    expect(formatBase36(36n ** 4n, 6)).toBe("010000");
    expect(formatBase36(36n ** 6n, 8)).toBe("01000000");
  });

  it("accepts a fixed-width public ID with a leading zero", async () => {
    const tagId = formatBase36(36n ** 4n, 6)!;
    const request = extractTagRequest(new URL(`https://p.qr4.uk/t/${tagId}`));

    expect(request).toEqual({ id: tagId, length: 6, route: "t" });
    await expect(decodeTagId(request!, secrets)).resolves.not.toBeNull();
  });

  it("TC-CRYPTO-002 decodes a non-16-aligned eight-character integer", async () => {
    const tag = await eightTag();
    const request = extractTagRequest(new URL(`https://p.qr4.uk/t/${tag.id}`));

    await expect(decodeTagId(request!, secrets)).resolves.toBe(tag.value);
    expect(tag.value % 16n).not.toBe(0n);
    expect(tag.value).toBeGreaterThanOrEqual(36n ** 6n);
    expect(tag.value).toBeLessThan(36n ** 8n);
  });

  it("TC-CRYPTO-003 round-trips a high canonical ten-character integer", async () => {
    const tag = await tenTag();
    const request = extractTagRequest(new URL(`https://p.qr4.uk/t/${tag.id}`));

    await expect(decodeTagId(request!, secrets)).resolves.toBe(tag.value);
    expect(tag.value).toBeGreaterThanOrEqual(36n ** 8n);
    expect(tag.value).toBeLessThan(36n ** 10n);
  });
});

describe("range validation", () => {
  it("TC-RANGE-001 finds an active range only for the matching length", async () => {
    const tag = await sixTag();
    const ranges = [range("range-six", tag.value, 6)];

    expect(findRange(ranges, tag.value, 6, "t")?.id).toBe("range-six");
    expect(findRange(ranges, tag.value, 8, "t")).toBeNull();
  });

  it("TC-RANGE-002 rejects an inactive matching range", async () => {
    const tag = await sixTag();

    expect(
      findRange([range("range-six", tag.value, 6, "group-default", false)], tag.value, 6, "t"),
    ).toBeNull();
  });

  it("TC-RANGE-004 rejects overlapping or malformed global indexes", () => {
    const lower = 36n ** 4n;

    expect(
      isValidRangeIndex([
        {
          id: "first",
          start: lower.toString(),
          end: (lower + 10n).toString(),
          groupId: "one",
          length: 6,
          active: true,
        },
        {
          id: "second",
          start: (lower + 10n).toString(),
          end: (lower + 20n).toString(),
          groupId: "two",
          length: 6,
          active: true,
        },
      ]),
    ).toBe(false);
  });

  it("accepts adjacent, non-overlapping ranges at supported-length boundaries", () => {
    expect(
      isValidRangeIndex([
        {
          ...range("six-digit-space", 36n ** 4n, 6),
          end: (36n ** 6n - 1n).toString(),
        },
        {
          ...range("eight-digit-space", 36n ** 6n, 8),
          end: (36n ** 8n - 1n).toString(),
        },
        {
          ...range("ten-digit-space", 36n ** 8n, 10),
          end: (36n ** 10n - 1n).toString(),
        },
      ]),
    ).toBe(true);
  });

  it("TC-RANGE-005 accepts non-aligned eight-character range boundaries", async () => {
    const tag = await eightTag();

    expect(
      isValidRangeIndex([
        {
          id: "linear-eight",
          start: tag.value.toString(),
          end: (tag.value + 7n).toString(),
          groupId: "group-default",
          length: 8,
          active: true,
        },
      ]),
    ).toBe(true);
  });

  it("TC-RANGE-006 scopes a range to the scan route family it declares", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([
        range("range-six", tag.value, 6, "group-default", true, ["t"]),
      ]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    };

    const taggedRoute = await workerResponse(
      requestFor(tag.id, undefined, "p.qr4.uk", "t"),
      entries,
    );
    const reservedRoute = await workerResponse(
      requestFor(tag.id, undefined, "p.qr4.uk", "t1"),
      entries,
    );

    expect(taggedRoute.status).toBe(302);
    expect(reservedRoute.status).toBe(404);
  });

  it("TC-RANGE-007 keeps ranges without route scope valid on every supported route", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-six", tag.value, 6)]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    };

    const taggedRoute = await workerResponse(
      requestFor(tag.id, undefined, "p.qr4.uk", "t"),
      entries,
    );
    const reservedRoute = await workerResponse(
      requestFor(tag.id, undefined, "p.qr4.uk", "t1"),
      entries,
    );

    expect(taggedRoute.status).toBe(302);
    expect(reservedRoute.status).toBe(302);
  });

  it("TC-RANGE-008 rejects malformed route scopes and neutralises the index", async () => {
    const tag = await sixTag();
    const malformed: unknown[] = [
      [],
      "t",
      ["t", "t"],
      ["T"],
      ["t1", ""],
      [""],
    ];

    for (const routes of malformed) {
      expect(
        isValidRangeIndex([
          range(
            "range-six",
            tag.value,
            6,
            "group-default",
            true,
            routes as string[],
          ),
        ]),
      ).toBe(false);
    }

    expect(
      isValidRangeIndex([
        range("range-six", tag.value, 6, "group-default", true, ["t", "t1"]),
      ]),
    ).toBe(true);
  });

  it("TC-RANGE-009 keeps well-formed unknown route tokens readable but inert", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([
        range("range-six", tag.value, 6, "group-default", true, ["t9"]),
      ]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    };
    const reads: string[] = [];

    expect(
      findRange(
        [range("range-six", tag.value, 6, "group-default", true, ["t9"])],
        tag.value,
        6,
        "t",
      ),
    ).toBeNull();

    const response = await workerResponse(requestFor(tag.id), entries, reads);

    expect(response.status).toBe(404);
    expect(reads).toEqual(["tag-range-index"]);
  });
});

describe("feature assignment priority", () => {
  it("TC-RULE-001 resolves tag assignments before range and group assignments", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: ["json-default"],
      },
      "range-rule:range-default": {
        featureIds: ["redirect-range"],
      },
      [`tag:${tag.value}`]: {
        featureIds: ["redirect-tag"],
      },
      "feature:redirect-tag": activeFeature("redirect-tag"),
    };

    const resolved = await resolveTag(tag.value, 6, "t", createConfig(entries));

    expect(resolved?.features.map((feature) => feature.id)).toEqual([
      "redirect-tag",
    ]);
  });

  it("TC-RULE-002 resolves range assignments before group assignments", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: ["json-default"],
      },
      "range-rule:range-default": {
        featureIds: ["redirect-range"],
      },
      "feature:redirect-range": activeFeature("redirect-range"),
    };

    const resolved = await resolveTag(tag.value, 6, "t", createConfig(entries));

    expect(resolved?.features.map((feature) => feature.id)).toEqual([
      "redirect-range",
    ]);
  });

  it("TC-RULE-003/005 uses the group when higher assignments are missing or empty", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": fixtures.groups["group-default"],
      "range-rule:range-default": { featureIds: [] } satisfies FeatureAssignment,
      "feature:json-default": activeFeature("json-default"),
    };

    const resolved = await resolveTag(tag.value, 6, "t", createConfig(entries));

    expect(resolved?.features.map((feature) => feature.id)).toEqual([
      "json-default",
    ]);
  });

  it("TC-RULE-004 does not read direct assignments when no active range exists", async () => {
    const tag = await sixTag();
    const reads: string[] = [];
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([]),
        [`tag:${tag.value}`]: { featureIds: ["redirect-tag"] },
      },
      reads,
    );

    expect(response.status).toBe(404);
    expect(reads).toEqual(["tag-range-index"]);
  });

  it("TC-RULE-006 rejects invalid assignment feature IDs", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: ["json-default"],
      },
      [`tag:${tag.value}`]: { featureIds: ["not valid"] },
    };

    await expect(resolveTag(tag.value, 6, "t", createConfig(entries))).resolves.toBeNull();
  });
});

describe("features, templates and worker responses", () => {
  it("TC-D1-001 creates a purpose-bound internal React bootstrap without exposing content keys", async () => {
    const response = await toAppBootstrapRedirect("ab12cd", {
      tag_id: "ab12cd", status: "active", target_type: "internal", external_url: null,
      protection_mode: "pin_required", access_version: 4, content_revision: 12,
    }, "https://app.example.test/tag/{tagId}", "bootstrap-test-secret", 1_790_786_000_000);
    const location = new URL(response?.headers.get("location") ?? "");
    expect(response?.status).toBe(302);
    expect(location.pathname).toBe("/tag/ab12cd");
    expect(location.searchParams.get("mode")).toBe("pin_required");
    expect(location.searchParams.get("av")).toBe("4");
    expect(location.searchParams.get("rv")).toBe("12");
    expect(location.searchParams.get("exp")).toBe("1790786060");
    expect(location.searchParams.get("sig")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(location.toString()).not.toContain("content/");
  });

  it("TC-D1-002 fails closed for closed, external or malformed internal routing records", async () => {
    const base = { tag_id: "ab12cd", status: "active" as const, target_type: "internal" as const, external_url: null, protection_mode: "public" as const, access_version: 1, content_revision: 1 };
    await expect(toAppBootstrapRedirect("ab12cd", { ...base, protection_mode: "closed" }, "https://app.example.test/tag/{tagId}", "secret")).resolves.toBeNull();
    await expect(toAppBootstrapRedirect("ab12cd", { ...base, target_type: "external" }, "https://app.example.test/tag/{tagId}", "secret")).resolves.toBeNull();
    await expect(toAppBootstrapRedirect("ab12cd", base, "https://app.example.test/other/{tagId}", "secret")).resolves.toBeNull();
  });

  it("TC-FEATURE-001 and TC-TEMPLATE-001 redirect through a fixed URL", async () => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: ["redirect-default"],
      },
      "feature:redirect-default": activeFeature("redirect-default"),
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://destination.example.test/fixed",
    );
  });

  it("TC-TEMPLATE-002 renders only server-defined template values", async () => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: ["redirect-range"],
      },
      "feature:redirect-range": activeFeature("redirect-range"),
    });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `https://app.example.test/tag/${tag.id}?id=${tag.value}&group=group-default&length=6`,
    );
  });

  it.each([
    ["unknown-placeholder", activeFeature("unknown-placeholder")],
    ["signature-placeholder", activeFeature("signature-placeholder")],
    ["unsafe-redirect", activeFeature("unsafe-redirect")],
  ])("TC-TEMPLATE-003/004/005 rejects %s", async (featureId, feature) => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: [featureId],
      },
      [`feature:${featureId}`]: feature,
    });

    expect(response.status).toBe(404);
  });

  it("TC-TEMPLATE-006 rejects a redirect document with url and urlTemplate", async () => {
    const invalidFeature = {
      id: "invalid-redirect",
      type: "redirect",
      enabled: true,
      url: "https://example.test/fixed",
      urlTemplate: "https://example.test/{tagId}",
    } as unknown as RedirectFeature;

    await expect(
      toSafeRedirect(
        invalidFeature,
        {
          tagId: "abc123",
          decodedValue: "123",
          length: "6",
          groupId: "group-default",
        },
        secrets.REDIRECT_SIGNING_SECRET,
      ),
    ).resolves.toBeNull();
  });

  it("renders the optional range type into the redirect template", async () => {
    const feature: RedirectFeature = {
      id: "claim-entry",
      type: "redirect",
      enabled: true,
      urlTemplate: "https://app.example.test/tag/{tagId}?type={rangeType}",
    };

    const response = await toSafeRedirect(
      feature,
      {
        tagId: "abc123",
        decodedValue: "123",
        length: "6",
        groupId: "group-default",
        rangeType: "claimable",
      },
      secrets.REDIRECT_SIGNING_SECRET,
    );

    expect(response?.status).toBe(302);
    const location = new URL(response?.headers.get("location") ?? "");
    expect(location.pathname).toBe("/tag/abc123");
    expect(location.searchParams.get("type")).toBe("claimable");
  });

  it("renders an empty type when the range has none", async () => {
    const feature: RedirectFeature = {
      id: "claim-entry",
      type: "redirect",
      enabled: true,
      urlTemplate: "https://app.example.test/tag/{tagId}?type={rangeType}",
    };

    const response = await toSafeRedirect(
      feature,
      { tagId: "abc123", decodedValue: "123", length: "6", groupId: "group-default" },
      secrets.REDIRECT_SIGNING_SECRET,
    );

    expect(response?.status).toBe(302);
    const location = new URL(response?.headers.get("location") ?? "");
    expect(location.searchParams.get("type")).toBe("");
  });

  it("accepts an optional range type and rejects an invalid one", () => {
    const base = range("type-check", 36n ** 4n, 6);

    expect(isValidRangeIndex([{ ...base, type: "claimable" }])).toBe(true);
    expect(isValidRangeIndex([{ ...base, type: "Claimable" }])).toBe(false);
    expect(isValidRangeIndex([{ ...base, type: "" }])).toBe(false);
  });

  it("forwards the range type to the TAG app", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([{ ...range("type-forward", tag.value, 6), type: "claimable" }]),
      "group:group-default": { id: "group-default", featureIds: ["claim-entry"] },
      "feature:claim-entry": {
        id: "claim-entry",
        type: "redirect",
        enabled: true,
        urlTemplate: "https://app.example.test/tag/{tagId}?type={rangeType}",
      },
    };

    const response = await workerResponse(requestFor(tag.id), entries);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe(`/tag/${tag.id}`);
    expect(location.searchParams.get("type")).toBe("claimable");
  });

  it("redirects a decodable TAG outside every range to the home app", async () => {
    const tag = await sixTag();

    const response = await workerResponse(requestFor(tag.id), rangeIndex([]), [], "production", {
      HOME_APP_PATH: "https://home.example.test/",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://home.example.test/");
  });

  it("answers 404 outside every range when HOME_APP_PATH is missing", async () => {
    const tag = await sixTag();

    const response = await workerResponse(requestFor(tag.id), rangeIndex([]));

    expect(response.status).toBe(404);
  });

  it("keeps an inactive range fail-closed instead of redirecting home", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([{ ...range("inactive", tag.value, 6), active: false }]),
      "group:group-default": { id: "group-default", featureIds: ["claim-entry"] },
      "feature:claim-entry": {
        id: "claim-entry",
        type: "redirect",
        enabled: true,
        url: "https://app.example.test/",
      },
    };

    const response = await workerResponse(requestFor(tag.id), entries, [], "production", {
      HOME_APP_PATH: "https://home.example.test/",
    });

    expect(response.status).toBe(404);
  });

  it("ignores an insecure HOME_APP_PATH", async () => {
    const tag = await sixTag();

    const response = await workerResponse(requestFor(tag.id), rangeIndex([]), [], "production", {
      HOME_APP_PATH: "http://home.example.test/",
    });

    expect(response.status).toBe(404);
  });

  it("TC-REDIRECT-SIGN-001 creates a short-lived signed redirect URL", async () => {
    const context = {
      tagId: "abc123",
      decodedValue: "60478521",
      length: "6",
      groupId: "group-default",
    };
    const feature = activeFeature("redirect-signed") as RedirectFeature;
    const now = 1_790_786_000_000;
    const response = await toSafeRedirect(
      feature,
      context,
      secrets.REDIRECT_SIGNING_SECRET,
      now,
    );

    expect(response?.status).toBe(302);

    const location = new URL(response?.headers.get("location") ?? "");
    expect(location.origin).toBe("https://app.example.test");
    expect(location.pathname).toBe("/one-time");
    expect(location.searchParams.get("tag")).toBe(context.tagId);
    expect(location.searchParams.get("id")).toBe(context.decodedValue);
    expect(location.searchParams.get("exp")).toBe("1790786060");

    const unsignedDestination = new URL("https://app.example.test/one-time");
    unsignedDestination.searchParams.set("tag", context.tagId);
    unsignedDestination.searchParams.set("id", context.decodedValue);
    const expectedSignature = await calculateRedirectSignature(
      feature.id,
      unsignedDestination,
      context,
      1_790_786_060,
      secrets.REDIRECT_SIGNING_SECRET,
    );

    expect(location.searchParams.get("sig")).toBe(expectedSignature);
    expect(location.searchParams.get("sig")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("TC-REDIRECT-SIGN-002 binds signature to the redirect context", async () => {
    const destination = new URL(
      "https://app.example.test/one-time?tag=abc123&id=60478521",
    );
    const context = {
      tagId: "abc123",
      decodedValue: "60478521",
      length: "6",
      groupId: "group-default",
    };
    const expiresAt = 1_790_786_060;
    const signature = await calculateRedirectSignature(
      "redirect-signed",
      destination,
      context,
      expiresAt,
      secrets.REDIRECT_SIGNING_SECRET,
    );
    const tamperedSignature = await calculateRedirectSignature(
      "redirect-signed",
      new URL("https://app.example.test/one-time?tag=abc123&id=60478522"),
      context,
      expiresAt,
      secrets.REDIRECT_SIGNING_SECRET,
    );

    expect(signature).not.toBe(tamperedSignature);
  });

  it("TC-REDIRECT-SIGN-003 rejects signing without a secret or with reserved URL parameters", async () => {
    const context = {
      tagId: "abc123",
      decodedValue: "60478521",
      length: "6",
      groupId: "group-default",
    };
    const feature = activeFeature("redirect-signed") as RedirectFeature;
    const reservedParameterFeature = {
      ...feature,
      urlTemplate: "https://app.example.test/one-time?exp=123",
    };

    await expect(
      toSafeRedirect(feature, context, "", 1_790_786_000_000),
    ).resolves.toBeNull();
    await expect(
      toSafeRedirect(
        reservedParameterFeature,
        context,
        secrets.REDIRECT_SIGNING_SECRET,
        1_790_786_000_000,
      ),
    ).resolves.toBeNull();
  });

  it("TC-FEATURE-003/004 rejects missing and disabled feature documents", async () => {
    const tag = await sixTag();

    for (const featureId of ["missing-feature", "disabled-feature"]) {
      const response = await workerResponse(requestFor(tag.id), {
        ...rangeIndex([range("range-default", tag.value, 6)]),
        "group:group-default": {
          id: "group-default",
          featureIds: [featureId],
        },
        ...(featureId === "disabled-feature"
          ? { "feature:disabled-feature": activeFeature("disabled-feature") }
          : {}),
      });

      expect(response.status).toBe(404);
    }
  });

  it("TC-RESPONSE-001/002 redirects non-redirect features to the canonical Pages default", async () => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    });

    expect(response.status).toBe(302);
    expectBootstrapLocation(response.headers.get("location"), tag.id);
    await expect(response.text()).resolves.toBe("");
  });

  it("TC-PAGES-001 accepts only the canonical HTTPS Pages template", () => {
    expect(toPagesDefaultRedirect("ab12cd", "https://app.example.test/tag/{tagId}")?.headers.get("location")).toBe("https://app.example.test/tag/ab12cd");
    for (const template of [
      "http://app.example.test/tag/{tagId}",
      "https://app.example.test/other/{tagId}",
      "https://app.example.test/tag/{tagId}?exp=1",
      "https://app.example.test/tag/{tagId}/{tagId}",
      "https://app.example.test/tag/{decodedValue}",
    ]) {
      expect(toPagesDefaultRedirect("ab12cd", template)).toBeNull();
    }
  });

  it("TC-PAGES-002 allows insecure HTTP only for loopback hosts behind the local flag", () => {
    expect(toPagesDefaultRedirect("ab12cd", "http://localhost:5173/tag/{tagId}", true)?.headers.get("location")).toBe("http://localhost:5173/tag/ab12cd");
    expect(toPagesDefaultRedirect("ab12cd", "http://127.0.0.1:4174/tag/{tagId}", true)?.headers.get("location")).toBe("http://127.0.0.1:4174/tag/ab12cd");
    // Ohne Flag bleibt HTTP verboten, auch für Loopback.
    expect(toPagesDefaultRedirect("ab12cd", "http://localhost:5173/tag/{tagId}", false)).toBeNull();
    // Mit Flag bleibt HTTP für nicht-lokale Hosts verboten.
    expect(toPagesDefaultRedirect("ab12cd", "http://app.example.test/tag/{tagId}", true)).toBeNull();
    // HTTPS bleibt mit Flag unverändert gültig.
    expect(toPagesDefaultRedirect("ab12cd", "https://app.example.test/tag/{tagId}", true)?.headers.get("location")).toBe("https://app.example.test/tag/ab12cd");
  });

  it("TC-HTTP-002/TC-RESPONSE-004 returns no body for a valid HEAD request", async () => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id, { method: "HEAD" }), {
      ...rangeIndex([range("range-default", tag.value, 6)]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    });

    expect(response.status).toBe(302);
    expectBootstrapLocation(response.headers.get("location"), tag.id);
    expect(await response.text()).toBe("");
  });

  it("TC-HTTP-001 returns 405 for unsupported methods", async () => {
    const response = await workerResponse(
      requestFor("abc123", { method: "POST" }),
      {},
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });
});

describe("eight- and ten-character edge integration", () => {
  it("TC-EDGE-008 resolves a non-aligned eight-character value in a linear range", async () => {
    const tag = await eightTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([
        {
          id: "range-eight",
          start: tag.value.toString(),
          end: (tag.value + 7n).toString(),
          groupId: "group-default",
          length: 8,
          active: true,
        },
      ]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    });

    expect(response.status).toBe(302);
    expectBootstrapLocation(response.headers.get("location"), tag.id);
  });

  it("TC-EDGE-010 resolves a ten-character value with exact BigInt range lookup", async () => {
    const tag = await tenTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-ten", tag.value, 10)]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    });

    expect(response.status).toBe(302);
    expectBootstrapLocation(response.headers.get("location"), tag.id);
  });
});

describe("deploy-time range check mode", () => {
  const fallbackGroup = {
    id: "group-fallback",
    featureIds: ["redirect-default"],
  };
  const offVars: Pick<Env, "RANGE_CHECK" | "RANGE_FALLBACK_GROUP_ID"> = {
    RANGE_CHECK: "off",
    RANGE_FALLBACK_GROUP_ID: "group-fallback",
  };

  it("TC-RANGE-CHECK-001 keeps enforcing when RANGE_CHECK is absent", async () => {
    const tag = await sixTag();
    const reads: string[] = [];
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([]),
        "group:group-fallback": fallbackGroup,
        "feature:redirect-default": activeFeature("redirect-default"),
      },
      reads,
    );

    expect(response.status).toBe(404);
    expect(reads).toEqual(["tag-range-index"]);
  });

  it("TC-RANGE-CHECK-002 treats every unknown selector value as enforce", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([]),
      "group:group-fallback": fallbackGroup,
      "feature:redirect-default": activeFeature("redirect-default"),
    };

    for (const value of ["false", "true", "OFF", "Enforce", " tolerant", "", "enabled"]) {
      const reads: string[] = [];
      const response = await workerResponse(requestFor(tag.id), entries, reads, "production", {
        RANGE_CHECK: value,
        RANGE_FALLBACK_GROUP_ID: "group-fallback",
      });

      expect(response.status, value).toBe(404);
      expect(reads, value).toEqual(["tag-range-index"]);
    }
  });

  it("TC-RANGE-CHECK-003 keeps rejecting inactive ranges in enforce mode", async () => {
    const tag = await sixTag();
    const response = await workerResponse(requestFor(tag.id), {
      ...rangeIndex([range("range-inactive", tag.value, 6, "group-default", false)]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    });

    expect(response.status).toBe(404);
  });

  it("TC-RANGE-CHECK-004 resolves inactive ranges in tolerant mode", async () => {
    const tag = await sixTag();
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([range("range-inactive", tag.value, 6, "group-default", false)]),
        "group:group-default": fixtures.groups["group-default"],
        "feature:json-default": activeFeature("json-default"),
      },
      [],
      "production",
      { RANGE_CHECK: "tolerant" },
    );

    expect(response.status).toBe(302);
    expectBootstrapLocation(response.headers.get("location"), tag.id);
  });

  it("TC-RANGE-CHECK-005 ignores the route scope only in tolerant mode", async () => {
    const tag = await sixTag();
    const entries = {
      ...rangeIndex([range("range-t1", tag.value, 6, "group-default", true, ["t1"])]),
      "group:group-default": fixtures.groups["group-default"],
      "feature:json-default": activeFeature("json-default"),
    };

    expect((await workerResponse(requestFor(tag.id), entries)).status).toBe(404);

    const tolerant = await workerResponse(requestFor(tag.id), entries, [], "production", {
      RANGE_CHECK: "tolerant",
    });

    expect(tolerant.status).toBe(302);
    expectBootstrapLocation(tolerant.headers.get("location"), tag.id);
  });


  it("TC-RANGE-CHECK-006 still requires a range hit in tolerant mode", async () => {
    const tag = await sixTag();
    const other = await eightTag();
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([range("range-eight", other.value, 8)]),
        "group:group-default": fixtures.groups["group-default"],
        "feature:json-default": activeFeature("json-default"),
      },
      [],
      "production",
      { RANGE_CHECK: "tolerant" },
    );

    expect(response.status).toBe(404);
  });

  it("TC-RANGE-CHECK-007 keeps failing closed for a malformed index in tolerant mode", async () => {
    const tag = await sixTag();
    const reads: string[] = [];
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([
          range("range-a", tag.value, 6),
          range("range-b", tag.value, 6),
        ]),
        "group:group-default": fixtures.groups["group-default"],
        "feature:json-default": activeFeature("json-default"),
      },
      reads,
      "production",
      { RANGE_CHECK: "tolerant" },
    );

    expect(response.status).toBe(404);
    expect(reads).toEqual(["tag-range-index"]);
  });

  it("TC-RANGE-CHECK-008 resolves without a range index when RANGE_CHECK is off", async () => {
    const tag = await sixTag();
    const reads: string[] = [];
    const response = await workerResponse(
      requestFor(tag.id),
      {
        "group:group-fallback": fallbackGroup,
        "feature:redirect-default": activeFeature("redirect-default"),
      },
      reads,
      "production",
      offVars,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://destination.example.test/fixed",
    );
    expect(reads).toEqual([
      "group:group-fallback",
      `tag:${tag.value}`,
      "feature:redirect-default",
    ]);
  });

  it("TC-RANGE-CHECK-009 falls back to enforce without a valid fallback group", async () => {
    const tag = await sixTag();
    const entries = {
      "group:group-fallback": fallbackGroup,
      "feature:redirect-default": activeFeature("redirect-default"),
    };

    for (const fallbackGroupId of [undefined, "", "bad id", " group-fallback"]) {
      const reads: string[] = [];
      const vars: Pick<Env, "RANGE_CHECK" | "RANGE_FALLBACK_GROUP_ID"> =
        fallbackGroupId === undefined
          ? { RANGE_CHECK: "off" }
          : { RANGE_CHECK: "off", RANGE_FALLBACK_GROUP_ID: fallbackGroupId };
      const response = await workerResponse(
        requestFor(tag.id),
        entries,
        reads,
        "production",
        vars,
      );

      expect(response.status, String(fallbackGroupId)).toBe(404);
      expect(reads, String(fallbackGroupId)).toEqual(["tag-range-index"]);
    }
  });


  it("TC-RANGE-CHECK-010 skips range assignments when RANGE_CHECK is off", async () => {
    const tag = await sixTag();
    const reads: string[] = [];
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([range("range-default", tag.value, 6)]),
        "group:group-fallback": fallbackGroup,
        "range-rule:range-default": { featureIds: ["redirect-tag"] },
        "feature:redirect-default": activeFeature("redirect-default"),
      },
      reads,
      "production",
      offVars,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://destination.example.test/fixed",
    );
    expect(
      reads.some((key) => key === "tag-range-index" || key.startsWith("range-rule:")),
    ).toBe(false);
  });

  it("TC-RANGE-CHECK-011 signs redirects with the fallback group when RANGE_CHECK is off", async () => {
    const tag = await sixTag();
    const response = await workerResponse(
      requestFor(tag.id),
      {
        ...rangeIndex([range("range-default", tag.value, 6)]),
        "group:group-fallback": {
          id: "group-fallback",
          featureIds: ["redirect-signed"],
        },
        "feature:redirect-signed": activeFeature("redirect-signed"),
      },
      [],
      "production",
      offVars,
    );

    expect(response.status).toBe(302);

    const location = new URL(response.headers.get("location") ?? "");
    const expiresAt = Number(location.searchParams.get("exp"));
    const destination = new URL(location.toString());
    destination.searchParams.delete("exp");
    destination.searchParams.delete("sig");

    const expectedSignature = await calculateRedirectSignature(
      "redirect-signed",
      destination,
      {
        decodedValue: tag.value.toString(),
        groupId: "group-fallback",
        length: "6",
        tagId: tag.id,
      },
      expiresAt,
      secrets.REDIRECT_SIGNING_SECRET,
    );

    expect(location.searchParams.get("sig")).toBe(expectedSignature);
  });


  it("TC-RANGE-CHECK-012 normalises the selector exactly like the deployment contract", () => {
    expect(resolvePolicy({})).toEqual({ fallbackGroupId: null, mode: "enforce" });
    expect(resolvePolicy({ RANGE_CHECK: "enforce" })).toEqual({
      fallbackGroupId: null,
      mode: "enforce",
    });
    expect(resolvePolicy({ RANGE_CHECK: "tolerant" })).toEqual({
      fallbackGroupId: null,
      mode: "tolerant",
    });
    expect(
      resolvePolicy({ RANGE_CHECK: "tolerant", RANGE_FALLBACK_GROUP_ID: "group-x" }),
    ).toEqual({ fallbackGroupId: null, mode: "tolerant" });
    expect(resolvePolicy({ RANGE_CHECK: "off" })).toEqual({
      fallbackGroupId: null,
      mode: "enforce",
    });
    expect(
      resolvePolicy({ RANGE_CHECK: "off", RANGE_FALLBACK_GROUP_ID: "bad id" }),
    ).toEqual({ fallbackGroupId: null, mode: "enforce" });
    expect(
      resolvePolicy({ RANGE_CHECK: "off", RANGE_FALLBACK_GROUP_ID: "group-x" }),
    ).toEqual({ fallbackGroupId: "group-x", mode: "off" });
  });

  it("TC-RANGE-CHECK-013 keeps the length invariant in tolerant lookups", () => {
    const value = 36n ** 4n + 12345n;
    const eightValue = 36n ** 6n + 65n;

    expect(
      findRange([range("range-t1", value, 6, "group-default", true, ["t1"])], value, 6, "t"),
    ).toBeNull();
    expect(
      findRange(
        [range("range-t1", value, 6, "group-default", true, ["t1"])],
        value,
        6,
        "t",
        true,
      )?.id,
    ).toBe("range-t1");
    expect(
      findRange([range("range-inactive", value, 6, "group-default", false)], value, 6, "t"),
    ).toBeNull();
    expect(
      findRange(
        [range("range-inactive", value, 6, "group-default", false)],
        value,
        6,
        "t",
        true,
      )?.id,
    ).toBe("range-inactive");
    expect(
      findRange([range("range-eight", eightValue, 8)], eightValue, 6, "t", true),
    ).toBeNull();
  });
});

describe("Secrets Store bindings and optional D1 binding", () => {
  type FixtureFeatureId = keyof typeof fixtures.features;

  /**
   * A deployed binding is an object with an asynchronous `get()`. Local
   * development and unit tests bind the same name to a plain string, so the
   * resolver has to accept both shapes.
   */
  function storeBinding(value: string): { get: () => Promise<string> } {
    return { get: async () => value };
  }

  function failingBinding(): { get: () => Promise<string> } {
    return {
      get: async () => {
        throw new Error("secrets store unavailable");
      },
    };
  }

  /** Replaces the fixture secrets with the given bindings. */
  function envWithSecrets(
    entries: Record<string, unknown>,
    overrides: Record<string, unknown>,
  ): Env {
    const env = createEnv(entries) as unknown as Record<string, unknown>;

    for (const name of [
      "FEISTEL_SECRET",
      "REDIRECT_SIGNING_SECRET",
      "APP_BOOTSTRAP_SECRET",
      "TAG_CODEC_API_KEY",
    ]) {
      delete env[name];
    }

    return { ...env, ...overrides } as unknown as Env;
  }

  function entriesFor(
    featureId: FixtureFeatureId,
    tagValue: bigint,
  ): Record<string, unknown> {
    return {
      ...rangeIndex([range("range-default", tagValue, 6)]),
      "group:group-default": {
        id: "group-default",
        featureIds: [featureId],
      },
      [`feature:${featureId}`]: activeFeature(featureId),
    };
  }

  async function callWorker(env: Env, tagId: string): Promise<Response> {
    return handleRequest(
      requestFor(tagId) as unknown as Parameters<typeof handleRequest>[0],
      env,
      {} as ExecutionContext,
    );
  }

  it("TC-SECRET-001 reads the Feistel key from its Secrets Store binding", async () => {
    const tag = await sixTag();
    const env = envWithSecrets(entriesFor("redirect-default", tag.value), {
      FEISTEL_SECRET: storeBinding(secrets.FEISTEL_SECRET),
      REDIRECT_SIGNING_SECRET: storeBinding(secrets.REDIRECT_SIGNING_SECRET),
      APP_BOOTSTRAP_SECRET: storeBinding(secrets.APP_BOOTSTRAP_SECRET),
    });

    const response = await callWorker(env, tag.id);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://destination.example.test/fixed",
    );
  });
  it("TC-SECRET-002 fails closed when the Feistel binding is not deployed", async () => {
    const tag = await sixTag();
    const response = await callWorker(
      envWithSecrets(entriesFor("redirect-default", tag.value), {}),
      tag.id,
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
  });

  it("TC-SECRET-003 fails closed when the store lookup throws", async () => {
    const tag = await sixTag();
    const response = await callWorker(
      envWithSecrets(entriesFor("redirect-default", tag.value), {
        FEISTEL_SECRET: failingBinding(),
      }),
      tag.id,
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
  });

  it("TC-SECRET-004 refuses to sign when the signing binding resolves empty", async () => {
    const tag = await sixTag();
    const response = await callWorker(
      envWithSecrets(entriesFor("redirect-signed", tag.value), {
        FEISTEL_SECRET: storeBinding(secrets.FEISTEL_SECRET),
        REDIRECT_SIGNING_SECRET: storeBinding(""),
      }),
      tag.id,
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
  });

  it("TC-SECRET-005 resolves through KV when the optional D1 binding is absent", async () => {
    const tag = await sixTag();
    const env = createEnv(entriesFor("redirect-default", tag.value));
    delete env.TAG_ROUTING;

    const response = await callWorker(env, tag.id);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://destination.example.test/fixed",
    );
  });
  it("TC-SECRET-006 resolves the binding shape and the local plain-value shape", async () => {
    const source = (entries: Record<string, unknown>) => entries as SecretSource;

    await expect(
      resolveFeistelSecret(source({ FEISTEL_SECRET: storeBinding("bound-value") })),
    ).resolves.toBe("bound-value");
    await expect(
      resolveFeistelSecret(source({ FEISTEL_SECRET: "local-value" })),
    ).resolves.toBe("local-value");
    await expect(
      resolveRedirectSigningSecret(
        source({ REDIRECT_SIGNING_SECRET: storeBinding("signing-value") }),
      ),
    ).resolves.toBe("signing-value");
    await expect(
      resolveAppBootstrapSecret(
        source({ APP_BOOTSTRAP_SECRET: storeBinding("bootstrap-value") }),
      ),
    ).resolves.toBe("bootstrap-value");
  });

  it("TC-SECRET-007 treats every unusable binding as no secret at all", async () => {
    const source = (entries: Record<string, unknown>) => entries as SecretSource;

    for (const entries of [
      {},
      { FEISTEL_SECRET: undefined },
      { FEISTEL_SECRET: storeBinding("") },
      { FEISTEL_SECRET: failingBinding() },
      { FEISTEL_SECRET: { value: "not-a-binding" } },
      { FEISTEL_SECRET: 42 },
      { FEISTEL_SECRET: null },
    ]) {
      await expect(resolveFeistelSecret(source(entries))).resolves.toBe("");
    }
  });

  it("TC-SECRET-008 looks the account secret up once per isolate", async () => {
    let lookups = 0;
    const binding = {
      get: async () => {
        lookups += 1;
        return "cached-value";
      },
    };
    const source = { FEISTEL_SECRET: binding } as unknown as SecretSource;

    await expect(resolveFeistelSecret(source)).resolves.toBe("cached-value");
    await expect(resolveFeistelSecret(source)).resolves.toBe("cached-value");
    expect(lookups).toBe(1);
  });
});

