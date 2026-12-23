/**
 * Centralized, typed HTTP client.
 *
 * Only public configuration belongs in the client bundle. The backend base URL
 * comes from `VITE_API_BASE_URL`; secrets must stay server-side.
 */

import type { ApiErrorBody, ErrorDetail } from "./types";

const DEFAULT_BASE_URL = "http://127.0.0.1:8000/api";
const DEFAULT_TIMEOUT_MS = 20_000;

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? DEFAULT_BASE_URL
).replace(/\/+$/, "");

let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** In-memory access token store. Never persisted to localStorage. */
export const tokenStore = {
  get: (): string | null => accessToken,
  set: (token: string): void => {
    accessToken = token;
  },
  clear: (): void => {
    accessToken = null;
  },
};

/**
 * Register a single global handler for authenticated 401 responses. The auth
 * provider uses this to clear local session state consistently.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];
  readonly requestId?: string;

  constructor(options: {
    message: string;
    status: number;
    code?: string;
    details?: ErrorDetail[];
    requestId?: string;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code ?? "REQUEST_FAILED";
    this.details = options.details ?? [];
    this.requestId = options.requestId;
  }
}

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions extends Omit<RequestInit, "body" | "method"> {
  body?: unknown;
  query?: object;
  auth?: boolean;
  timeoutMs?: number;
  /** Skip the global 401 handler (used by login/register). */
  suppressUnauthorizedHandler?: boolean;
}

function buildUrl(path: string, query?: object): string {
  const url = new URL(
    `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`,
  );
  if (query) {
    for (const [key, value] of Object.entries(query) as Array<
      [string, QueryValue]
    >) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function request<T>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    body,
    query,
    auth = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    suppressUnauthorizedHandler = false,
    ...init
  } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  if (init.signal) {
    if (init.signal.aborted) {
      controller.abort();
    } else {
      init.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (auth && accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  try {
    const response = await fetch(buildUrl(path, query), {
      ...init,
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        if (response.ok) {
          // A successful API call must return JSON. Treating an HTML error
          // page or proxy message as data would hide a real failure.
          throw new ApiError({
            status: response.status,
            code: "INVALID_RESPONSE",
            message:
              "The FixQuest AI service returned an unexpected response. Please try again.",
          });
        }
        parsed = text;
      }
    }

    if (!response.ok) {
      if (
        response.status === 401 &&
        auth &&
        !suppressUnauthorizedHandler
      ) {
        unauthorizedHandler?.();
      }
      const errorBody = parsed as ApiErrorBody | undefined;
      throw new ApiError({
        status: response.status,
        code: errorBody?.error?.code,
        message:
          errorBody?.error?.message ??
          `Request failed with status ${response.status}.`,
        details: errorBody?.error?.details,
        requestId: errorBody?.request_id,
      });
    }

    return parsed as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError({
        status: 0,
        code: "TIMEOUT",
        message: "The request took too long. Please try again.",
      });
    }
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message:
        "Could not reach the FixQuest AI service. Check your connection and try again.",
    });
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: <T>(path: string, options?: Omit<RequestOptions, "body">) =>
    request<T>("GET", path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("POST", path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PUT", path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PATCH", path, { ...options, body }),
  delete: <T = void>(path: string, options?: RequestOptions) =>
    request<T>("DELETE", path, options),
};
