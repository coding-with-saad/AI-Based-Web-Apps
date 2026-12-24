import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, tokenStore } from "../../lib/api/client";
import {
  errorResponse,
  jsonResponse,
  memberUser,
  renderApp,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubRoutes(overrides: {
  login?: () => Response;
  register?: () => Response;
  me?: () => Response;
  updateProfile?: () => Response;
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.endsWith("/v1/auth/login") && method === "POST") {
      return overrides.login
        ? overrides.login()
        : jsonResponse({
            access_token: "test-token",
            token_type: "bearer",
            expires_in: 1800,
          });
    }
    if (url.endsWith("/v1/auth/register") && method === "POST") {
      return overrides.register ? overrides.register() : jsonResponse(memberUser, 201);
    }
    if (url.endsWith("/v1/auth/me") && method === "GET") {
      return overrides.me ? overrides.me() : jsonResponse(memberUser);
    }
    if (url.endsWith("/v1/auth/me") && method === "PATCH") {
      return overrides.updateProfile
        ? overrides.updateProfile()
        : jsonResponse({
            ...memberUser,
            full_name: "Updated Name",
          });
    }
    if (url.endsWith("/v1/notifications/unread-count")) {
      return jsonResponse({ unread_count: 0 });
    }
    if (
      url.includes("/v1/appliances") ||
      url.includes("/v1/maintenance") ||
      url.includes("/v1/warranties") ||
      url.includes("/v1/diagnoses")
    ) {
      return jsonResponse({
        items: [],
        page: 1,
        page_size: 20,
        total: 0,
        total_pages: 0,
      });
    }
    return jsonResponse(
      { error: { code: "NOT_FOUND", message: "Not found." } },
      404,
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function signIn(user = userEvent.setup()) {
  await user.type(await screen.findByLabelText(/email/i), "member@example.com");
  await user.type(screen.getByLabelText(/^password/i), "secret123");
  await user.click(screen.getByRole("button", { name: /^sign in$/i }));
}

describe("login", () => {
  it("validates required fields before calling the API", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    renderApp("/login");

    await user.click(await screen.findByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs in and opens the workspace", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    renderApp("/login");

    await signIn(user);

    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(tokenStore.get()).toBe("test-token");
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /account menu for morgan member/i })).toBeInTheDocument();
  });

  it("shows backend credentials errors without triggering the session toast", async () => {
    stubRoutes({
      login: () =>
        errorResponse("Invalid email or password.", 401, "INVALID_CREDENTIALS"),
    });
    const user = userEvent.setup();
    renderApp("/login");

    await signIn(user);

    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
    expect(screen.getByText("Sign-in failed")).toBeInTheDocument();
    expect(screen.queryByText("Session expired")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
  });

  it("toggles password visibility from an accessible control", async () => {
    stubRoutes({});
    const user = userEvent.setup();
    renderApp("/login");

    const password = await screen.findByLabelText(/^password/i);
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: /show password/i }));
    expect(password).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: /hide password/i }));
    expect(password).toHaveAttribute("type", "password");
  });
});

