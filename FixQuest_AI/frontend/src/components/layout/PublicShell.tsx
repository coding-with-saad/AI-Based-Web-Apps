import { Link, Outlet } from "react-router-dom";
import { Sparkles } from "lucide-react";

import { useAuth } from "../../lib/auth/AuthContext";

export function PublicShell() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lifted"
      >
        Skip to main content
      </a>
      <header className="border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-control bg-brand text-white shadow-soft">
              <Sparkles aria-hidden="true" className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">FixQuest AI</span>
          </Link>
          <nav aria-label="Account" className="ml-auto flex items-center gap-2">
            {isAuthenticated ? (
              <Link
                to="/app"
                className="inline-flex h-9 items-center rounded-control bg-brand px-3.5 text-sm font-medium text-white shadow-soft transition-colors hover:bg-brand-strong"
              >
                Open workspace
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex h-9 items-center rounded-control px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-9 items-center rounded-control bg-brand px-3.5 text-sm font-medium text-white shadow-soft transition-colors hover:bg-brand-strong"
                >
                  Create account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content">
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-6 text-xs leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>FixQuest AI — informational guidance, not professional service.</p>
          <Link to="/app" className="font-medium text-brand hover:text-brand-strong">
            Open your workspace
          </Link>
        </div>
      </footer>
    </div>
  );
}
