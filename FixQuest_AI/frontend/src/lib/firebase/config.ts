/**
 * Centralized Firebase Web SDK configuration.
 *
 * Only public Firebase Web values are read here (API key, auth domain, project
 * id, app id). The Admin SDK service-account JSON must never reach the browser.
 *
 * Firebase is initialized lazily and only when `VITE_AUTH_MODE` is `dual` or
 * `firebase`. The default remains `legacy`, so existing builds/tests do not
 * require a Firebase project.
 */

import { getApp, getApps, initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  initializeAuth,
} from "firebase/auth";
import type { Auth } from "firebase/auth";

export type AuthMode = "legacy" | "dual" | "firebase";

const VALID_MODES: readonly AuthMode[] = ["legacy", "dual", "firebase"];

export function getAuthMode(): AuthMode {
  const raw = (import.meta.env.VITE_AUTH_MODE ?? "legacy").trim().toLowerCase();
  return (VALID_MODES as readonly string[]).includes(raw)
    ? (raw as AuthMode)
    : "legacy";
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  messagingSenderId?: string;
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  const env = import.meta.env;
  return {
    apiKey: (env.VITE_FIREBASE_API_KEY ?? "").trim(),
    authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN ?? "").trim(),
    projectId: (env.VITE_FIREBASE_PROJECT_ID ?? "").trim(),
    appId: (env.VITE_FIREBASE_APP_ID ?? "").trim(),
    messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "").trim() || undefined,
  };
}

export function isFirebaseConfigured(): boolean {
  return getMissingFirebaseWebConfig().length === 0;
}

/** Names of missing public Firebase web variables (never values). */
export function getMissingFirebaseWebConfig(): string[] {
  const config = getFirebaseWebConfig();
  const missing: string[] = [];
  if (!config.apiKey) missing.push("VITE_FIREBASE_API_KEY");
  if (!config.authDomain) missing.push("VITE_FIREBASE_AUTH_DOMAIN");
  if (!config.projectId) missing.push("VITE_FIREBASE_PROJECT_ID");
  if (!config.appId) missing.push("VITE_FIREBASE_APP_ID");
  return missing;
}

/**
 * Clear, non-secret configuration error for a Firebase auth mode with missing
 * public web values. Returns null in legacy mode or when configuration is complete.
 */
export function getFirebaseConfigError(): string | null {
  const mode = getAuthMode();
  if (mode === "legacy") {
    return null;
  }
  const missing = getMissingFirebaseWebConfig();
  if (missing.length === 0) {
    return null;
  }
  return (
    `Firebase Authentication (VITE_AUTH_MODE=${mode}) is not fully configured. ` +
    `Set ${missing.join(", ")} and rebuild the frontend.`
  );
}

/** True when the UI should use Firebase Auth instead of the legacy JWT flow. */
export function isFirebaseAuthEnabled(): boolean {
  return getAuthMode() !== "legacy" && isFirebaseConfigured();
}

export function getAuthEmulatorUrl(): string {
  return (import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL ?? "").trim();
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let emulatorConnected = false;

function firebaseApp(): FirebaseApp {
  if (cachedApp) {
    return cachedApp;
  }
  const config = getFirebaseWebConfig();
  const missing = getMissingFirebaseWebConfig();
  if (missing.length > 0) {
    throw new Error(
      `Firebase web configuration is incomplete. Set ${missing.join(", ")} and rebuild the frontend.`,
    );
  }
  cachedApp = getApps().length ? getApp() : initializeApp(config);
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) {
    return cachedAuth;
  }
  const app = firebaseApp();
  try {
    // Local persistence restores the Firebase session after a page refresh
    // (Phase 3 requirement). Only the Firebase SDK refresh state is persisted;
    // the API access token itself still lives in memory in `tokenStore`.
    cachedAuth = initializeAuth(app, { persistence: browserLocalPersistence });
  } catch {
    // Auth was already initialized for this app (hot reload or tests).
    cachedAuth = getAuth(app);
  }

  const emulatorUrl = getAuthEmulatorUrl();
  if (emulatorUrl && !emulatorConnected) {
    connectAuthEmulator(cachedAuth, emulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }

  return cachedAuth;
}

/** Test-only reset; keeps module state clean between test files. */
export function resetFirebaseClientForTests(): void {
  cachedApp = null;
  cachedAuth = null;
  emulatorConnected = false;
}
