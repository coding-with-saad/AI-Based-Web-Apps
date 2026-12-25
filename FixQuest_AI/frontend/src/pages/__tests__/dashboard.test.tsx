import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardPage } from "../DashboardPage";
import type { DashboardSummary } from "../../lib/api/types";
import {
  applianceFixture,
  diagnosisFixture,
  errorResponse,
  jsonResponse,
  maintenanceFixture,
  renderWithProviders,
  warrantyFixture,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

function summaryFixture(
  overrides: Partial<DashboardSummary> = {},
): DashboardSummary {
  return {
    active_appliances: 0,
    archived_appliances: 0,
    pending_maintenance: 0,
    maintenance_due_soon: 0,
    maintenance_overdue: 0,
    warranties_total: 0,
    warranties_expiring_soon: 0,
    warranties_expired: 0,
    diagnoses_total: 0,
    unread_notifications: 0,
    recent_appliances: [],
    recent_maintenance: [],
    recent_diagnoses: [],
    expiring_warranties: [],
    ...overrides,
  };
}

function stubDashboard(summary: Partial<DashboardSummary> = {}, fail = false) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (fail) {
      return errorResponse("Server error.", 500, "INTERNAL_ERROR");
    }
    if (url.pathname.endsWith("/v1/dashboard/summary")) {
      return jsonResponse(summaryFixture(summary));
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
  it("loads a single summary endpoint and shows truthful counts", async () => {
    const fetchMock = stubDashboard({
      active_appliances: 3,
      archived_appliances: 2,
      recent_appliances: [
        applianceFixture(),
        applianceFixture({ id: "appliance-2", name: "Kitchen Fridge", category: "refrigerator" }),
      ],
      pending_maintenance: 4,
      maintenance_due_soon: 1,
      maintenance_overdue: 2,
      recent_maintenance: [
        maintenanceFixture(),
        maintenanceFixture({
          id: "maintenance-2",
          title: "Replace fridge filter",
          is_overdue: true,
          is_upcoming: false,
          days_until_due: -2,
        }),
      ],
      warranties_total: 5,
      warranties_expiring_soon: 2,
      warranties_expired: 1,
      expiring_warranties: [warrantyFixture()],
      diagnoses_total: 7,
      recent_diagnoses: [
        diagnosisFixture(),
        diagnosisFixture({ id: "diagnosis-2", input_summary: "Fridge is not cooling." }),
      ],
    });
    renderWithProviders(<DashboardPage />, "/app");

    expect(await screen.findByText("Living Room AC")).toBeInTheDocument();
    expect(screen.getByText("Kitchen Fridge")).toBeInTheDocument();

    statValue("Active appliances", 3);
    expect(screen.getByText("2 archived")).toBeInTheDocument();

    statValue("Upcoming maintenance", 1);
    expect(screen.getByText(/2 overdue.*4 pending/)).toBeInTheDocument();
    expect(screen.getByText("Clean the AC filter")).toBeInTheDocument();
    expect(screen.getByText("Replace fridge filter")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    statValue("Warranties tracked", 5);
    expect(screen.getByText("2 expiring within 30 days")).toBeInTheDocument();
    expect(screen.getByText("Example Warranty Co.")).toBeInTheDocument();

    statValue("Diagnoses recorded", 7);
    expect(
      screen.getByText("The unit blows warm air and makes a rattling sound."),
    ).toBeInTheDocument();
    expect(screen.getByText("Fridge is not cooling.")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "View all appliances" })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        String(input).includes("/v1/dashboard/summary"),
      ),
    ).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
    const fetchMock = stubDashboard({}, true);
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
