import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FirebaseSession } from "../../lib/auth/firebaseAuth";
import { tokenStore } from "../../lib/api/client";
import { jsonResponse, memberUser, renderApp } from "../../test/render";

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  signInWithCustomToken: vi.fn(),
  signOut: vi.fn(),
  changePassword: vi.fn(),
  sendReset: vi.fn(),
  idToken: vi.fn(),
  subscribe: vi.fn(),
  authMode: { value: "firebase" as "legacy" | "dual" | "firebase" },
  configError: { value: null as string | null },
}));

vi.mock("../../lib/firebase/config", () => ({
  getAuthMode: () => mocks.authMode.value,
  getFirebaseConfigError: () => mocks.configError.value,
  isFirebaseAuthEnabled: () =>
    mocks.authMode.value !== "legacy" && !mocks.configError.value,
}));

vi.mock("../../lib/auth/firebaseAuth", () => ({
  firebaseSignIn: mocks.signIn,
  firebaseSignInWithCustomToken: mocks.signInWithCustomToken,
  firebaseSignOut: mocks.signOut,
  firebaseChangePassword: mocks.changePassword,
  firebaseSendPasswordReset: mocks.sendReset,
  firebaseIdToken: mocks.idToken,
  subscribeToFirebaseAuth: mocks.subscribe,
  FirebaseAuthError: class extends Error {},
  mapFirebaseError: (error: unknown) => error,
}));

const session: FirebaseSession = {
  uid: "firebase-uid-1",
  email: memberUser.email,
  displayName: memberUser.full_name,
  idToken: "firebase-id-token",
};

