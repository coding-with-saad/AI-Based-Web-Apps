/**
 * Thin, typed wrapper around the Firebase Auth client SDK.
 *
 * Keeping all SDK calls here makes the React auth provider testable and keeps
 * credential handling in one place. This module never persists credentials
 * itself; the Firebase SDK manages its own session persistence so the signed-in
 * state can be restored after a refresh.
 */

import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from "firebase/auth";
import type { User as FirebaseUser } from "firebase/auth";

import { getFirebaseAuth } from "../firebase/config";

export class FirebaseAuthError extends Error {
  readonly code: string;

  constructor(message: string, code = "auth/unknown") {
    super(message);
    this.name = "FirebaseAuthError";
    this.code = code;
  }
}

function errorCode(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return "auth/unknown";
}

/** Map SDK error codes to safe, user-facing messages (never raw internals). */
export function mapFirebaseError(error: unknown): FirebaseAuthError {
  const code = errorCode(error);
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return new FirebaseAuthError("Invalid email or password.", code);
    case "auth/email-already-in-use":
      return new FirebaseAuthError(
        "An account with this email already exists.",
        code,
      );
    case "auth/weak-password":
      return new FirebaseAuthError(
        "Password must be at least 8 characters long.",
        code,
      );
    case "auth/too-many-requests":
      return new FirebaseAuthError(
        "Too many attempts. Please wait a moment and try again.",
        code,
      );
    case "auth/network-request-failed":
      return new FirebaseAuthError(
        "Could not reach Firebase Authentication. Check your connection.",
        code,
      );
    case "auth/requires-recent-login":
      return new FirebaseAuthError(
        "Please sign in again before changing your password.",
        code,
      );
    case "auth/user-disabled":
      return new FirebaseAuthError("This account has been disabled.", code);
    default:
      return new FirebaseAuthError(
        "Authentication failed. Please try again.",
        code,
      );
  }
}

export interface FirebaseSession {
  uid: string;
  email: string | null;
  displayName: string | null;
  idToken: string;
}

async function toSession(user: FirebaseUser): Promise<FirebaseSession> {
  const idToken = await user.getIdToken();
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    idToken,
  };
}

export async function firebaseSignIn(
  email: string,
  password: string,
): Promise<FirebaseSession> {
  try {
    const credential = await signInWithEmailAndPassword(
      getFirebaseAuth(),
      email,
      password,
    );
    return await toSession(credential.user);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function firebaseSignInWithCustomToken(
  token: string,
): Promise<FirebaseSession> {
  try {
    const credential = await signInWithCustomToken(getFirebaseAuth(), token);
    return await toSession(credential.user);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

/** Used only by tests/administrative tooling; normal sign-up goes via the API. */
export async function firebaseCreateUser(
  email: string,
  password: string,
  fullName: string,
): Promise<FirebaseSession> {
  try {
    const credential = await createUserWithEmailAndPassword(
      getFirebaseAuth(),
      email,
      password,
    );
    if (fullName.trim()) {
      await updateProfile(credential.user, { displayName: fullName.trim() });
    }
    return await toSession(credential.user);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function firebaseSignOut(): Promise<void> {
  try {
    await signOut(getFirebaseAuth());
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(getFirebaseAuth(), email);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function firebaseChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new FirebaseAuthError(
      "Please sign in again before changing your password.",
      "auth/requires-recent-login",
    );
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function firebaseIdToken(forceRefresh = false): Promise<string | null> {
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    return null;
  }
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export function subscribeToFirebaseAuth(
  listener: (session: FirebaseSession | null) => void,
): () => void {
  return onIdTokenChanged(getFirebaseAuth(), (user) => {
    if (!user) {
      listener(null);
      return;
    }
    toSession(user).then(listener).catch(() => listener(null));
  });
}
