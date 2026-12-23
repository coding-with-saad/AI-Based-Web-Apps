import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, API_BASE_URL, api, tokenStore } from "../client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe("centralized API client", () => {
  it("builds query strings and sends JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ items: [], page: 1, page_size: 20, total: 0, total_pages: 0 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.get("/v1/appliances", {
      query: { page: 2, category: "refrigerator", empty: "" },
    });

    expect(result).toMatchObject({ total: 0 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${API_BASE_URL}/v1/appliances?page=2&category=refrigerator`,
    );
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
  });

  it("attaches the in-memory bearer token only when present", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: "user-1" }));
    vi.stubGlobal("fetch", fetchMock);
    tokenStore.set("example-token");

    await api.get("/v1/auth/me");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer example-token");
  });

  it("does not attach authorization to public requests", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ access_token: "token" }));
    vi.stubGlobal("fetch", fetchMock);
    tokenStore.set("example-token");

    await api.post("/v1/auth/login", { email: "a@example.com" }, { auth: false });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
  });

  it("returns undefined for 204 responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(api.delete("/v1/appliances/abc")).resolves.toBeUndefined();
  });

  it("maps error envelopes to ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid input.",
              details: [{ field: "name", message: "Required." }],
            },
            request_id: "req-example",
          },
          422,
        ),
      ),
    );

    try {
      await api.post("/v1/appliances", {});
      expect.unreachable("Expected request to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiError = error as ApiError;
      expect(apiError.status).toBe(422);
      expect(apiError.code).toBe("VALIDATION_ERROR");
      expect(apiError.message).toBe("Invalid input.");
      expect(apiError.details).toEqual([{ field: "name", message: "Required." }]);
      expect(apiError.requestId).toBe("req-example");
    }
  });

  it("wraps network failures in a safe ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed")));
    await expect(api.get("/v1/health")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
    });
  });

  it("maps aborted requests to a TIMEOUT error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          }),
      ),
    );

    await expect(api.get("/v1/health", { timeoutMs: 5 })).rejects.toMatchObject({
      code: "TIMEOUT",
      status: 0,
    });
  });

  it("rejects a successful but non-JSON response instead of returning text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<html>proxy</html>", { status: 200 })),
    );

    await expect(api.get("/v1/health")).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
      status: 200,
    });
  });

  it("uses a safe fallback for non-JSON error responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Bad gateway", { status: 502 })),
    );

    await expect(api.get("/v1/health")).rejects.toMatchObject({
      code: "REQUEST_FAILED",
      status: 502,
      message: "Request failed with status 502.",
    });
  });
});