describe("registration", () => {
  it("blocks mismatched passwords before calling the API", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    renderApp("/register");

    await user.type(await screen.findByLabelText(/full name/i), "Morgan Member");
    await user.type(screen.getByLabelText(/^email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.type(screen.getByLabelText(/confirm password/i), "different123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates an account, signs in, and opens the workspace", async () => {
    stubRoutes({});
    const user = userEvent.setup();
    renderApp("/register");

    await user.type(await screen.findByLabelText(/full name/i), "Morgan Member");
    await user.type(screen.getByLabelText(/^email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.type(screen.getByLabelText(/confirm password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(tokenStore.get()).toBe("test-token");
  });
});

describe("session lifecycle", () => {
  it("signs out and returns to the login screen", async () => {
    stubRoutes({});
    tokenStore.set("test-token");
    const user = userEvent.setup();
    renderApp("/app");

    await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i });
    await user.click(
      screen.getByRole("button", { name: /account menu for morgan member/i }),
    );
    await user.click(screen.getByRole("menuitem", { name: /sign out/i }));

    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });

  it("clears the session and notifies the user when a request returns 401", async () => {
    stubRoutes({});
    tokenStore.set("test-token");
    renderApp("/app");

    await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        errorResponse("Your session has expired.", 401, "UNAUTHORIZED"),
      ),
    );

    await act(async () => {
      await expect(api.get("/v1/appliances")).rejects.toMatchObject({ status: 401 });
    });

    expect(tokenStore.get()).toBeNull();
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Session expired")).toBeInTheDocument();
  });

  it("shows only one session-expired toast for concurrent 401 responses", async () => {
    stubRoutes({});
    tokenStore.set("test-token");
    renderApp("/app");

    await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        errorResponse("Your session has expired.", 401, "UNAUTHORIZED"),
      ),
    );

    await act(async () => {
      await Promise.allSettled([
        api.get("/v1/appliances"),
        api.get("/v1/maintenance"),
        api.get("/v1/diagnoses"),
      ]);
    });

    expect(tokenStore.get()).toBeNull();
    expect(await screen.findAllByText("Session expired")).toHaveLength(1);
  });

  it("supports arrow-key navigation in the account menu", async () => {
    stubRoutes({});
    tokenStore.set("test-token");
    const user = userEvent.setup();
    renderApp("/app");

    const trigger = await screen.findByRole("button", {
      name: /account menu for morgan member/i,
    });
    trigger.focus();
    await user.keyboard("{ArrowDown}");

    const items = await screen.findAllByRole("menuitem");
    expect(items[0]).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(items[0]).toHaveFocus();
  });

  it("shows the admin navigation item only for admin accounts", async () => {
    stubRoutes({});
    tokenStore.set("test-token");
    const { unmount } = renderApp("/app");

    await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i });
    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
    unmount();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/v1/auth/me")) {
          return jsonResponse({
            ...memberUser,
            id: "user-2",
            role: "admin",
            full_name: "Ada Admin",
          });
        }
        return jsonResponse({
          items: [],
          page: 1,
          page_size: 20,
          total: 0,
          total_pages: 0,
        });
      }),
    );
    renderApp("/app");
    await screen.findByRole("heading", { level: 1, name: /welcome back, ada/i });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /admin/i })).toBeInTheDocument(),
    );
  });
});

describe("profile form", () => {
  async function openProfile() {
    tokenStore.set("test-token");
    renderApp("/app/profile");
    await screen.findByRole("heading", { level: 1, name: "Profile" });
  }

  it("requires a name or password change before calling the API", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    await openProfile();

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Change your name or enter a new password first."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("validates password confirmation and required current password", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    await openProfile();

    await user.type(screen.getByLabelText("New password"), "newsecret123");
    await user.type(
      screen.getByLabelText("Confirm new password"),
      "different123",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter your current password.")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("validates blank display names and weak new passwords", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    await openProfile();

    const name = screen.getByLabelText(/full name/i);
    await user.clear(name);
    await user.type(screen.getByLabelText("Current password"), "secret123");
    await user.type(screen.getByLabelText("New password"), "short");
    await user.type(
      screen.getByLabelText("Confirm new password"),
      "short",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Full name cannot be blank.")).toBeInTheDocument();
    expect(
      screen.getByText("New password must be 8 to 128 characters long."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("submits name and password changes and clears password fields", async () => {
    const fetchMock = stubRoutes({});
    const user = userEvent.setup();
    await openProfile();

    const name = screen.getByLabelText(/full name/i);
    await user.clear(name);
    await user.type(name, "Morgan Updated");
    await user.type(screen.getByLabelText("Current password"), "secret123");
    await user.type(screen.getByLabelText("New password"), "newsecret123");
    await user.type(
      screen.getByLabelText("Confirm new password"),
      "newsecret123",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Your profile has been updated."),
    ).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/auth/me") && init?.method === "PATCH",
    );
    expect(patchCall).toBeDefined();
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      full_name: "Morgan Updated",
      current_password: "secret123",
      new_password: "newsecret123",
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
    expect(screen.getByLabelText("Confirm new password")).toHaveValue("");
  });

  it("shows backend field and form errors without clearing input", async () => {
    stubRoutes({
      updateProfile: () =>
        errorResponse("Current password is incorrect.", 400, "VALIDATION_ERROR", [
          { field: "current_password", message: "Current password is incorrect." },
        ]),
    });
    const user = userEvent.setup();
    await openProfile();

    await user.type(screen.getByLabelText("Current password"), "wrongpass1");
    await user.type(screen.getByLabelText("New password"), "newsecret123");
    await user.type(
      screen.getByLabelText("Confirm new password"),
      "newsecret123",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      (await screen.findAllByText("Current password is incorrect.")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("Update failed")).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveValue("wrongpass1");
    expect(screen.queryByText("Your profile has been updated.")).not.toBeInTheDocument();
  });
});
