import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type { MaintenanceTask } from "../../lib/api/types";
import {
  applianceFixture,
  errorResponse,
  jsonResponse,
  maintenanceFixture,
  memberUser,
  pageOf,
  renderApp,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface MaintenanceApiOptions {
  tasks?: MaintenanceTask[];
  listError?: boolean;
  completeConflict?: boolean;
  deleteError?: boolean;
}

function stubMaintenanceApi(options: MaintenanceApiOptions = {}) {
  let tasks = (options.tasks ?? []).map((task) => ({ ...task }));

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

      if (path.endsWith("/v1/maintenance") && method === "GET") {
        if (options.listError) {
          return errorResponse("Server error.", 500, "INTERNAL_ERROR");
        }
        const status = url.searchParams.get("status");
        const applianceId = url.searchParams.get("appliance_id");
        const dueBefore = url.searchParams.get("due_before");
        const filtered = tasks
          .filter((task) => !status || task.status === status)
          .filter((task) => !applianceId || task.appliance_id === applianceId)
          .filter((task) => !dueBefore || task.due_date <= dueBefore)
          .sort((a, b) => a.due_date.localeCompare(b.due_date));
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

      if (path.endsWith("/v1/maintenance") && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Partial<MaintenanceTask>;
        const created: MaintenanceTask = maintenanceFixture({
          id: `task-${tasks.length + 1}`,
          title: body.title ?? "New task",
          description: body.description ?? null,
          category: body.category ?? null,
          due_date: body.due_date ?? "2026-06-20",
          recurrence: body.recurrence ?? "none",
          appliance_id: body.appliance_id ?? null,
          status: "pending",
          completed_at: null,
          is_overdue: false,
          is_upcoming: false,
          days_until_due: 0,
        });
        tasks = [created, ...tasks];
        return jsonResponse(created, 201);
      }

      const completeMatch = /\/v1\/maintenance\/([^/]+)\/complete$/.exec(path);
      if (completeMatch && method === "POST") {
        if (options.completeConflict) {
          return errorResponse(
            "Maintenance task is already completed.",
            409,
            "CONFLICT",
          );
        }
        const task = tasks.find((item) => item.id === completeMatch[1]);
        if (!task) {
          return errorResponse("Maintenance task not found.", 404, "NOT_FOUND");
        }
        task.status = "completed";
        task.completed_at = "2026-02-10T09:00:00Z";
        task.is_overdue = false;
        task.is_upcoming = false;
        return jsonResponse(task);
      }

      const taskMatch = /\/v1\/maintenance\/([^/]+)$/.exec(path);
      if (taskMatch && method === "DELETE") {
        if (options.deleteError) {
          return errorResponse(
            "Unable to delete maintenance task right now.",
            500,
            "INTERNAL_ERROR",
          );
        }
        const index = tasks.findIndex((item) => item.id === taskMatch[1]);
        if (index === -1) {
          return errorResponse("Maintenance task not found.", 404, "NOT_FOUND");
        }
        tasks = tasks.filter((item) => item.id !== taskMatch[1]);
        return new Response(null, { status: 204 });
      }
      if (taskMatch && method === "PUT") {
        const task = tasks.find((item) => item.id === taskMatch[1]);
        if (!task) {
          return errorResponse("Maintenance task not found.", 404, "NOT_FOUND");
        }
        const body = JSON.parse(String(init?.body)) as Partial<MaintenanceTask>;
        Object.assign(task, body, {
          completed_at:
            body.status === "completed"
              ? (task.completed_at ?? "2026-02-10T09:00:00Z")
              : body.status
                ? null
                : task.completed_at,
          updated_at: "2026-02-10T09:00:00Z",
        });
        return jsonResponse(task);
      }

      return errorResponse("Not found.", 404, "NOT_FOUND");
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("maintenance planner", () => {
  it("shows server due indicators, date-only due dates, and real summary counts", async () => {
    stubMaintenanceApi({
      tasks: [
        maintenanceFixture({
          id: "task-overdue",
          title: "Replace fridge filter",
          due_date: "2026-01-01",
          is_overdue: true,
          is_upcoming: false,
          days_until_due: -3,
        }),
        maintenanceFixture({
          id: "task-upcoming",
          title: "Clean the AC filter",
          due_date: "2026-02-05",
          is_overdue: false,
          is_upcoming: true,
          days_until_due: 1,
        }),
        maintenanceFixture({
          id: "task-completed",
          title: "Inspect washing machine hose",
          due_date: "2026-01-15",
          status: "completed",
          completed_at: "2026-01-15T10:00:00Z",
          is_overdue: false,
          is_upcoming: false,
          days_until_due: -1,
        }),
      ],
    });
    renderApp("/app/maintenance");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Maintenance" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Overdue by 3 days")).toBeInTheDocument();
    expect(screen.getByText("Due tomorrow")).toBeInTheDocument();
    expect(screen.getByText("Jan 1, 2026", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Feb 5, 2026", { exact: false })).toBeInTheDocument();
    expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
    expect(screen.getByText("Due within 7 days")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();
  });

  it("completes a task through the explicit complete endpoint", async () => {
    const fetchMock = stubMaintenanceApi({
      tasks: [
        maintenanceFixture({
          id: "task-open",
          title: "Clean the AC filter",
          due_date: "2026-06-20",
          is_overdue: false,
          is_upcoming: true,
          days_until_due: 3,
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/maintenance");

    await screen.findByText("Clean the AC filter");
    await user.click(
      screen.getByRole("button", { name: "Complete Clean the AC filter" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Mark this task complete?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Mark complete" }));

    expect(await screen.findByText("Task completed")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/maintenance/task-open/complete") &&
          init?.method === "POST",
      ),
    ).toBe(true);
  });

  it("edits a task and skips an occurrence", async () => {
    const fetchMock = stubMaintenanceApi({
      tasks: [
        maintenanceFixture({
          id: "task-open",
          title: "Clean the AC filter",
          due_date: "2026-06-20",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/maintenance");

    await screen.findByText("Clean the AC filter");
    await user.click(
      screen.getByRole("button", { name: "Edit Clean the AC filter" }),
    );
    const editDialog = screen.getByRole("dialog", {
      name: "Edit maintenance task",
    });
    const title = within(editDialog).getByLabelText(/task title/i);
    await user.clear(title);
    await user.type(title, "Deep clean the AC filter");
    await user.selectOptions(
      within(editDialog).getByLabelText(/repeats/i),
      "quarterly",
    );
    await user.click(
      within(editDialog).getByRole("button", { name: "Save changes" }),
    );

    expect(await screen.findByText("Task updated")).toBeInTheDocument();
    const updateCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/maintenance/task-open") &&
        init?.method === "PUT",
    );
    expect(updateCall).toBeDefined();
    expect(JSON.parse(String(updateCall?.[1]?.body))).toMatchObject({
      title: "Deep clean the AC filter",
      recurrence: "quarterly",
    });

    await screen.findByText("Deep clean the AC filter");
    await user.click(
      screen.getByRole("button", { name: "Skip Deep clean the AC filter" }),
    );
    const skipDialog = screen.getByRole("dialog", {
      name: "Skip this occurrence?",
    });
    await user.click(
      within(skipDialog).getByRole("button", { name: "Skip task" }),
    );

    expect(await screen.findByText("Task skipped")).toBeInTheDocument();
    const skipCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/maintenance/task-open") &&
        init?.method === "PUT" &&
        String(init?.body).includes('"skipped"'),
    );
    expect(skipCall).toBeDefined();
  });

  it("creates a task with a date-only due date and recurrence", async () => {
    const fetchMock = stubMaintenanceApi({ tasks: [] });
    const user = userEvent.setup();
    renderApp("/app/maintenance");

    expect(await screen.findByText("No maintenance tasks yet")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Add task" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Add maintenance task" });
    await user.type(within(dialog).getByLabelText(/task title/i), "Clean AC filter");
    await user.selectOptions(
      within(dialog).getByLabelText(/repeats/i),
      "semi_annual",
    );
    await user.click(within(dialog).getByRole("button", { name: "Add task" }));

    expect(await screen.findByText("Task added")).toBeInTheDocument();
    const createCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/maintenance") && init?.method === "POST",
    );
    expect(createCall).toBeDefined();
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
      title: "Clean AC filter",
      recurrence: "semi_annual",
      appliance_id: null,
    });
  });

  it("deletes a task after confirmation and refreshes the list", async () => {
    const fetchMock = stubMaintenanceApi({
      tasks: [
        maintenanceFixture({
          id: "task-open",
          title: "Clean the AC filter",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/maintenance");

    await screen.findByText("Clean the AC filter");
    await user.click(
      screen.getByRole("button", { name: "Delete Clean the AC filter" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this maintenance task?",
    });
    expect(within(dialog).getByText("Clean the AC filter")).toBeInTheDocument();
    const listCallsBefore = fetchMock.mock.calls.filter(
      ([input, init]) =>
        String(input).includes("/v1/maintenance?") &&
        (init?.method ?? "GET") === "GET",
    ).length;

    await user.click(within(dialog).getByRole("button", { name: "Delete task" }));

    expect(await screen.findByText("Task deleted")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/maintenance/task-open") &&
          init?.method === "DELETE",
      ),
    ).toBe(true);
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.filter(
          ([input, init]) =>
            String(input).includes("/v1/maintenance?") &&
            (init?.method ?? "GET") === "GET",
        ).length,
      ).toBeGreaterThan(listCallsBefore);
    });
    expect(await screen.findByText("No maintenance tasks yet")).toBeInTheDocument();
  });

  it("keeps the delete dialog open with an actionable error", async () => {
    stubMaintenanceApi({
      tasks: [
        maintenanceFixture({
          id: "task-open",
          title: "Clean the AC filter",
        }),
      ],
      deleteError: true,
    });
    const user = userEvent.setup();
    renderApp("/app/maintenance");

    await screen.findByText("Clean the AC filter");
    await user.click(
      screen.getByRole("button", { name: "Delete Clean the AC filter" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this maintenance task?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Delete task" }));

    expect(
      await within(dialog).findByText(
        "Unable to delete maintenance task right now.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Delete this maintenance task?" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Clean the AC filter").length,
    ).toBeGreaterThan(0);
  });

  it("shows an empty plot and a retryable load error", async () => {
    stubMaintenanceApi({ tasks: [] });
    const first = renderApp("/app/maintenance");
    expect(await screen.findByText("No maintenance tasks yet")).toBeInTheDocument();
    first.unmount();

    stubMaintenanceApi({ listError: true });
    renderApp("/app/maintenance");
    expect(
      await screen.findByText("Could not load maintenance tasks"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
