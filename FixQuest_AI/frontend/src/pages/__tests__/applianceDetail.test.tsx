import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applianceFixture,
  errorResponse,
  jsonResponse,
  memberUser,
  renderApp,
} from "../../test/render";
import { tokenStore } from "../../lib/api/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubDetail(options: { notFound?: boolean; fail?: boolean; retireFails?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";

    if (url.pathname.endsWith("/v1/auth/me")) {
      return jsonResponse(memberUser);
    }

    if (url.pathname.endsWith("/v1/appliances/appliance-1")) {
      if (options.fail) {
        return errorResponse("Server error.", 500, "INTERNAL_ERROR");
      }
      if (options.notFound) {
        return errorResponse("Appliance not found.", 404, "NOT_FOUND");
      }
      if (method === "DELETE") {
        if (options.retireFails) {
          return errorResponse("Could not retire.", 500, "INTERNAL_ERROR");
        }
        return jsonResponse({ id: "appliance-1", status: "retired" });
      }
      if (method === "PUT") {
        return jsonResponse(applianceFixture());
      }
      return jsonResponse(applianceFixture());
    }

    if (url.pathname.endsWith("/v1/appliances/appliance-1/")) {
      return jsonResponse(applianceFixture());
    }

    return errorResponse("Not found.", 404, "NOT_FOUND");
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("appliance detail", () => {
  it("loads a single appliance with its full details", async () => {
    tokenStore.set("test-token");
    stubDetail();
    renderApp("/app/appliances/appliance-1");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Living Room AC" }),
    ).toBeInTheDocument();
    expect(screen.getByText("SN-DEMO-0001")).toBeInTheDocument();
    expect(screen.getByText("Living room")).toBeInTheDocument();
    expect(screen.getByText("Jun 15, 2025")).toBeInTheDocument();
    expect(screen.getAllByText("Example record").length).toBeGreaterThan(0);
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("retires an appliance after confirming the history effect", async () => {
    tokenStore.set("test-token");
    const fetchMock = stubDetail();
    const user = userEvent.setup();
    renderApp("/app/appliances/appliance-1");

    await screen.findByRole("heading", { level: 1, name: "Living Room AC" });
    await user.click(screen.getByRole("button", { name: "Retire" }));

    const dialog = screen.getByRole("dialog", { name: "Retire this appliance?" });
    expect(within(dialog).getByText(/soft delete/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Retire appliance" }));

    expect(await screen.findByText("Appliance retired")).toBeInTheDocument();
    expect(await screen.findByText("Archived")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE"),
    ).toBe(true);
  });

  it("shows a clear not-found state for an unavailable record", async () => {
    tokenStore.set("test-token");
    stubDetail({ notFound: true });
    renderApp("/app/appliances/missing");

    expect(await screen.findByText("Appliance not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View appliances" })).toBeInTheDocument();
  });

  it("shows a retryable load error", async () => {
    tokenStore.set("test-token");
    stubDetail({ fail: true });
    renderApp("/app/appliances/appliance-1");

    expect(await screen.findByText("Could not load appliance")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
