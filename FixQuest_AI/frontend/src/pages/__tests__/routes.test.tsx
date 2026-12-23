import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import { adminUser, jsonResponse, memberUser, renderApp } from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubCurrentUser(user = memberUser) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/me")) {
      return jsonResponse(user);
    }
    if (
      url.includes("/v1/appliances") ||
      url.includes("/v1/maintenance") ||
      url.includes("/v1/warranties") ||
      url.includes("/v1/diagnoses") ||
      url.includes("/v1/technicians")
    ) {
      return jsonResponse({
        items: [],
        page: 1,
        page_size: 20,
        total: 0,
        total_pages: 0,
      });
    }
    if (url.endsWith("/v1/admin/stats")) {
      return jsonResponse({
        users_total: 0,
        users_active: 0,
        admins_total: 1,
        admins_active: 1,
        appliances_total: 0,
        appliances_active: 0,
        diagnoses_total: 0,
        maintenance_tasks_total: 0,
        warranties_total: 0,
        technicians_total: 0,
        technicians_active: 0,
        technicians_demo: 0,
        feedback_total: 0,
        feedback_pending: 0,
        feedback_approved: 0,
        feedback_rejected: 0,
        audit_logs_total: 0,
      });
    }
    return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found." } }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("route guards", () => {
  it("renders the public landing page without authentication", async () => {
    renderApp("/");
    expect(
      await screen.findByRole("heading", { level: 1, name: /calmer way to care/i }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitors from protected routes to login", async () => {
    renderApp("/app");
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
  });

  it("renders the dashboard within the app shell for a member", async () => {
    stubCurrentUser();
    renderApp("/app");
    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
  });

  it("renders the technician directory for authenticated users", async () => {
    stubCurrentUser();
    renderApp("/app/technicians");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Technicians" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No published directory entries yet"),
    ).toBeInTheDocument();
  });

  it("shows forbidden for a member visiting the admin route", async () => {
    stubCurrentUser();
    renderApp("/app/admin");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Administrator access required",
      }),
    ).toBeInTheDocument();
  });

  it("allows an admin to open the admin route", async () => {
    stubCurrentUser(adminUser);
    renderApp("/app/admin");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Admin" }),
    ).toBeInTheDocument();
  });

  it("renders the not-found page for unknown routes", async () => {
    renderApp("/missing-page");
    expect(
      await screen.findByRole("heading", { level: 1, name: /wandered off/i }),
    ).toBeInTheDocument();
  });
});