function stubRoutes(me = memberUser) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.endsWith("/v1/auth/me") && method === "GET") {
      return jsonResponse(me);
    }
    if (url.endsWith("/v1/auth/login") && method === "POST") {
      return jsonResponse({
        access_token: "legacy-token",
        token_type: "bearer",
        expires_in: 1800,
        firebase_custom_token: "custom-token",
      });
    }
    if (url.endsWith("/v1/auth/register") && method === "POST") {
      return jsonResponse(memberUser, 201);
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
    return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found." } }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  mocks.authMode.value = "firebase";
  mocks.configError.value = null;
  mocks.signIn.mockReset();
  mocks.signInWithCustomToken.mockReset();
  mocks.signOut.mockReset().mockResolvedValue(undefined);
  mocks.changePassword.mockReset().mockResolvedValue(undefined);
  mocks.sendReset.mockReset().mockResolvedValue(undefined);
  mocks.idToken.mockReset().mockResolvedValue("refreshed-token");
  mocks.subscribe.mockReset().mockReturnValue(() => undefined);
  mocks.subscribe.mockImplementation((listener: (value: FirebaseSession | null) => void) => {
    listener(null);
    return () => undefined;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Firebase-backed auth context", () => {
  it("restores a Firebase session on mount and injects the ID token", async () => {
    mocks.subscribe.mockImplementation(
      (listener: (value: FirebaseSession | null) => void) => {
        listener(session);
        return () => undefined;
      },
    );
    const fetchMock = stubRoutes();
    renderApp("/app");

    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(tokenStore.get()).toBe("firebase-id-token");

    const [, init] = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/v1/auth/me"),
    ) as [string, RequestInit];
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer firebase-id-token",
    );
  });

  it("signs in through Firebase and opens the workspace", async () => {
    mocks.signIn.mockResolvedValue(session);
    stubRoutes();
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText(/email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(mocks.signIn).toHaveBeenCalledWith("member@example.com", "secret123");
    expect(tokenStore.get()).toBe("firebase-id-token");
  });

  it("shows a safe Firebase sign-in error", async () => {
    mocks.signIn.mockRejectedValue(new Error("Invalid email or password."));
    stubRoutes();
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText(/email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "wrong123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });

  it("registers through the backend and signs in with Firebase", async () => {
    mocks.signIn.mockResolvedValue(session);
    stubRoutes();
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
    expect(mocks.signIn).toHaveBeenCalledWith("member@example.com", "secret123");
    expect(tokenStore.get()).toBe("firebase-id-token");
  });

  it("dual mode falls back to the legacy login and exchanges the custom token", async () => {
    mocks.authMode.value = "dual";
    mocks.signIn.mockRejectedValue(new Error("Invalid email or password."));
    mocks.signInWithCustomToken.mockResolvedValue({
      ...session,
      idToken: "custom-id-token",
    });
    stubRoutes();
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText(/email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(
      await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i }),
    ).toBeInTheDocument();
    expect(mocks.signInWithCustomToken).toHaveBeenCalledWith("custom-token");
    expect(tokenStore.get()).toBe("custom-id-token");
  });

  it("signs out through Firebase and clears local state", async () => {
    mocks.subscribe.mockImplementation(
      (listener: (value: FirebaseSession | null) => void) => {
        listener(session);
        return () => undefined;
      },
    );
    stubRoutes();
    const user = userEvent.setup();
    renderApp("/app");

    await screen.findByRole("heading", { level: 1, name: /welcome back, morgan/i });
    await user.click(
      screen.getByRole("button", { name: /account menu for morgan member/i }),
    );
    await user.click(screen.getByRole("menuitem", { name: /sign out/i }));

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(mocks.signOut).toHaveBeenCalled();
    expect(tokenStore.get()).toBeNull();
  });

  it("sends a Firebase password reset email", async () => {
    stubRoutes();
    const user = userEvent.setup();
    renderApp("/forgot-password");

    await user.type(await screen.findByLabelText(/email/i), "member@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() =>
      expect(mocks.sendReset).toHaveBeenCalledWith("member@example.com"),
    );
    expect(await screen.findByText("Check your email")).toBeInTheDocument();
  });

  it("marks demo accounts and never shows admin navigation", async () => {
    mocks.subscribe.mockImplementation(
      (listener: (value: FirebaseSession | null) => void) => {
        listener(session);
        return () => undefined;
      },
    );
    stubRoutes({ ...memberUser, role: "admin", is_demo: true });
    renderApp("/app/profile");

    expect(
      await screen.findByRole("heading", { level: 1, name: /^profile$/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
    expect(screen.getByText("Demo account")).toBeInTheDocument();
  });

  it("shows a configuration error instead of falling back to legacy login", async () => {
    mocks.configError.value =
      "Firebase Authentication (VITE_AUTH_MODE=firebase) is not fully configured. Set VITE_FIREBASE_API_KEY and rebuild the frontend.";
    const fetchMock = stubRoutes();
    const user = userEvent.setup();
    renderApp("/login");

    expect(await screen.findByText("Sign-in is not configured")).toBeInTheDocument();
    expect(screen.getByText(/Set VITE_FIREBASE_API_KEY/)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Sign-in failed")).toBeInTheDocument();
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith("/v1/auth/login")),
    ).toBe(false);
  });

  it("shows a configuration error on registration without calling the API", async () => {
    mocks.configError.value =
      "Firebase Authentication (VITE_AUTH_MODE=firebase) is not fully configured. Set VITE_FIREBASE_API_KEY and rebuild the frontend.";
    const fetchMock = stubRoutes();
    const user = userEvent.setup();
    renderApp("/register");

    expect(await screen.findByText("Registration is not configured")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), "Morgan Member");
    await user.type(screen.getByLabelText(/^email/i), "member@example.com");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.type(screen.getByLabelText(/confirm password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText("Registration issue")).toBeInTheDocument();
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith("/v1/auth/register")),
    ).toBe(false);
  });

  it("explains Firebase session persistence on the login page", async () => {
    stubRoutes();
    renderApp("/login");

    expect(
      await screen.findByText(
        /Firebase keeps you signed in on this device across page reloads until you sign out/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/ends when the page is reloaded/),
    ).not.toBeInTheDocument();
  });

  it("keeps the in-memory session notice for legacy mode", async () => {
    mocks.authMode.value = "legacy";
    stubRoutes();
    renderApp("/login");

    expect(
      await screen.findByText(
        /this session is kept in memory and ends when the page is reloaded or you sign out/i,
      ),
    ).toBeInTheDocument();
  });
});
