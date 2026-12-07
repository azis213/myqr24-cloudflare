import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { isLoopbackHost, resolveStagingDesignerConfig } from "./vite.config";

function createRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  const request = new EventEmitter() as EventEmitter & IncomingMessage;
  Object.assign(request, {
    url,
    method: "POST",
    headers: { host: "127.0.0.1:5180", ...headers },
    [Symbol.asyncIterator]: async function* () {
      yield Buffer.from(JSON.stringify(body));
    },
  });
  return request;
}

function createResponse() {
  const response = {
    statusCode: 200,
    headers: {} as Record<string, string | number>,
    body: "",
    setHeader(name: string, value: string | number) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value = "") {
      this.body = value;
    },
  };
  return response as unknown as ServerResponse<IncomingMessage> & typeof response;
}

async function getMiddleware() {
  vi.resetModules();
  const { default: config } = await import("./vite.config");
  const plugin = (config.plugins ?? []).find((entry) =>
    entry !== null && typeof entry === "object" && !Array.isArray(entry) &&
    "name" in entry && entry.name === "tag-content-designer-publish-dev-api",
  );
  if (!plugin || typeof plugin === "string" || Array.isArray(plugin) || !("configureServer" in plugin) || typeof plugin.configureServer !== "function") {
    throw new Error("Publish dev plugin fehlt.");
  }
  const configureServer = plugin.configureServer as unknown as (server: never) => void;
  let middleware: (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => void;
  configureServer({
    middlewares: {
      use(handler: typeof middleware) {
        middleware = handler;
      },
    },
  } as never);
  return middleware!;
}

describe("TAG-Content Dev-Proxy", () => {
  it("akzeptiert nur Loopback-Hosts", () => {
    expect(isLoopbackHost("127.0.0.1:5180")).toBe(true);
    expect(isLoopbackHost("localhost:5180")).toBe(true);
    expect(isLoopbackHost("[::1]:5180")).toBe(true);
    expect(isLoopbackHost("0.0.0.0:5180")).toBe(false);
    expect(isLoopbackHost("192.168.1.5:5180")).toBe(false);
  });

  it("verwendet Staging-Defaults aus .dev.vars und bevorzugt explizite Prozesswerte", () => {
    expect(resolveStagingDesignerConfig({}, {
      APP_CONTENT_PUBLISH_KEY_S01: "local-publisher",
      APP_LOCAL_SEED_KEY: "staging-admin-seed",
    }, { TAG_CODEC_API_KEY_S01: "local-codec-key" })).toEqual({
      apiBaseUrl: "https://internal.s.myqr24.com",
      codecBaseUrl: "https://internal.s.myqr24.com",
      publishKey: "local-publisher",
      codecToken: "local-codec-key",
      testAdminKey: "staging-admin-seed",
    });
    expect(resolveStagingDesignerConfig({
      MYQR_STAGING_TAG_APP_API_BASE_URL: "https://override.example.test",
      MYQR_STAGING_TAG_TEST_ADMIN_KEY: "explicit-admin-key",
    }, { APP_LOCAL_SEED_KEY: "fallback-admin-key" }, {})).toMatchObject({
      apiBaseUrl: "https://override.example.test",
      testAdminKey: "explicit-admin-key",
    });
  });

  it("lehnt unbekannte Route und fremde Origin ab, bevor ein Backend aufgerufen wird", async () => {
    const middleware = await getMiddleware();
    const next = vi.fn();
    const unknownResponse = createResponse();
    await middleware(createRequest("/__tag-content/unknown", {}, { origin: "http://127.0.0.1:5180" }), unknownResponse, next);
    expect(next).toHaveBeenCalledOnce();

    const response = createResponse();
    await middleware(createRequest("/__tag-content/resolve", { environment: "local", tagId: "ab12cd" }, { origin: "http://evil.example" }), response, next);
    expect(response.statusCode).toBe(403);
    expect(response.body).toContain("nur vom lokalen Rechner");
  });

  it("validiert Request-Methode, Environment und TAG-ID ohne Backend-Aufruf", async () => {
    const middleware = await getMiddleware();
    const next = vi.fn();
    const methodRequest = createRequest("/__tag-content/resolve", {});
    methodRequest.method = "GET";
    const methodResponse = createResponse();
    await middleware(methodRequest, methodResponse, next);
    expect(methodResponse.statusCode).toBe(405);

    const response = createResponse();
    await middleware(createRequest("/__tag-content/resolve", { environment: "production", tagId: "ab12cd" }), response, next);
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain("Environment muss local oder staging sein");

    const badTag = createResponse();
    await middleware(createRequest("/__tag-content/resolve", { environment: "local", tagId: "bad" }), badTag, next);
    expect(badTag.statusCode).toBe(400);
    expect(badTag.body).toContain("Base36-TAG-ID ist ungültig");
  });

  it("verwendet keine secret Werte aus der Fallback-Konfiguration in der Browser-Antwort", async () => {
    const middleware = await getMiddleware();
    const fetchMock = vi.fn(async () => Response.json({ enabled: false, environment: "staging" }, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = createResponse();
    try {
      await middleware(createRequest("/__tag-content/admin-status", { environment: "staging" }), response, vi.fn());
      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toMatchObject({ enabled: false, environment: "staging" });
      expect(response.body).toMatch(/Staging-Worker hat die Admin-Prüfung abgelehnt/u);
      expect(response.body).not.toMatch(/Bearer|APP_LOCAL_SEED_KEY|APP_CONTENT_PUBLISH_KEY|TAG_CODEC_API_KEY/);
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("authentifiziert den Codec-Lookup mit TAG_CODEC_API_KEY_S01 und nutzt das längere Timeout", async () => {
    const previousCodecUrl = process.env.MYQR_STAGING_CODEC_BASE_URL;
    const previousCodecKey = process.env.TAG_CODEC_API_KEY_S01;
    process.env.MYQR_STAGING_CODEC_BASE_URL = "https://codec.example.test";
    process.env.TAG_CODEC_API_KEY_S01 = "test-codec-bearer-key";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ tag: { id: "ab12cd", value: "623187229" }, codecVersion: "S01" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/resolve", { environment: "staging", tagId: "ab12cd" }), response, vi.fn());

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ tagId: "ab12cd", tagNumericId: "623187229" });
      expect(fetchMock).toHaveBeenCalledOnce();
      const [url, options] = fetchMock.mock.calls[0];
      expect(String(url)).toBe("https://codec.example.test/api/v1/codec/decode");
      expect(new Headers(options?.headers).get("authorization")).toBe("Bearer test-codec-bearer-key");
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    } finally {
      vi.unstubAllGlobals();
      if (previousCodecUrl === undefined) delete process.env.MYQR_STAGING_CODEC_BASE_URL;
      else process.env.MYQR_STAGING_CODEC_BASE_URL = previousCodecUrl;
      if (previousCodecKey === undefined) delete process.env.TAG_CODEC_API_KEY_S01;
      else process.env.TAG_CODEC_API_KEY_S01 = previousCodecKey;
    }
  });

  it("leitet Test-TAG-Verwaltung mit getrenntem Admin-Key weiter und gleicht Numeric-ID über Codec ab", async () => {
    const oldValues = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      codec: process.env.MYQR_STAGING_CODEC_BASE_URL,
      codecKey: process.env.TAG_CODEC_API_KEY_S01,
      publishKey: process.env.MYQR_STAGING_PUBLISH_KEY,
      adminKey: process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY,
    };
    Object.assign(process.env, {
      MYQR_STAGING_TAG_APP_API_BASE_URL: "https://tag-api.example.test",
      MYQR_STAGING_CODEC_BASE_URL: "https://codec.example.test",
      TAG_CODEC_API_KEY_S01: "codec-test-key",
      MYQR_STAGING_PUBLISH_KEY: "publisher-test-key",
      MYQR_STAGING_TAG_TEST_ADMIN_KEY: "test-admin-key",
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input).includes("/api/v1/codec/decode")) {
        return Response.json({ tag: { id: "ab12cd", value: "623187229" }, codecVersion: "S01" });
      }
      return Response.json({ status: "saved", tagId: "ab12cd" });
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/admin", {
        operation: "save", environment: "staging", tagId: "ab12cd", tagNumericId: "623187229",
        status: "active", targetType: "internal", protectionMode: "public", externalUrl: null,
        accessVersion: 1, contentRevision: 1, schemaVersion: 1,
      }), response, vi.fn());
      expect(response.statusCode).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [adminUrl, adminOptions] = fetchMock.mock.calls[1];
      expect(String(adminUrl)).toBe("https://tag-api.example.test/api/test-admin/tags/ab12cd");
      expect(new Headers(adminOptions?.headers).get("authorization")).toBe("Bearer test-admin-key");
      expect(new Headers(adminOptions?.headers).get("authorization")).not.toContain("publisher-test-key");
      expect(adminOptions?.method).toBe("PUT");
    } finally {
      vi.unstubAllGlobals();
      for (const [key, value] of Object.entries({
        MYQR_STAGING_TAG_APP_API_BASE_URL: oldValues.api,
        MYQR_STAGING_CODEC_BASE_URL: oldValues.codec,
        TAG_CODEC_API_KEY_S01: oldValues.codecKey,
        MYQR_STAGING_PUBLISH_KEY: oldValues.publishKey,
        MYQR_STAGING_TAG_TEST_ADMIN_KEY: oldValues.adminKey,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("antwortet auf den Admin-Status ohne TAG-ID und ohne Browser-Secret", async () => {
    const previous = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      admin: process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY,
    };
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY = "test-admin-key";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({ enabled: true, environment: "staging" }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/admin-status", { environment: "staging" }), response, vi.fn());
      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ enabled: true, environment: "staging" });
      expect(fetchMock).toHaveBeenCalledOnce();
      const [, init] = fetchMock.mock.calls[0]!;
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-admin-key");
      expect(response.body).not.toContain("test-admin-key");
    } finally {
      vi.unstubAllGlobals();
      if (previous.api === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previous.api;
      if (previous.admin === undefined) delete process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY;
      else process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY = previous.admin;
    }
  });

  it("liefert eine konkrete Erklärung, wenn der Staging-Worker den Admin-Key ablehnt", async () => {
    const previous = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      admin: process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY,
    };
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY = "stale-admin-key";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ enabled: false, environment: "staging" }, { status: 404 })));
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/admin-status", { environment: "staging" }), response, vi.fn());
      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({
        enabled: false,
        environment: "staging",
        error: "Staging-Worker hat die Admin-Prüfung abgelehnt. Prüfe TAG_TEST_ADMIN_KEY_S01 und starte den Designer-Dev-Server neu.",
      });
      expect(response.body).not.toContain("stale-admin-key");
    } finally {
      vi.unstubAllGlobals();
      if (previous.api === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previous.api;
      if (previous.admin === undefined) delete process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY;
      else process.env.MYQR_STAGING_TAG_TEST_ADMIN_KEY = previous.admin;
    }
  });

  it("weist zu große Requests zurück, bevor JSON/Backend verarbeitet werden", async () => {
    const middleware = await getMiddleware();
    const request = new EventEmitter() as EventEmitter & IncomingMessage;
    Object.assign(request, {
      url: "/__tag-content/resolve",
      method: "POST",
      headers: { host: "127.0.0.1:5180" },
      [Symbol.asyncIterator]: async function* () {
        yield Buffer.alloc(141 * 1024, 0x20);
      },
    });
    const response = createResponse();
    await middleware(request, response, vi.fn());
    expect(response.statusCode).toBe(413);
  });
});

