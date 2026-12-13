import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type { Technician } from "../../lib/api/types";
import {
  errorResponse,
  jsonResponse,
  memberUser,
  pageOf,
  renderApp,
  technicianFixture,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface DirectoryOptions {
  technicians?: Technician[];
  listError?: boolean;
}

function stubDirectoryApi(options: DirectoryOptions = {}) {
  const technicians = options.technicians ?? [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/v1/auth/me")) {
      return jsonResponse(memberUser);
    }
    if (url.pathname.endsWith("/v1/technicians")) {
      if (options.listError) {
        return errorResponse("Directory service unavailable.", 500, "INTERNAL_ERROR");
      }
      const category = url.searchParams.get("category");
      const area = url.searchParams.get("service_area")?.toLowerCase();
      const filtered = technicians
        .filter((technician) => technician.is_active)
        .filter(
          (technician) =>
            !category || technician.service_categories.includes(category as never),
        )
        .filter(
          (technician) =>
            !area || technician.service_area.toLowerCase().includes(area),
        );
      return jsonResponse(
        pageOf(filtered, {
          page_size: Number(url.searchParams.get("page_size") ?? "9"),
        }),
      );
    }
    return errorResponse("Not found.", 404, "NOT_FOUND");
  });
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("technician directory", () => {
  it("shows published entries with data-backed verification and contact links", async () => {
    stubDirectoryApi({
      technicians: [
        technicianFixture({
          id: "technician-verified",
          name: "Verified Repairs",
          verification_status: "verified",
          verified_at: "2026-02-01T09:00:00Z",
        }),
        technicianFixture({
          id: "technician-demo",
          name: "Demo AirCare Collective (Fictional)",
          service_categories: ["air_conditioner"],
          contact_phone: null,
          verification_status: "unverified",
          is_demo: true,
          demo_notice:
            "Fictional demo listing. Not a real provider; no certification, availability, or pricing is claimed.",
        }),
      ],
    });
    renderApp("/app/technicians");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Technicians" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Verified Repairs" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Verified listing")).toBeInTheDocument();
    expect(
      screen.getByText(/verification recorded by an administrator/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Fictional demo listing")).toBeInTheDocument();
    expect(
      screen.getByText(/Fictional demo listing. Not a real provider/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /call verified repairs/i })).toHaveAttribute(
      "href",
      "tel:+15550100",
    );
    expect(
      screen.getByRole("link", { name: /email verified repairs/i }),
    ).toHaveAttribute("href", "mailto:contact@example.com");
    expect(
      screen.getByText(/FixQuest does not take bookings/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/book now/i)).not.toBeInTheDocument();
  });

  it("filters by service category and area through bounded API queries", async () => {
    const fetchMock = stubDirectoryApi({
      technicians: [
        technicianFixture({
          id: "technician-ac",
          name: "AC Specialists",
          service_categories: ["air_conditioner"],
          service_area: "Northside",
        }),
        technicianFixture({
          id: "technician-fridge",
          name: "Fridge Specialists",
          service_categories: ["refrigerator"],
          service_area: "Southside",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/technicians");

    await screen.findByRole("heading", { level: 2, name: "AC Specialists" });
    await user.selectOptions(screen.getByLabelText(/service category/i), "air_conditioner");
    await user.type(screen.getByLabelText(/service area/i), "North");
    await user.click(screen.getByRole("button", { name: "Search directory" }));

    await waitFor(() => {
      const filteredCall = fetchMock.mock.calls.find(([input]) => {
        const url = new URL(String(input));
        return (
          url.pathname.endsWith("/v1/technicians") &&
          url.searchParams.get("category") === "air_conditioner" &&
          url.searchParams.get("service_area") === "North"
        );
      });
      expect(filteredCall).toBeDefined();
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "AC Specialists" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Fridge Specialists" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Filtered by Air conditioner/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Fridge Specialists" }),
    ).toBeInTheDocument();
  });

  it("shows a retryable error when the directory API fails", async () => {
    stubDirectoryApi({ listError: true });
    renderApp("/app/technicians");

    expect(await screen.findByText("Directory unavailable")).toBeInTheDocument();
    expect(screen.getByText("Directory service unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
