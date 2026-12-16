import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getAuthMode,
  getFirebaseWebConfig,
  isFirebaseAuthEnabled,
  isFirebaseConfigured,
  resetFirebaseClientForTests,
} from "../config";

afterEach(() => {
  vi.unstubAllEnvs();
  resetFirebaseClientForTests();
});

describe("Firebase web configuration", () => {
  it("defaults to legacy when no mode is set", () => {
    vi.stubEnv("VITE_AUTH_MODE", "");
    expect(getAuthMode()).toBe("legacy");
    expect(isFirebaseAuthEnabled()).toBe(false);
  });

  it("rejects unknown modes safely", () => {
    vi.stubEnv("VITE_AUTH_MODE", "not-a-mode");
    expect(getAuthMode()).toBe("legacy");
  });

  it("treats Firebase as unconfigured without the public web values", () => {
    vi.stubEnv("VITE_AUTH_MODE", "firebase");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "");
    expect(isFirebaseConfigured()).toBe(false);
    expect(isFirebaseAuthEnabled()).toBe(false);
  });

  it("enables Firebase only with mode and complete public config", () => {
    vi.stubEnv("VITE_AUTH_MODE", "dual");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "public-api-key");
    vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "demo.firebaseapp.com");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "demo-project");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "1:2:web:3");

    expect(isFirebaseConfigured()).toBe(true);
    expect(isFirebaseAuthEnabled()).toBe(true);
    expect(getFirebaseWebConfig()).toMatchObject({
      projectId: "demo-project",
      authDomain: "demo.firebaseapp.com",
    });
  });
});
