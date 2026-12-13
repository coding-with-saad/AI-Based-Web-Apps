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
  const [status, setStatus] = useState<AuthStatus>(
    tokenStore.get() ? "initializing" : "anonymous",
  );

  const login = useCallback(
    async (input: { email: string; password: string }): Promise<User> => {
      const token = await authApi.login({
        email: input.email.trim(),
        password: input.password,
      });
      tokenStore.set(token.access_token);
      try {
        const current = await authApi.me();
        setUser(current);
        setStatus("authenticated");
        return current;
      } catch (error) {
        tokenStore.clear();
        setUser(null);
        setStatus("anonymous");
        throw error;
      }
    },
    [],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      full_name: string;
    }): Promise<User> => {
      await authApi.register({
        email: input.email.trim(),
        password: input.password,
        full_name: input.full_name.trim(),
      });
      try {
        return await login(input);
      } catch {
        throw new Error(
          "Your account was created, but automatic sign-in failed. Please sign in.",
        );
      }
    },
    [login],
  );

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus("anonymous");
  }, []);

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<User> => {
      const updated = await authApi.updateProfile(input);
      setUser(updated);
      return updated;
    },
    [],
  );

  useEffect(() => {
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
          tokenStore.clear();
          setUser(null);
          setStatus("anonymous");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Ignore duplicate 401s once the in-memory token has been cleared.
      if (!tokenStore.get()) {
        return;
      }
      tokenStore.clear();
      setUser(null);
      setStatus("anonymous");
      toast({
        title: "Session expired",
        description: "Please sign in again to continue.",
        variant: "error",
      });
    });
    return () => setUnauthorizedHandler(null);
  }, [toast]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated" && user !== null,
      isAdmin: status === "authenticated" && user?.role === "admin",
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
