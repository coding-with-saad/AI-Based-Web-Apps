import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type {
  AdminStats,
  AuditLog,
  Feedback,
  Technician,
} from "../../lib/api/types";
import {
  adminUser,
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

const statsFixture: AdminStats = {
  users_total: 12,
  users_active: 11,
  admins_total: 2,
  admins_active: 2,
  appliances_total: 30,
  appliances_active: 28,
  diagnoses_total: 20,
  maintenance_tasks_total: 15,
  warranties_total: 9,
  technicians_total: 3,
  technicians_active: 2,
  technicians_demo: 1,
  feedback_total: 4,
  feedback_pending: 1,
  feedback_approved: 2,
  feedback_rejected: 1,
  audit_logs_total: 7,
};

const feedbackFixture: Feedback = {
  id: "feedback-1",
  diagnosis_id: "diagnosis-1",
  owner_id: "user-1",
  helpful: true,
  corrected_category: null,
  note: "The steps were helpful.",
  review_status: "pending",
  reviewed_by: null,
  reviewed_at: null,
  review_note: null,
  created_at: "2026-02-01T10:00:00Z",
};

const auditFixture: AuditLog = {
  id: "audit-1",
  actor_id: "user-2",
  actor_role: "admin",
  action: "admin.technician.archive",
  target_collection: "technicians",
  target_id: "technician-1",
  metadata: null,
  created_at: "2026-02-01T11:00:00Z",
};

interface AdminApiOptions {
  statsError?: boolean;
  usersError?: boolean;
}

function stubAdminApi(options: AdminApiOptions = {}) {
  let technicians: Technician[] = [
    technicianFixture({ id: "technician-1", name: "Example Appliance Services" }),
    technicianFixture({
      id: "technician-2",
      name: "Archived Repairs",
      is_active: false,
      archived_at: "2026-01-20T09:00:00Z",
    }),
  ];
  let feedback = { ...feedbackFixture };
  let auditLogs: AuditLog[] = [];

  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const path = url.pathname;

      if (path.endsWith("/v1/auth/me")) {
        return jsonResponse(adminUser);
      }

      if (path.endsWith("/v1/admin/stats")) {
        if (options.statsError) {
          return errorResponse("Stats service unavailable.", 500, "INTERNAL_ERROR");
        }
        return jsonResponse(statsFixture);
      }

      if (path.endsWith("/v1/admin/users") && method === "GET") {
        if (options.usersError) {
          return errorResponse("Users service unavailable.", 500, "INTERNAL_ERROR");
        }
        return jsonResponse(
          pageOf([adminUser, memberUser], {
            page_size: Number(url.searchParams.get("page_size") ?? "10"),
          }),
        );
      }

      const userMatch = /\/v1\/admin\/users\/([^/]+)$/.exec(path);
      if (userMatch && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const target = [adminUser, memberUser].find(
          (user) => user.id === userMatch[1],
        );
        return jsonResponse({ ...(target ?? memberUser), ...body });
      }

      if (path.endsWith("/v1/admin/feedback") && method === "GET") {
        const status = url.searchParams.get("review_status");
        const items = status && feedback.review_status !== status ? [] : [feedback];
        return jsonResponse(pageOf(items));
      }

      const reviewMatch = /\/v1\/admin\/feedback\/([^/]+)\/review$/.exec(path);
      if (reviewMatch && method === "POST") {
        const body = JSON.parse(String(init?.body)) as {
          decision: "approved" | "rejected";
          note?: string;
        };
        feedback = {
          ...feedback,
          review_status: body.decision,
          reviewed_by: adminUser.id,
          reviewed_at: "2026-02-02T09:00:00Z",
          review_note: body.note ?? null,
        };
        auditLogs = [
          {
            ...auditFixture,
            id: "audit-review",
            action: "admin.feedback.review",
            target_collection: "feedback",
            target_id: feedback.id,
            metadata: { decision: body.decision },
          },
          ...auditLogs,
        ];
        return jsonResponse(feedback);
      }

      const archiveMatch = /\/v1\/admin\/technicians\/([^/]+)\/archive$/.exec(path);
      if (archiveMatch && method === "POST") {
        technicians = technicians.map((technician) =>
          technician.id === archiveMatch[1]
            ? {
                ...technician,
                is_active: false,
                archived_at: "2026-02-02T09:00:00Z",
              }
            : technician,
        );
        const updated = technicians.find(
          (technician) => technician.id === archiveMatch[1],
        );
        auditLogs = [
          {
            ...auditFixture,
            id: "audit-archive",
            action: "admin.technician.archive",
            target_id: archiveMatch[1],
          },
          ...auditLogs,
        ];
        return jsonResponse(updated);
      }

      const technicianMatch = /\/v1\/admin\/technicians\/([^/]+)$/.exec(path);
      if (technicianMatch && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Partial<Technician>;
        technicians = technicians.map((technician) =>
          technician.id === technicianMatch[1]
            ? { ...technician, ...body }
            : technician,
        );
        return jsonResponse(
          technicians.find((technician) => technician.id === technicianMatch[1]),
        );
      }

      if (path.endsWith("/v1/admin/technicians") && method === "GET") {
        const active = url.searchParams.get("is_active");
        const items = technicians.filter(
          (technician) =>
            active === null || String(technician.is_active) === active,
        );
        return jsonResponse(pageOf(items));
      }

      if (path.endsWith("/v1/admin/audit-logs") && method === "GET") {
        return jsonResponse(pageOf(auditLogs));
      }

      return errorResponse("Not found.", 404, "NOT_FOUND");
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("admin dashboard", () => {
  it("shows real admin stats and performs a technician archive action", async () => {
    const fetchMock = stubAdminApi();
    const user = userEvent.setup();
    renderApp("/app/admin");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Admin" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("11 active · 2 admins (2 active)"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 published · 1 demo")).toBeInTheDocument();
    expect(screen.getByText("1 pending · 2 approved · 1 rejected")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Technicians" }));
    expect(await screen.findByText("Example Appliance Services")).toBeInTheDocument();
    expect(screen.getByText("Archived Repairs")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Archive Example Appliance Services" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Archive this directory entry?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Archive entry" }));

    expect(await screen.findByText("Directory entry archived")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith(
            "/v1/admin/technicians/technician-1/archive",
          ) && init?.method === "POST",
      ),
    ).toBe(true);

    await user.click(screen.getByRole("tab", { name: "Audit log" }));
    expect(await screen.findByText("admin.technician.archive")).toBeInTheDocument();
    expect(screen.getByText(/Target: technicians/)).toBeInTheDocument();
  });

  it("records a feedback review decision through the real admin endpoint", async () => {
    const fetchMock = stubAdminApi();
    const user = userEvent.setup();
    renderApp("/app/admin");

    await screen.findByText("11 active · 2 admins (2 active)");
    await user.click(screen.getByRole("tab", { name: "Feedback" }));
    expect(await screen.findByText("The steps were helpful.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog", { name: "Approve feedback?" });
    await user.type(
      within(dialog).getByLabelText(/review note/i),
      "Clear and useful feedback.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Approve feedback" }),
    );

    expect(await screen.findByText("Feedback approved")).toBeInTheDocument();
    const reviewCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/admin/feedback/feedback-1/review") &&
        init?.method === "POST",
    );
    expect(reviewCall).toBeDefined();
    expect(JSON.parse(String(reviewCall?.[1]?.body))).toEqual({
      decision: "approved",
      note: "Clear and useful feedback.",
    });
    expect((await screen.findAllByText("Approved")).length).toBeGreaterThan(0);
  });

  it("shows retryable failures when admin APIs are unavailable", async () => {
    stubAdminApi({ statsError: true, usersError: true });
    const user = userEvent.setup();
    renderApp("/app/admin");

    expect(await screen.findByText("Statistics unavailable")).toBeInTheDocument();
    expect(screen.getByText("Stats service unavailable.")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Users" }));
    expect(await screen.findByText("Users unavailable")).toBeInTheDocument();
    const usersAlert = screen.getByText("Users unavailable").closest('[role="alert"]');
    expect(usersAlert).not.toBeNull();
    expect(
      within(usersAlert as HTMLElement).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("does not trust the client guard and does not call admin APIs for a member", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/v1/auth/me")) {
        return jsonResponse(memberUser);
      }
      return errorResponse("Forbidden.", 403, "FORBIDDEN");
    });
    vi.stubGlobal("fetch", fetchMock);
    tokenStore.set("test-token");
    renderApp("/app/admin");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Administrator access required",
      }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).includes("/v1/admin"),
        ),
      ).toBe(false);
    });
  });
});
