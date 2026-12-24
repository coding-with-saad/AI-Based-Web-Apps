import { Link, Outlet } from "react-router-dom";

import { NotificationCenterProvider } from "../../lib/notifications/NotificationCenterContext";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell() {
  return (
    <NotificationCenterProvider>
      <div className="min-h-screen lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lifted"
      >
        Skip to main content
      </a>

      <aside className="sticky top-0 hidden h-screen border-r border-line bg-surface lg:block">
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-col">
        <Topbar />
        <main
          id="main-content"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          <Outlet />
        </main>
        <footer className="border-t border-line px-4 py-5 text-xs leading-5 text-muted sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-6xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <p>FixQuest AI — informational home care guidance.</p>
            <Link to="/" className="font-medium text-brand hover:text-brand-strong">
              About this project
            </Link>
          </div>
        </footer>
      </div>
      </div>
    </NotificationCenterProvider>
  );
}
