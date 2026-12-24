import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type { AppNotification } from "../../lib/api/types";
import {
  errorResponse,
  jsonResponse,
  memberUser,
  pageOf,
  renderApp,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

function notificationFixture(
  overrides: Partial<AppNotification> = {},
): AppNotification {
  return {
    id: "notification-1",
    type: "maintenance_due",
    title: "Maintenance due soon",
    message: '"Clean AC filter" is due in 3 days (2026-06-20).',
    source_type: "maintenance_task",
    source_id: "task-1",
    dedup_key: "maintenance:task-1:due_7d",
    is_read: false,
    read_at: null,
    created_at: "2026-06-17T10:00:00Z",
    updated_at: "2026-06-17T10:00:00Z",
    ...overrides,
  };
}

interface NotificationApiOptions {
  notifications?: AppNotification[];
  listError?: boolean;
  pageSize?: number;
}

function stubNotificationApi(options: NotificationApiOptions = {}) {
  let notifications = (options.notifications ?? []).map((item) => ({
    ...item,
  }));
  let listError = Boolean(options.listError);
  const pageSize = options.pageSize ?? 10;

  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const path = url.pathname;

      if (path.endsWith("/v1/auth/me")) {
        return jsonResponse(memberUser);
      }

      if (path.endsWith("/v1/notifications/unread-count")) {
        return jsonResponse({
          unread_count: notifications.filter((item) => !item.is_read).length,
        });
      }

      if (path.endsWith("/v1/notifications/read-all") && method === "POST") {
        let updated = 0;
        notifications = notifications.map((item) => {
          if (item.is_read) {
            return item;
          }
          updated += 1;
          return {
            ...item,
            is_read: true,
            read_at: "2026-06-17T11:00:00Z",
          };
        });
        return jsonResponse({ updated, unread_count: 0 });
      }

      const readMatch = /\/v1\/notifications\/([^/]+)\/read$/.exec(path);
      if (readMatch && method === "POST") {
        const index = notifications.findIndex(
          (item) => item.id === readMatch[1],
        );
        if (index === -1) {
          return errorResponse("Notification not found.", 404, "NOT_FOUND");
        }
        if (!notifications[index].is_read) {
          notifications[index] = {
            ...notifications[index],
            is_read: true,
            read_at: "2026-06-17T11:00:00Z",
            updated_at: "2026-06-17T11:00:00Z",
          };
        }
        return jsonResponse(notifications[index]);
      }

      if (path.endsWith("/v1/notifications") && method === "GET") {
        if (listError) {
          return errorResponse("Server error.", 500, "INTERNAL_ERROR");
        }
        const page = Number(url.searchParams.get("page") ?? "1");
        const items = notifications.slice(
          (page - 1) * pageSize,
          page * pageSize,
        );
        return jsonResponse(
          pageOf(items, {
            page,
            page_size: pageSize,
            total: notifications.length,
          }),
        );
      }

      return errorResponse("Not found.", 404, "NOT_FOUND");
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return {
    fetchMock,
    setListError: (value: boolean) => {
      listError = value;
    },
  };
}

describe("notification center", () => {
  it("shows unread badges, marks one notification read, and marks all read", async () => {
    const { fetchMock } = stubNotificationApi({
      notifications: [
        notificationFixture({ id: "notification-1" }),
        notificationFixture({
          id: "notification-2",
          type: "overdue_maintenance",
          title: "Maintenance overdue",
          message: '"Replace hose" was due on 2026-06-15 and is now overdue.',
          source_id: "task-2",
          dedup_key: "maintenance:task-2:overdue",
        }),
        notificationFixture({
          id: "notification-3",
          type: "warranty_expiry",
          title: "Warranty expiring soon",
          message: '"Example Warranty" warranty expires in 12 days (2026-06-29).',
          source_type: "warranty",
          source_id: "warranty-1",
          dedup_key: "warranty:warranty-1:expiry_30d",
          is_read: true,
          read_at: "2026-06-16T09:00:00Z",
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/app/notifications");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Notifications" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Maintenance overdue" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Warranty expiring soon" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("3 notifications · 2 unread"),
    ).toBeInTheDocument();

    const topbarLink = screen.getByRole("link", {
      name: "Notifications, 2 unread",
    });
    expect(topbarLink).toBeInTheDocument();
    expect(screen.getByTestId("notification-unread-badge")).toHaveTextContent(
      "2",
    );
    expect(
      screen.getByRole("link", { name: /2 unread notifications/i }),
    ).toBeInTheDocument();

    const overdueCard = screen
      .getByRole("heading", { level: 2, name: "Maintenance overdue" })
      .closest("li") as HTMLElement;
    await user.click(
      within(overdueCard).getByRole("button", { name: /mark .* as read/i }),
    );

    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Notifications, 1 unread" }),
      ).toBeInTheDocument(),
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/notifications/notification-2/read") &&
          init?.method === "POST",
      ),
    ).toBe(true);
    expect(
      within(overdueCard).queryByRole("button", { name: /mark .* as read/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View warranty" }),
    ).toHaveAttribute("href", "/app/warranties/warranty-1");
    expect(screen.getAllByRole("link", { name: "View tasks" })[0]).toHaveAttribute(
      "href",
      "/app/maintenance",
    );

    await user.click(
      screen.getByRole("button", { name: "Mark all as read" }),
    );

    expect(await screen.findByText("All caught up")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/notifications/read-all") &&
          init?.method === "POST",
      ),
    ).toBe(true);
    await waitFor(() =>
      expect(
        screen.queryByTestId("notification-unread-badge"),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getAllByRole("link", { name: "Notifications" }).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("3 notifications · 0 unread")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^mark "/i }),
    ).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no reminders", async () => {
    stubNotificationApi({ notifications: [] });
    renderApp("/app/notifications");

    expect(
      await screen.findByText("No reminders right now"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 notifications · 0 unread")).toBeInTheDocument();
    expect(
      screen.queryByTestId("notification-unread-badge"),
    ).not.toBeInTheDocument();
  });

  it("shows a retryable load error", async () => {
    const api = stubNotificationApi({ listError: true });
    const user = userEvent.setup();
    renderApp("/app/notifications");

    expect(
      await screen.findByText("Could not load notifications"),
    ).toBeInTheDocument();
    expect(screen.getByText("Server error.")).toBeInTheDocument();

    api.setListError(false);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No reminders right now")).toBeInTheDocument();
    expect(
      screen.queryByText("Could not load notifications"),
    ).not.toBeInTheDocument();
  });

  it("paginates notifications", async () => {
    stubNotificationApi({
      notifications: [
        notificationFixture({ id: "notification-1", title: "First reminder" }),
        notificationFixture({ id: "notification-2", title: "Second reminder" }),
        notificationFixture({ id: "notification-3", title: "Third reminder" }),
      ],
      pageSize: 2,
    });
    const user = userEvent.setup();
    renderApp("/app/notifications");

    expect(await screen.findByText("First reminder")).toBeInTheDocument();
    expect(screen.getByText("Second reminder")).toBeInTheDocument();
    expect(screen.queryByText("Third reminder")).not.toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Third reminder")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });
});
