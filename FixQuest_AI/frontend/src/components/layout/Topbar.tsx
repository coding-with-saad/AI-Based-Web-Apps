import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Menu, Sparkles } from "lucide-react";

import { UserMenu } from "../auth/UserMenu";
import { useNotificationCenter } from "../../lib/notifications/NotificationCenterContext";
import { MobileNav } from "./MobileNav";
import { pageTitles } from "./nav";

function currentTitle(pathname: string): string {
  return (
    pageTitles.find(
      (entry) =>
        pathname === entry.match || pathname.startsWith(`${entry.match}/`),
    )?.title ?? "FixQuest AI"
  );
}

export function Topbar() {
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const { unreadCount, refreshUnreadCount } = useNotificationCenter();
  const firstPathRender = useRef(true);

  useEffect(() => {
    if (firstPathRender.current) {
      firstPathRender.current = false;
      return;
    }
    void refreshUnreadCount();
  }, [location.pathname, refreshUnreadCount]);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className="grid size-10 place-items-center rounded-control border border-line bg-surface text-ink-soft transition-colors hover:bg-surface-muted lg:hidden"
            aria-label="Open navigation"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>

          <Link to="/app" className="flex items-center gap-2 lg:hidden">
            <span className="grid size-8 place-items-center rounded-control bg-brand text-white">
              <Sparkles aria-hidden="true" className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">FixQuest AI</span>
          </Link>

          <div className="hidden min-w-0 flex-1 lg:block">
            <p className="truncate text-sm font-semibold tracking-tight text-ink">
              {currentTitle(location.pathname)}
            </p>
            <p className="truncate text-xs text-muted">Calm, organized home care</p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/app/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
              className="relative grid size-10 place-items-center rounded-control border border-line bg-surface text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <Bell aria-hidden="true" className="size-5" />
              {unreadCount > 0 ? (
                <span
                  data-testid="notification-unread-badge"
                  className="absolute -right-1 -top-1 min-w-5 rounded-full bg-danger px-1 py-0.5 text-center text-[0.65rem] font-semibold leading-none text-white"
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
            <UserMenu />
          </div>
        </div>
      </header>
      <MobileNav open={navOpen} onClose={() => setNavOpen(false)} />
    </>
  );
}
