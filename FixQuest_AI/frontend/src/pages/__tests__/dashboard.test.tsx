import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardPage } from "../DashboardPage";
import {
  applianceFixture,
  diagnosisFixture,
  errorResponse,
  jsonResponse,
  maintenanceFixture,
  pageOf,
  renderWithProviders,
  warrantyFixture,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface DashboardMockOptions {
  active?: ReturnType<typeof applianceFixture>[];
  activeTotal?: number;
  retiredTotal?: number;
  pending?: ReturnType<typeof maintenanceFixture>[];
  pendingTotal?: number;
  dueSoonTotal?: number;
  overdueTotal?: number;
  warrantyTotal?: number;
  expiringWithinTotal?: number;
  expiredTotal?: number;
  expiring?: ReturnType<typeof warrantyFixture>[];
  diagnoses?: ReturnType<typeof diagnosisFixture>[];
  diagnosisTotal?: number;
  fail?: boolean;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function stubDashboard(options: DashboardMockOptions = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const pageSize = Number(url.searchParams.get("page_size") ?? "20");

    if (options.fail) {
      return errorResponse("Server error.", 500, "INTERNAL_ERROR");
    }

    if (url.pathname.endsWith("/v1/appliances")) {
      const status = url.searchParams.get("status") ?? "active";
      if (status === "retired") {
        return jsonResponse(
          pageOf([], { page_size: pageSize, total: options.retiredTotal ?? 0 }),
        );
      }
      const items = options.active ?? [];
      return jsonResponse(
        pageOf(items, {
          page_size: pageSize,
          total: options.activeTotal ?? items.length,
        }),
      );
    }

    if (url.pathname.endsWith("/v1/maintenance")) {
      const dueBefore = url.searchParams.get("due_before");
      if (dueBefore) {
        const total =
          dueBefore < todayUtc()
            ? (options.overdueTotal ?? 0)
            : (options.dueSoonTotal ?? 0);
        return jsonResponse(pageOf([], { page_size: pageSize, total }));
      }
      const items = options.pending ?? [];
      return jsonResponse(
        pageOf(items, {
          page_size: pageSize,
          total: options.pendingTotal ?? items.length,
        }),
      );
    }

    if (url.pathname.endsWith("/v1/warranties")) {
      const expiringBefore = url.searchParams.get("expiring_before");
      if (expiringBefore) {
        if (expiringBefore < todayUtc()) {
          return jsonResponse(
            pageOf([], {
              page_size: pageSize,
              total: options.expiredTotal ?? 0,
            }),
          );
        }
        const items = options.expiring ?? [];
        return jsonResponse(
          pageOf(items, {
            page_size: pageSize,
            total: options.expiringWithinTotal ?? items.length,
          }),
        );
      }
      return jsonResponse(
        pageOf([], {
          page_size: pageSize,
          total: options.warrantyTotal ?? 0,
        }),
      );
    }

    if (url.pathname.endsWith("/v1/diagnoses")) {
      const items = options.diagnoses ?? [];
      return jsonResponse(
        pageOf(items, {
          page_size: pageSize,
          total: options.diagnosisTotal ?? items.length,
        }),
      );
    }

    return errorResponse("Not found.", 404, "NOT_FOUND");
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function statValue(label: string, value: string | number) {
  const wrapper = screen.getByText(label).closest("div");
  expect(wrapper).not.toBeNull();
  expect(within(wrapper as HTMLElement).getByText(String(value))).toBeInTheDocument();
}

describe("dashboard", () => {
  it("shows truthful counts from every connected module", async () => {
    stubDashboard({
      active: [
        applianceFixture(),
        applianceFixture({ id: "appliance-2", name: "Kitchen Fridge", category: "refrigerator" }),
      ],
      activeTotal: 3,
      retiredTotal: 2,
      pending: [
        maintenanceFixture(),
        maintenanceFixture({
          id: "maintenance-2",
          title: "Replace fridge filter",
          is_overdue: true,
          is_upcoming: false,
          days_until_due: -2,
        }),
      ],
      pendingTotal: 4,
      dueSoonTotal: 3,
      overdueTotal: 2,
      warrantyTotal: 5,
      expiringWithinTotal: 3,
      expiredTotal: 1,
      expiring: [warrantyFixture()],
      diagnoses: [
        diagnosisFixture(),
        diagnosisFixture({ id: "diagnosis-2", input_summary: "Fridge is not cooling." }),
      ],
      diagnosisTotal: 7,
    });
    renderWithProviders(<DashboardPage />, "/app");

    expect(await screen.findByText("Living Room AC")).toBeInTheDocument();
    expect(screen.getByText("Kitchen Fridge")).toBeInTheDocument();

    // Active 3, archived 2.
    statValue("Active appliances", 3);
    expect(screen.getByText("2 archived")).toBeInTheDocument();

    // dueSoonTotal 3 - overdueTotal 2 = 1 upcoming; 2 overdue, 4 pending.
    statValue("Upcoming maintenance", 1);
    expect(screen.getByText("2 overdue · 4 pending")).toBeInTheDocument();
    expect(screen.getByText("Clean the AC filter")).toBeInTheDocument();
    expect(screen.getByText("Replace fridge filter")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    // 5 warranties total, 3 expiring within 30 days - 1 already expired = 2.
    statValue("Warranties tracked", 5);
    expect(screen.getByText("2 expiring within 30 days")).toBeInTheDocument();
    expect(screen.getByText("Example Warranty Co.")).toBeInTheDocument();

    // 7 diagnoses recorded, two most recent listed.
    statValue("Diagnoses recorded", 7);
    expect(
      screen.getByText("The unit blows warm air and makes a rattling sound."),
    ).toBeInTheDocument();
    expect(screen.getByText("Fridge is not cooling.")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "View all appliances" })).toBeInTheDocument();
  });

  it("shows a first-run empty state when there is no data yet", async () => {
    stubDashboard();
    renderWithProviders(<DashboardPage />, "/app");

    expect(await screen.findByText("Set up your home care workspace")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Add your first appliance" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your home care areas")).not.toBeInTheDocument();
  });

  it("shows a retryable error without inventing zero counts", async () => {
    const fetchMock = stubDashboard({ fail: true });
    const user = userEvent.setup();
    renderWithProviders(<DashboardPage />, "/app");

    expect(await screen.findByText("Summary unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("Set up your home care workspace")).not.toBeInTheDocument();

    const callsBefore = fetchMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });
});