describe("TAG-Content Dev-Proxy – Original-Quelle", () => {
  const legacyTemplate = {
    schema: "myqr24-tag-content-template-v1",
    schemaVersion: 3,
    template: { templateId: "tct_legacy", templateVersion: 1, tagType: "vault", name: "Legacy", locale: "de-DE", status: "draft" },
    shell: { presentation: "standard", features: ["vault"] },
    layout: { mode: "grid-flow", columns: 12, gap: "md", responsive: { autoReflow: true } },
    elements: [{
      elementId: "cel_text",
      elementType: "text",
      displayOrder: 10,
      visibility: "public",
      payload: {},
      content: { paragraphs: [{ runs: [{ text: "Alt" }] }] },
    }],
  };

  async function withPublishEnvironment(run: (fetchMock: ReturnType<typeof vi.fn>) => Promise<void>) {
    const previous = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      publishKey: process.env.MYQR_STAGING_PUBLISH_KEY,
    };
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_PUBLISH_KEY = "publisher-test-key";
    const fetchMock = vi.fn(async () => Response.json({ status: "created", revision: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await run(fetchMock);
    } finally {
      vi.unstubAllGlobals();
      if (previous.api === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previous.api;
      if (previous.publishKey === undefined) delete process.env.MYQR_STAGING_PUBLISH_KEY;
      else process.env.MYQR_STAGING_PUBLISH_KEY = previous.publishKey;
    }
  }

  it("migriert ein älteres Template beim Publish auf die aktuelle Schema-Version", async () => {
    await withPublishEnvironment(async (fetchMock) => {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/publish", {
        environment: "staging",
        tagId: "ab12cd",
        tagNumericId: "623187229",
        confirm: "PUBLISH ab12cd",
        template: legacyTemplate,
      }), response, vi.fn());

      expect(response.statusCode).toBe(200);
      const [url, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
      expect(String(url)).toBe("https://tag-api.example.test/api/v1/tags/ab12cd/content");
      const body = JSON.parse(String(init.body)) as { template: { schemaVersion: number; elements: Array<{ items?: unknown }> } };
      expect(body.template.schemaVersion).toBe(5);
      expect(body.template.elements[0].items).toEqual({ mode: "none" });
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer publisher-test-key");
    });
  });

  it("lädt die Original-Quelle über den Publisher-Key und gibt ihn nicht an den Browser", async () => {
    const sourceTemplate = { schema: "myqr24-tag-content-template-v1", schemaVersion: 4, template: { name: "Quelle" } };
    const previous = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      publishKey: process.env.MYQR_STAGING_PUBLISH_KEY,
    };
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_PUBLISH_KEY = "publisher-test-key";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(sourceTemplate), {
      status: 200,
      headers: { "content-type": "application/json", "x-content-revision": "3" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/source", {
        environment: "staging",
        tagId: "ab12cd",
        revision: 3,
      }), response, vi.fn());

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ tagId: "ab12cd", revision: 3, template: sourceTemplate });
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe("https://tag-api.example.test/api/v1/tags/ab12cd/content/template?revision=3");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer publisher-test-key");
      expect(response.body).not.toContain("publisher-test-key");
    } finally {
      vi.unstubAllGlobals();
      if (previous.api === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previous.api;
      if (previous.publishKey === undefined) delete process.env.MYQR_STAGING_PUBLISH_KEY;
      else process.env.MYQR_STAGING_PUBLISH_KEY = previous.publishKey;
    }
  });

  it("beantwortet die Lese-Route nur per POST und validiert die Sicht", async () => {
    const middleware = await getMiddleware();
    const getRequest = createRequest("/__tag-content/view", {});
    getRequest.method = "GET";
    const getResponse = createResponse();
    await middleware(getRequest, getResponse, vi.fn());
    expect(getResponse.statusCode).toBe(405);

    const badRole = createResponse();
    await middleware(
      createRequest("/__tag-content/view", { environment: "local", tagId: "ab12cd", viewAs: "admin" }),
      badRole,
      vi.fn(),
    );
    expect(badRole.statusCode).toBe(400);
    expect(badRole.body).toContain("viewAs muss scanner, guest oder owner sein");
  });

  it("verlangt für Medien GET und gültige IDs", async () => {
    const middleware = await getMiddleware();
    const postResponse = createResponse();
    await middleware(
      createRequest("/__tag-content/media?environment=local&tagId=ab12cd&contentId=7", {}),
      postResponse,
      vi.fn(),
    );
    expect(postResponse.statusCode).toBe(405);

    const badId = createRequest("/__tag-content/media?environment=local&tagId=ab12cd&contentId=0", {});
    badId.method = "GET";
    const badResponse = createResponse();
    await middleware(badId, badResponse, vi.fn());
    expect(badResponse.statusCode).toBe(400);
    expect(badResponse.body).toContain("TAG- oder Content-ID ist ungültig");
  });

  it("reicht 404 der Lese-Route durch, ohne Secrets zu nennen", async () => {
    const previousKey = process.env.MYQR_STAGING_TAG_CONTENT_API_KEY;
    const previousApi = process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_TAG_CONTENT_API_KEY = "read-test-key";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ error: { code: "not_found" } }, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(createRequest("/__tag-content/view", { environment: "staging", tagId: "ab12cd" }), response, vi.fn());

      expect(response.statusCode).toBe(404);
      expect(response.body).not.toContain("read-test-key");
      expect(response.body).not.toContain("Bearer");
      const [url, init] = fetchMock.mock.calls[0];
      const target = new URL(String(url));
      expect(target.origin).toBe("https://tag-api.example.test");
      expect(target.pathname).toBe("/api/v1/tags/ab12cd/content");
      expect(target.searchParams.get("elements")).toBe("true");
      expect(target.searchParams.get("items")).toBe("true");
      // Ohne `viewAs` fragt der Designer die Scanner-Sicht an.
      expect(target.searchParams.get("viewAs")).toBe("scanner");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer read-test-key");
    } finally {
      vi.unstubAllGlobals();
      if (previousApi === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previousApi;
      if (previousKey === undefined) delete process.env.MYQR_STAGING_TAG_CONTENT_API_KEY;
      else process.env.MYQR_STAGING_TAG_CONTENT_API_KEY = previousKey;
    }
  });

  it("verweigert Medien ohne öffentliche Lese-Session (Platzhalter statt Fehler)", async () => {
    const previousSecret = process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01;
    const previousApi = process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01 = "bootstrap-test-secret";
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/codec/decode")) return Response.json({ tag: { value: "623187229" } });
      if (url.includes("/api/test-admin/tags/")) {
        return Response.json({ exists: true, protection_mode: "pin_required", access_version: 1, content_revision: 2 });
      }
      throw new Error(`Unerwartete URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const request = createRequest("/__tag-content/media?environment=staging&tagId=ab12cd&contentId=7", {});
      request.method = "GET";
      request.headers = { host: "127.0.0.1:5180" } as IncomingMessage["headers"];
      const response = createResponse();
      await middleware(request, response, vi.fn());

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.body).error).toMatch(/nur für öffentliche TAGs/u);
    } finally {
      vi.unstubAllGlobals();
      if (previousApi === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previousApi;
      if (previousSecret === undefined) delete process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01;
      else process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01 = previousSecret;
    }
  });

  it("verlangt für Upload POST mit Dateiname und gültiger Element-ID", async () => {
    const middleware = await getMiddleware();
    const getRequest = createRequest("/__tag-content/upload?environment=local&tagId=ab12cd&elementId=cel_gallery", {});
    getRequest.method = "GET";
    const getResponse = createResponse();
    await middleware(getRequest, getResponse, vi.fn());
    expect(getResponse.statusCode).toBe(405);

    const badElement = createRequest("/__tag-content/upload?environment=local&tagId=ab12cd&elementId=boese", {});
    const badElementResponse = createResponse();
    await middleware(badElement, badElementResponse, vi.fn());
    expect(badElementResponse.statusCode).toBe(400);
    expect(badElementResponse.body).toContain("Element-ID ist ungültig");
  });

  it("reicht den Upload mit Dateiname und Server-Schlüssel an die Item-Route", async () => {
    const previousKey = process.env.MYQR_STAGING_TAG_CONTENT_API_KEY;
    const previousApi = process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_TAG_CONTENT_API_KEY = "upload-test-key";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ contentId: "42", status: "uploaded" }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const middleware = await getMiddleware();
      const request = new EventEmitter() as EventEmitter & IncomingMessage;
      Object.assign(request, {
        url: "/__tag-content/upload?environment=staging&tagId=ab12cd&elementId=cel_gallery",
        method: "POST",
        headers: {
          host: "127.0.0.1:5180",
          "content-type": "image/jpeg",
          "x-file-name": "foto.jpg",
        },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
        },
      });
      const response = createResponse();
      await middleware(request as IncomingMessage, response, vi.fn());

      expect(response.statusCode).toBe(201);
      expect(response.body).toContain("uploaded");
      expect(response.body).not.toContain("upload-test-key");
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe("https://tag-api.example.test/api/v1/tags/ab12cd/elements/cel_gallery/items");
      expect(init?.method).toBe("POST");
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe("Bearer upload-test-key");
      expect(headers.get("x-file-name")).toBe("foto.jpg");
      expect(headers.get("content-type")).toBe("image/jpeg");
    } finally {
      vi.unstubAllGlobals();
      if (previousApi === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previousApi;
      if (previousKey === undefined) delete process.env.MYQR_STAGING_TAG_CONTENT_API_KEY;
      else process.env.MYQR_STAGING_TAG_CONTENT_API_KEY = previousKey;
    }
  });

  it("löscht nur per DELETE und mit numerischer Content-ID", async () => {
    const middleware = await getMiddleware();
    const postResponse = createResponse();
    await middleware(createRequest("/__tag-content/item?environment=local&tagId=ab12cd&contentId=7", {}), postResponse, vi.fn());
    expect(postResponse.statusCode).toBe(405);

    const badId = createRequest("/__tag-content/item?environment=local&tagId=ab12cd&contentId=abc", {});
    badId.method = "DELETE";
    const badResponse = createResponse();
    await middleware(badId, badResponse, vi.fn());
    expect(badResponse.statusCode).toBe(400);
    expect(badResponse.body).toContain("Content-ID ist ungültig");
  });
});

describe("TAG-Content Dev-Proxy – PIN-Session", () => {
  const ROUTING_PIN = { exists: true, protection_mode: "pin_required", access_version: 2, content_revision: 5 };

  async function withPinEnvironment(
    handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
    run: (fetchMock: ReturnType<typeof vi.fn>) => Promise<void>,
  ) {
    const previous = {
      api: process.env.MYQR_STAGING_TAG_APP_API_BASE_URL,
      secret: process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01,
      readKey: process.env.MYQR_STAGING_TAG_CONTENT_API_KEY,
    };
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01 = "bootstrap-test-secret";
    process.env.MYQR_STAGING_TAG_CONTENT_API_KEY = "read-test-key";
    const fetchMock = vi.fn(handler);
    vi.stubGlobal("fetch", fetchMock);
    try {
      await run(fetchMock);
    } finally {
      vi.unstubAllGlobals();
      for (const [key, value] of Object.entries({
        MYQR_STAGING_TAG_APP_API_BASE_URL: previous.api,
        MYQR_STAGING_BOOTSTRAP_SECRET_S01: previous.secret,
        MYQR_STAGING_TAG_CONTENT_API_KEY: previous.readKey,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  it("verlangt für die PIN-Session POST oder DELETE und einen PIN im Body", async () => {
    const middleware = await getMiddleware();
    const getRequest = createRequest("/__tag-content/session?environment=local&tagId=ab12cd", {});
    getRequest.method = "GET";
    const getResponse = createResponse();
    await middleware(getRequest, getResponse, vi.fn());
    expect(getResponse.statusCode).toBe(405);
    expect(getResponse.body).toContain("PIN-Sitzung nur per POST oder DELETE");

    const emptyPin = createResponse();
    await middleware(createRequest("/__tag-content/session?environment=local&tagId=ab12cd", { pin: "" }), emptyPin, vi.fn());
    expect(emptyPin.statusCode).toBe(400);
    expect(emptyPin.body).toContain("PIN muss 1 bis 20 Zeichen haben");
  });

  it("signiert den PIN-Bootstrap, cached die Session und reicht Dokument-Header inline durch", async () => {
    await withPinEnvironment(
      async (input, init) => {
        const url = String(input);
        const ranged = new Headers(init?.headers).get("range") === "bytes=0-3";
        if (url.endsWith("/api/test-admin/tags/ab12cd")) return Response.json(ROUTING_PIN);
        if (url.endsWith("/api/verify-pin")) {
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: {
              "content-type": "application/json",
              "set-cookie": "myqr24_tag_access=session-cookie; Path=/; HttpOnly; Secure",
            },
          });
        }
        if (url.endsWith("/api/v1/tags/ab12cd/items/7/media")) {
          return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
            status: ranged ? 206 : 200,
            headers: {
              "content-type": "application/octet-stream",
              "content-disposition": "attachment; filename=\"bericht.pdf\"",
              "accept-ranges": "bytes",
              ...(ranged ? { "content-range": "bytes 0-3/4" } : {}),
            },
          });
        }
        throw new Error(`Unerwartete URL: ${url}`);
      },
      async (fetchMock) => {
        const middleware = await getMiddleware();
        const sessionResponse = createResponse();
        await middleware(
          createRequest("/__tag-content/session?environment=staging&tagId=ab12cd", { pin: "1234" }),
          sessionResponse,
          vi.fn(),
        );
        expect(sessionResponse.statusCode).toBe(200);
        expect(JSON.parse(sessionResponse.body)).toMatchObject({ ok: true, mode: "pin" });
        // Der PIN verlässt den Dev-Server nicht.
        expect(sessionResponse.body).not.toContain("1234");

        const verifyCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/api/verify-pin"));
        const payload = JSON.parse(String((verifyCall?.[1] as RequestInit).body));
        expect(payload).toMatchObject({
          tagId: "ab12cd",
          pin: "1234",
          mode: "pin_required",
          accessVersion: 2,
          revision: 5,
        });
        expect(payload.sig).toMatch(/^[A-Za-z0-9_-]{43}$/u);

        const mediaRequest = createRequest("/__tag-content/media?environment=staging&tagId=ab12cd&contentId=7", {});
        mediaRequest.method = "GET";
        mediaRequest.headers = { host: "127.0.0.1:5180", range: "bytes=0-3" } as IncomingMessage["headers"];
        const mediaResponse = createResponse();
        await middleware(mediaRequest, mediaResponse, vi.fn());

        expect(mediaResponse.statusCode).toBe(206);
        expect(mediaResponse.headers["content-type"]).toBe("application/pdf");
        expect(mediaResponse.headers["content-disposition"]).toBe("inline; filename=\"bericht.pdf\"");
        expect(mediaResponse.headers["content-range"]).toBe("bytes 0-3/4");
        // Zweiter Zugriff nutzt die gecachte Session – kein zweites verify-pin.
        expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/verify-pin"))).toHaveLength(1);
      },
    );
  });
  it("meldet einen abgelehnten PIN als 401 ohne PIN-Echo", async () => {
    await withPinEnvironment(
      async (input) => {
        const url = String(input);
        if (url.endsWith("/api/test-admin/tags/ab12cd")) return Response.json(ROUTING_PIN);
        if (url.endsWith("/api/verify-pin")) return Response.json({ error: "invalid_pin" }, { status: 401 });
        throw new Error(`Unerwartete URL: ${url}`);
      },
      async () => {
        const middleware = await getMiddleware();
        const response = createResponse();
        await middleware(
          createRequest("/__tag-content/session?environment=staging&tagId=ab12cd", { pin: "9999" }),
          response,
          vi.fn(),
        );
        expect(response.statusCode).toBe(401);
        expect(JSON.parse(response.body)).toMatchObject({ reason: "pin_rejected" });
        expect(response.body).not.toContain("9999");
      },
    );
  });

  it("nennt in der Lese-Antwort die Medien-Lage, damit das Panel den PIN anbietet", async () => {
    await withPinEnvironment(
      async (input) => {
        const url = String(input);
        if (url.includes("/api/v1/tags/ab12cd/content?")) {
          return Response.json({ schema: "myqr24-tag-content-v2", tagId: "ab12cd", view: { vault: { blocks: [] } }, elements: [] });
        }
        if (url.endsWith("/api/test-admin/tags/ab12cd")) return Response.json(ROUTING_PIN);
        throw new Error(`Unerwartete URL: ${url}`);
      },
      async () => {
        const middleware = await getMiddleware();
        const response = createResponse();
        await middleware(createRequest("/__tag-content/view", { environment: "staging", tagId: "ab12cd" }), response, vi.fn());
        expect(response.statusCode).toBe(200);
        expect(JSON.parse(response.body).media).toEqual({ available: false, requiresPin: true, mode: "pin_required" });
      },
    );
  });

  it("erklärt das fehlende Bootstrap-Secret, statt still zu scheitern", async () => {
    const previousSecret = process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01;
    const previousApi = process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
    process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = "https://tag-api.example.test";
    delete process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01;
    try {
      const middleware = await getMiddleware();
      const response = createResponse();
      await middleware(
        createRequest("/__tag-content/session?environment=staging&tagId=ab12cd", { pin: "1234" }),
        response,
        vi.fn(),
      );
      expect(response.statusCode).toBe(503);
      expect(JSON.parse(response.body).reason).toBe("bootstrap_secret_missing");
    } finally {
      if (previousApi === undefined) delete process.env.MYQR_STAGING_TAG_APP_API_BASE_URL;
      else process.env.MYQR_STAGING_TAG_APP_API_BASE_URL = previousApi;
      if (previousSecret === undefined) delete process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01;
      else process.env.MYQR_STAGING_BOOTSTRAP_SECRET_S01 = previousSecret;
    }
  });
});
