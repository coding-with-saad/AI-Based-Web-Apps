/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public backend API base URL. Never put secrets in VITE_* variables. */
  readonly VITE_API_BASE_URL?: string;
  /** Authentication mode: legacy (default), dual, or firebase. */
  readonly VITE_AUTH_MODE?: string;
  /** Public Firebase Web app configuration (not secrets). */
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  /** Development-only Auth emulator URL, e.g. http://127.0.0.1:9099. */
  readonly VITE_FIREBASE_AUTH_EMULATOR_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
