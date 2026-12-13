import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppliancesPage } from "../AppliancesPage";
import {
  applianceFixture,
  errorResponse,
  jsonResponse,
  pageOf,
  renderWithProviders,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface MockOptions {
  active?: ReturnType<typeof applianceFixture>[];
  retired?: ReturnType<typeof applianceFixture>[];
  listError?: boolean;
}

function listUrl(input: RequestInfo | URL): URL {
  return new URL(String(input));
}

function stubApplianceApi(options: MockOptions = {}) {
  let active = [...(options.active ?? [])];
  let retired = [...(options.retired ?? [])];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = listUrl(input);
    const method = init?.method ?? "GET";

    if (url.pathname.endsWith("/v1/appliances") && method === "GET") {
      if (options.listError) {
        return errorResponse("Server error.", 500, "INTERNAL_ERROR");
      }
      const status = url.searchParams.get("status") ?? "active";
      const page = Number(url.searchParams.get("page") ?? "1");
      const pageSize = Number(url.searchParams.get("page_size") ?? "20");
      return jsonResponse(
        pageOf(status === "retired" ? retired : active, {
          page,
          page_size: pageSize,
          total: (status === "retired" ? retired : active).length,
        }),
      );
    }

    if (url.pathname.endsWith("/v1/appliances") && method === "POST") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const created = applianceFixture({
        ...body,
        id: "appliance-new",
        status: "active",
        created_at: "2026-02-01T00:00:00Z",
        updated_at: "2026-02-01T00:00:00Z",
      } as Partial<ReturnType<typeof applianceFixture>>);
      active = [created, ...active];
      return jsonResponse(created, 201);
    }

    const match = /\/v1\/appliances\/([^/]+)$/.exec(url.pathname);
    if (match && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const id = match[1];
      const index = active.findIndex((item) => item.id === id);
      if (index >= 0) {
        active[index] = { ...active[index], ...body } as ReturnType<typeof applianceFixture>;
        return jsonResponse(active[index]);
      }
      const retiredIndex = retired.findIndex((item) => item.id === id);
      if (retiredIndex >= 0) {
        retired[retiredIndex] = {
          ...retired[retiredIndex],
          ...body,
        } as ReturnType<typeof applianceFixture>;
        return jsonResponse(retired[retiredIndex]);
      }
      return errorResponse("Appliance not found.", 404, "NOT_FOUND");
    }

    if (match && method === "DELETE") {
      const id = match[1];
      active = active.filter((item) => item.id !== id);
      return jsonResponse({ id, status: "retired" });
    }

    return errorResponse("Not found.", 404, "NOT_FOUND");
  });

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("appliances page", () => {
  it("loads and renders active appliance records", async () => {
    stubApplianceApi({ active: [applianceFixture()] });
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    expect(await screen.findByText("Living Room AC")).toBeInTheDocument();
    expect(screen.getByText("1 active appliance")).toBeInTheDocument();
    expect(screen.getByText("ExampleBrand · EX-1200")).toBeInTheDocument();
    expect(screen.getByText("Living room")).toBeInTheDocument();
    expect(screen.getByText("Purchased Jun 15, 2025")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /details/i })).toHaveAttribute(
      "href",
      "/app/appliances/appliance-1",
    );
  });

  it("shows the empty state and opens the create dialog", async () => {
    stubApplianceApi();
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    expect(await screen.findByText("No appliances yet")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Add appliance" })[0]);

    const dialog = screen.getByRole("dialog", { name: "Add appliance" });
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^category/i)).toBeInTheDocument();
  });

  it("validates required create fields before calling the API", async () => {
    const fetchMock = stubApplianceApi();
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    await screen.findByText("No appliances yet");
    await user.click(screen.getAllByRole("button", { name: "Add appliance" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Add appliance" });
    await user.click(within(dialog).getByRole("button", { name: "Add appliance" }));

    expect(await within(dialog).findByText("Enter an appliance name.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose a category.")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });

  it("creates an appliance and refreshes the list", async () => {
    stubApplianceApi();
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    await screen.findByText("No appliances yet");
    await user.click(screen.getAllByRole("button", { name: "Add appliance" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Add appliance" });

    await user.type(within(dialog).getByLabelText(/^name/i), "Kitchen Fridge");
    await user.selectOptions(within(dialog).getByLabelText(/^category/i), "refrigerator");
    await user.type(within(dialog).getByLabelText(/^brand/i), "CoolBrand");
    await user.click(within(dialog).getByRole("button", { name: "Add appliance" }));

    expect(await screen.findByText("Kitchen Fridge")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Add appliance" })).not.toBeInTheDocument();
  });

  it("edits an existing appliance", async () => {
    stubApplianceApi({ active: [applianceFixture()] });
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    await screen.findByText("Living Room AC");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit appliance" });

    const name = within(dialog).getByLabelText(/^name/i);
    await user.clear(name);
    await user.type(name, "Bedroom AC");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Bedroom AC")).toBeInTheDocument();
  });

  it("retires an appliance after confirmation", async () => {
    stubApplianceApi({ active: [applianceFixture()] });
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    await screen.findByText("Living Room AC");
    await user.click(screen.getByRole("button", { name: "Retire" }));
    const dialog = screen.getByRole("dialog", { name: "Retire this appliance?" });
    expect(within(dialog).getByText(/soft delete/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Retire appliance" }));

    expect(await screen.findByText("Appliance retired")).toBeInTheDocument();
    expect(await screen.findByText("No appliances yet")).toBeInTheDocument();
  });

  it("shows an error state and can retry", async () => {
    const fetchMock = stubApplianceApi({ listError: true });
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    expect(await screen.findByText("Could not load appliances")).toBeInTheDocument();
    const callsBefore = fetchMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });

  it("sends the search term to the API", async () => {
    const fetchMock = stubApplianceApi({ active: [applianceFixture()] });
    const user = userEvent.setup();
    renderWithProviders(<AppliancesPage />, "/app/appliances");

    await screen.findByText("Living Room AC");
    await user.type(screen.getByLabelText(/search by name, brand, or model/i), "fridge");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      const hasSearch = fetchMock.mock.calls.some(([input]) =>
        listUrl(input).searchParams.get("search") === "fridge",
      );
      expect(hasSearch).toBe(true);
    });
  });
});
