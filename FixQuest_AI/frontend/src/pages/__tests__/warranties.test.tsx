import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type { Warranty } from "../../lib/api/types";
import {
  applianceFixture,
  errorResponse,
  jsonResponse,
  memberUser,
  pageOf,
  renderApp,
  warrantyFixture,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface WarrantyApiOptions {
  warranties?: Warranty[];
  detail?: Warranty;
  listError?: boolean;
  detailError?: boolean;
  deleteError?: boolean;
}

function stubWarrantyApi(options: WarrantyApiOptions = {}) {
  let warranties = (options.warranties ?? []).map((warranty) => ({
    ...warranty,
  }));

  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const path = url.pathname;

      if (path.endsWith("/v1/auth/me")) {
        return jsonResponse(memberUser);
      }

      if (path.endsWith("/v1/appliances") && method === "GET") {
        return jsonResponse(
          pageOf([applianceFixture()], {
            page_size: Number(url.searchParams.get("page_size") ?? "20"),
          }),
        );
      }

      if (path.endsWith("/v1/warranties") && method === "GET") {
        if (options.listError) {
          return errorResponse("Server error.", 500, "INTERNAL_ERROR");
        }
        const applianceId = url.searchParams.get("appliance_id");
        const expiringBefore = url.searchParams.get("expiring_before");
        const filtered = warranties
          .filter(
            (warranty) =>
              !applianceId || warranty.appliance_id === applianceId,
          )
          .filter(
            (warranty) =>
              !expiringBefore || warranty.expires_on <= expiringBefore,
          )
          .sort((a, b) => a.expires_on.localeCompare(b.expires_on));
        const pageSize = Number(url.searchParams.get("page_size") ?? "10");
        const page = Number(url.searchParams.get("page") ?? "1");
        return jsonResponse(
          pageOf(filtered.slice((page - 1) * pageSize, page * pageSize), {
            page,
            page_size: pageSize,
            total: filtered.length,
          }),
        );
      }

      if (path.endsWith("/v1/warranties") && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Partial<Warranty>;
        const created = warrantyFixture({
          id: `warranty-${warranties.length + 1}`,
          provider_name: body.provider_name ?? "New provider",
          policy_number: body.policy_number ?? null,
          coverage_summary: body.coverage_summary ?? null,
          starts_on: body.starts_on ?? "2026-01-01",
          expires_on: body.expires_on ?? "2027-01-01",
          appliance_id: body.appliance_id ?? null,
          status: "active",
          days_until_expiry: 387,
          document: null,
        });
        warranties = [created, ...warranties];
        return jsonResponse(created, 201);
      }

      const detailMatch = /\/v1\/warranties\/([^/]+)$/.exec(path);
      if (detailMatch) {
        const warranty =
          warranties.find((item) => item.id === detailMatch[1]) ??
          options.detail;
        if (method === "PUT") {
          if (!warranty) {
            return errorResponse("Warranty not found.", 404, "NOT_FOUND");
          }
          const body = JSON.parse(String(init?.body)) as Partial<Warranty>;
          Object.assign(warranty, body, {
            updated_at: "2026-02-10T09:00:00Z",
          });
          return jsonResponse(warranty);
        }
        if (method === "DELETE") {
          if (options.deleteError) {
            return errorResponse(
              "Unable to delete this warranty right now.",
              500,
              "INTERNAL_ERROR",
            );
          }
          if (!warranty) {
            return errorResponse("Warranty not found.", 404, "NOT_FOUND");
          }
          warranties = warranties.filter((item) => item.id !== warranty.id);
          return new Response(null, { status: 204 });
        }
        if (method === "GET") {
          if (options.detailError || !warranty) {
            return errorResponse("Warranty not found.", 404, "NOT_FOUND");
          }
          return jsonResponse(warranty);
        }
      }

      return errorResponse("Not found.", 404, "NOT_FOUND");
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("warranty tracking", () => {
  it("shows server-derived status badges and date-only coverage dates", async () => {
    stubWarrantyApi({
      warranties: [
        warrantyFixture({
          id: "warranty-active",
          provider_name: "Active Cover",
          status: "active",
          starts_on: "2025-06-15",
          expires_on: "2027-06-15",
          days_until_expiry: 120,
        }),
        warrantyFixture({
          id: "warranty-soon",
          provider_name: "Soon Cover",
          status: "expiring_soon",
          starts_on: "2025-06-15",
          expires_on: "2026-06-15",
          days_until_expiry: 20,
        }),
        warrantyFixture({
          id: "warranty-expired",
          provider_name: "Old Cover",
          status: "expired",
          starts_on: "2024-01-01",
          expires_on: "2025-01-01",
          days_until_expiry: -5,
        }),
        warrantyFixture({
          id: "warranty-future",
          provider_name: "Future Cover",
          status: "not_started",
          starts_on: "2027-01-01",
          expires_on: "2028-01-01",
          days_until_expiry: 20,
        }),
      ],
    });
    renderApp("/app/warranties");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Warranties" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Active Cover")).toBeInTheDocument();
    expect(screen.getAllByText("Expiring soon")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Expired")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Not started")[0]).toBeInTheDocument();
    expect(screen.getByText(/Expires in 20 days/)).toBeInTheDocument();
    expect(screen.getByText(/Expired 5 days ago/)).toBeInTheDocument();
    expect(screen.getByText(/Jun 15, 2026/)).toBeInTheDocument();
  });

  it("loads a warranty detail with policy, document metadata, and editable fields", async () => {
    const fetchMock = stubWarrantyApi({
      warranties: [
        warrantyFixture({
          id: "warranty-1",
          provider_name: "Example Warranty Co.",
          policy_number: "POL-1001",
          coverage_summary: "Parts and labour.",
          document: {
            file_name: "policy.pdf",
            content_type: "application/pdf",
            size_bytes: 2048,
          },
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/warranties/warranty-1");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Example Warranty Co.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("POL-1001")).toBeInTheDocument();
    expect(screen.getByText("policy.pdf")).toBeInTheDocument();
    expect(screen.getByText(/Uploads and downloads are not available/i)).toBeInTheDocument();
    expect(screen.getByText(/Jun 15, 2025/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit warranty" });
    const provider = within(dialog).getByLabelText(/provider/i);
    await user.clear(provider);
    await user.type(provider, "Updated Warranty Co.");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(await screen.findByText("Warranty updated")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Updated Warranty Co.",
      }),
    ).toBeInTheDocument();
    const updateCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/warranties/warranty-1") &&
        init?.method === "PUT",
    );
    expect(updateCall).toBeDefined();
    expect(JSON.parse(String(updateCall?.[1]?.body))).toMatchObject({
      provider_name: "Updated Warranty Co.",
      starts_on: "2025-06-15",
      expires_on: "2026-06-15",
    });
  });

  it("validates coverage dates and creates a warranty", async () => {
    const fetchMock = stubWarrantyApi({ warranties: [] });
    const user = userEvent.setup();
    renderApp("/app/warranties");

    expect(await screen.findByText("No warranties yet")).toBeInTheDocument();
    await user.click(
      screen.getAllByRole("button", { name: "Add warranty" })[0],
    );
    const dialog = screen.getByRole("dialog", { name: "Add warranty" });

    await user.click(
      within(dialog).getByRole("button", { name: "Add warranty" }),
    );
    expect(
      await within(dialog).findByText("Enter the warranty provider."),
    ).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/provider/i), "New Cover Co.");
    const starts = within(dialog).getByLabelText(/coverage starts/i);
    const expires = within(dialog).getByLabelText(/coverage ends/i);
    fireEvent.change(starts, { target: { value: "2026-06-01" } });
    fireEvent.change(expires, { target: { value: "2026-05-01" } });
    await user.click(
      within(dialog).getByRole("button", { name: "Add warranty" }),
    );
    expect(
      await within(dialog).findByText(
        "End date must be on or after the start date.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(expires, { target: { value: "2027-06-01" } });
    await user.click(
      within(dialog).getByRole("button", { name: "Add warranty" }),
    );

    expect(await screen.findByText("Warranty added")).toBeInTheDocument();
    const createCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/warranties") && init?.method === "POST",
    );
    expect(createCall).toBeDefined();
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
      provider_name: "New Cover Co.",
      starts_on: "2026-06-01",
      expires_on: "2027-06-01",
      appliance_id: null,
    });
  });

  it("shows an empty state and a retryable list error", async () => {
    stubWarrantyApi({ warranties: [] });
    const first = renderApp("/app/warranties");
    expect(await screen.findByText("No warranties yet")).toBeInTheDocument();
    first.unmount();

    stubWarrantyApi({ listError: true });
    renderApp("/app/warranties");
    expect(
      await screen.findByText("Could not load warranties"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("deletes a warranty from the list after confirmation", async () => {
    const fetchMock = stubWarrantyApi({
      warranties: [
        warrantyFixture({
          id: "warranty-1",
          provider_name: "Example Warranty Co.",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/warranties");

    await screen.findByText("Example Warranty Co.");
    await user.click(
      screen.getByRole("button", { name: "Delete Example Warranty Co." }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete this warranty?" });
    expect(
      within(dialog).getByText("Example Warranty Co."),
    ).toBeInTheDocument();
    const listCallsBefore = fetchMock.mock.calls.filter(
      ([input, init]) =>
        String(input).includes("/v1/warranties?") &&
        (init?.method ?? "GET") === "GET",
    ).length;
    await user.click(
      within(dialog).getByRole("button", { name: "Delete warranty" }),
    );

    expect(await screen.findByText("Warranty deleted")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/warranties/warranty-1") &&
          init?.method === "DELETE",
      ),
    ).toBe(true);
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.filter(
          ([input, init]) =>
            String(input).includes("/v1/warranties?") &&
            (init?.method ?? "GET") === "GET",
        ).length,
      ).toBeGreaterThan(listCallsBefore);
    });
    expect(await screen.findByText("No warranties yet")).toBeInTheDocument();
  });

  it("keeps the warranty delete dialog open when deletion fails", async () => {
    stubWarrantyApi({
      warranties: [
        warrantyFixture({
          id: "warranty-1",
          provider_name: "Example Warranty Co.",
        }),
      ],
      deleteError: true,
    });
    const user = userEvent.setup();
    renderApp("/app/warranties");

    await screen.findByText("Example Warranty Co.");
    await user.click(
      screen.getByRole("button", { name: "Delete Example Warranty Co." }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete this warranty?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete warranty" }),
    );

    expect(
      await within(dialog).findByText(
        "Unable to delete this warranty right now.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Example Warranty Co.").length,
    ).toBeGreaterThan(0);
  });

  it("deletes a warranty from its detail page and navigates back to the list", async () => {
    const fetchMock = stubWarrantyApi({
      warranties: [
        warrantyFixture({
          id: "warranty-1",
          provider_name: "Example Warranty Co.",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/warranties/warranty-1");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Example Warranty Co.",
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this warranty?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete warranty" }),
    );

    expect(await screen.findByText("Warranty deleted")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/warranties/warranty-1") &&
          init?.method === "DELETE",
      ),
    ).toBe(true);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Warranties" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("No warranties yet")).toBeInTheDocument();
  });

  it("shows a not-found state for an unavailable warranty", async () => {
    stubWarrantyApi({ detailError: true });
    renderApp("/app/warranties/missing");

    expect(await screen.findByText("Warranty not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View warranties" }),
    ).toBeInTheDocument();
  });
});
