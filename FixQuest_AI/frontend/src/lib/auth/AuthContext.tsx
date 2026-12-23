import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

import { setUnauthorizedHandler, tokenStore } from "../api/client";
import { authApi } from "../api/endpoints";
import type { User } from "../api/types";
import { useToast } from "../../components/ui/Toast";
import {
  firebaseChangePassword,
  firebaseSignIn,
  firebaseSignInWithCustomToken,
  firebaseSignOut,
  subscribeToFirebaseAuth,
} from "./firebaseAuth";
import { getAuthMode, getFirebaseConfigError, isFirebaseAuthEnabled } from "../firebase/config";

export type AuthStatus = "initializing" | "authenticated" | "anonymous";

export interface ProfileUpdateInput {
  full_name?: string;
  current_password?: string;
  new_password?: string;
}

interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isDemo: boolean;
  login: (input: { email: string; password: string }) => Promise<User>;
  register: (input: {
    email: string;
    password: string;
    full_name: string;
  }) => Promise<User>;
  logout: () => void;
  updateProfile: (input: ProfileUpdateInput) => Promise<User>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const usingFirebase = isFirebaseAuthEnabled();
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (usingFirebase) {
      return "initializing";
    }
    return tokenStore.get() ? "initializing" : "anonymous";
  });

  const clearSession = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus("anonymous");
  }, []);

  const establishSession = useCallback(async (idToken: string): Promise<User> => {
    tokenStore.set(idToken);
    try {
      const current = await authApi.me();
      setUser(current);
      setStatus("authenticated");
      return current;
    } catch (error) {
      clearSession();
      throw error;
    }
  }, [clearSession]);

  const legacyLogin = useCallback(
    async (email: string, password: string): Promise<User> => {
      const token = await authApi.login({ email, password });
      return establishSession(token.access_token);
    },
    [establishSession],
  );

  const login = useCallback(
    async (input: { email: string; password: string }): Promise<User> => {
      const configError = getFirebaseConfigError();
      if (configError) {
        throw new Error(configError);
      }
      const email = input.email.trim();
      if (!usingFirebase) {
        return legacyLogin(email, input.password);
      }

      try {
        const session = await firebaseSignIn(email, input.password);
        return await establishSession(session.idToken);
      } catch (firebaseError) {
        // Dual mode keeps existing Argon2 accounts working: verify with the
        // backend, then exchange the returned custom token for a Firebase
        // session so later requests use ID tokens.
        if (getAuthMode() !== "dual") {
          throw firebaseError;
        }
        const token = await authApi.login({ email, password: input.password });
        if (token.firebase_custom_token) {
          try {
            const session = await firebaseSignInWithCustomToken(
              token.firebase_custom_token,
            );
            return await establishSession(session.idToken);
          } catch {
            // Fall through to the legacy JWT if Firebase is unreachable.
          }
        }
        return establishSession(token.access_token);
      }
    },
    [establishSession, legacyLogin, usingFirebase],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      full_name: string;
    }): Promise<User> => {
      const configError = getFirebaseConfigError();
      if (configError) {
        throw new Error(configError);
      }
      const email = input.email.trim();
      await authApi.register({
        email,
        password: input.password,
        full_name: input.full_name.trim(),
      });

      if (!usingFirebase) {
        try {
          return await legacyLogin(email, input.password);
        } catch {
          throw new Error(
            "Your account was created, but automatic sign-in failed. Please sign in.",
          );
        }
      }

      try {
        const session = await firebaseSignIn(email, input.password);
        return await establishSession(session.idToken);
      } catch {
        // The backend already created both the Firebase user and the Argon2
        // hash in dual mode, so legacy login can still complete the flow.
        try {
          return await legacyLogin(email, input.password);
        } catch {
          throw new Error(
            "Your account was created, but automatic sign-in failed. Please sign in.",
          );
        }
      }
    },
    [establishSession, legacyLogin, usingFirebase],
  );

  const logout = useCallback(() => {
    if (usingFirebase) {
      // Best-effort: clear local state immediately, then revoke the Firebase
      // session. A network failure must not trap the user in the app.
      void firebaseSignOut().catch(() => undefined);
    }
    clearSession();
  }, [clearSession, usingFirebase]);

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<User> => {
      if (usingFirebase && input.new_password) {
        if (!input.current_password) {
          throw new Error("Current password is required to change your password.");
        }
        await firebaseChangePassword(
          input.current_password,
          input.new_password,
        );
      }

      // In Firebase-only mode the backend rejects password fields; the Firebase
      // client already performed the reauthenticated change above.
      const legacyPayload: ProfileUpdateInput = { full_name: input.full_name };
      if (
        input.new_password &&
        (getAuthMode() === "dual" || !usingFirebase)
      ) {
        legacyPayload.current_password = input.current_password;
        legacyPayload.new_password = input.new_password;
      }

      const updated =
        legacyPayload.full_name || legacyPayload.new_password
          ? await authApi.updateProfile(legacyPayload)
          : await authApi.me();
      setUser(updated);
      return updated;
    },
    [usingFirebase],
  );

  useEffect(() => {
    if (usingFirebase) {
      setStatus("initializing");
      let cancelled = false;
      let unsubscribe: () => void = () => undefined;
      try {
        unsubscribe = subscribeToFirebaseAuth((session) => {
          if (cancelled) {
            return;
          }
          if (!session) {
            // Keep a dual-mode legacy fallback session alive if one exists.
            if (getAuthMode() === "dual" && tokenStore.get()) {
              return;
            }
            clearSession();
            return;
          }
          tokenStore.set(session.idToken);
          authApi
            .me()
            .then((current) => {
              if (!cancelled) {
                setUser(current);
                setStatus("authenticated");
              }
            })
            .catch(() => {
              if (!cancelled) {
                clearSession();
              }
            });
        });
      } catch {
        clearSession();
      }
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }

    const token = tokenStore.get();
    if (!token) {
      setStatus("anonymous");
      return;
    }

    let cancelled = false;
    setStatus("initializing");
    authApi
      .me()
      .then((current) => {
        if (!cancelled) {
          setUser(current);
          setStatus("authenticated");
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSession();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession, usingFirebase]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Ignore duplicate 401s once the in-memory token has been cleared.
      if (!tokenStore.get()) {
        return;
      }
      if (usingFirebase) {
        // The backend rejected this session (for example the account became
        // inactive); end the Firebase client session as well.
        void firebaseSignOut().catch(() => undefined);
      }
      clearSession();
      toast({
        title: "Session expired",
        description: "Please sign in again to continue.",
        variant: "error",
      });
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession, toast, usingFirebase]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated" && user !== null,
      isAdmin:
        status === "authenticated" &&
        user?.role === "admin" &&
        !user?.is_demo,
      isDemo: Boolean(user?.is_demo),
      login,
      register,
      logout,
      updateProfile,
    }),
    [user, status, login, register, logout, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
