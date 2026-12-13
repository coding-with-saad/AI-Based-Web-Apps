import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { LoaderCircle } from "lucide-react";

import { useAuth } from "../../lib/auth/AuthContext";
import { ForbiddenPage } from "../../pages/ForbiddenPage";

export function AuthLoadingScreen() {
  return (
    <div
      className="grid min-h-screen place-items-center px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 text-sm font-medium text-muted">
        <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-brand" />
        Restoring your session…
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "initializing") {
    return <AuthLoadingScreen />;
  }
  if (status !== "authenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <>{children}</>;
}

export function RequireGuest({ children }: { children: ReactNode }) {
  const { status } = useAuth();

  if (status === "initializing") {
    return <AuthLoadingScreen />;
  }
  if (status === "authenticated") {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "initializing") {
    return <AuthLoadingScreen />;
  }
  if (status !== "authenticated" || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  if (user.role !== "admin") {
    return <ForbiddenPage />;
  }
  return <>{children}</>;
}
