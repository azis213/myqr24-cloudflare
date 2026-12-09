import { afterEach, describe, expect, it, vi } from "vitest";
import app, { isApiPath, relocated } from "../workers/app-edge";

interface Recorded {
  url: string;
  cookie: string | null;
  host: string | null;
  body: string;
}

function makeEnv(calls: Recorded[]) {
  return {
    PAGES_ORIGIN: "https://pages.example.dev/",
    APP_API: {
      async fetch(request: Request) {
        calls.push({
          url: request.url,
          cookie: request.headers.get("cookie"),
          host: request.headers.get("host"),
          body: request.method === "GET" || request.method === "HEAD" ? "" : await request.text(),
        });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json", "set-cookie": "myqr24_tag_access=abc; Path=/api; HttpOnly" },
        });
      },
    },
  } as unknown as Parameters<typeof app.fetch>[1];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tag app edge facade", () => {
  it("routes /api to the application API on the same origin", async () => {
    const calls: Recorded[] = [];
    const response = await app.fetch(
      new Request("https://app-staging.myqr24.com/api/v1/tags/g3brcxowbb/content?elements=true", {
        headers: { cookie: "myqr24_tag_access=abc" },
      }),
      makeEnv(calls),
    );

    expect(calls[0].url).toBe("https://app-staging.myqr24.com/api/v1/tags/g3brcxowbb/content?elements=true");
    expect(calls[0].cookie).toBe("myqr24_tag_access=abc");
    expect(calls[0].host).toBeNull();
    expect(response.headers.get("set-cookie")).toContain("Path=/api");
    expect(await response.json()).toEqual({ ok: true });
  });

  it("forwards the PIN body unchanged", async () => {
    const calls: Recorded[] = [];
    await app.fetch(
      new Request("https://app-staging.myqr24.com/api/verify-pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagId: "g3brcxowbb", pin: "1234" }),
      }),
      makeEnv(calls),
    );

    expect(calls[0].body).toBe(JSON.stringify({ tagId: "g3brcxowbb", pin: "1234" }));
  });

  it("serves everything else from the Pages project", async () => {
    const calls: Recorded[] = [];
    const pages = vi.fn(async (request: Request) => {
      calls.push({ url: request.url, cookie: request.headers.get("cookie"), host: request.headers.get("host"), body: "" });
      return new Response("<div id=\"root\"></div>", { status: 200, headers: { "content-type": "text/html" } });
    });
    vi.stubGlobal("fetch", pages);

    const response = await app.fetch(
      new Request("https://app-staging.myqr24.com/tag/g3brcxowbb?mode=public&sig=abc", { headers: { host: "app-staging.myqr24.com" } }),
      makeEnv([]),
    );

    expect(calls[0].url).toBe("https://pages.example.dev/tag/g3brcxowbb?mode=public&sig=abc");
    expect(calls[0].host).toBeNull();
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("id=\"root\"");
  });

  it("answers the health probe without touching Pages", async () => {
    const pages = vi.fn();
    vi.stubGlobal("fetch", pages);
    const response = await app.fetch(new Request("https://app-staging.myqr24.com/healthz"), makeEnv([]));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", pages: "pages.example.dev" });
    expect(pages).not.toHaveBeenCalled();
  });

  it("classifies API paths and relocates requests", () => {
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/api/v1/tags")).toBe(true);
    expect(isApiPath("/apix")).toBe(false);
    expect(isApiPath("/")).toBe(false);

    const relocatedRequest = relocated(new Request("https://a.example/x", { headers: { host: "a.example" } }), "https://b.example/y");
    expect(relocatedRequest.url).toBe("https://b.example/y");
    expect(relocatedRequest.headers.get("host")).toBeNull();
  });
});