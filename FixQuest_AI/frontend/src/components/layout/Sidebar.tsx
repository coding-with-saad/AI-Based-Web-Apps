import { NavLink } from "react-router-dom";
import { Sparkles } from "lucide-react";

import { useAuth } from "../../lib/auth/AuthContext";
import { useNotificationCenter } from "../../lib/notifications/NotificationCenterContext";
import { cn } from "../../lib/utils/cn";
import { navGroups } from "./nav";

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { isAdmin } = useAuth();
  const { unreadCount } = useNotificationCenter();
  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || isAdmin),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-5">
      <NavLink
        to="/app"
        onClick={onNavigate}
        className="flex items-center gap-3 rounded-control px-2 py-1"
      >
        <span className="grid size-10 place-items-center rounded-control bg-brand text-white shadow-soft">
          <Sparkles aria-hidden="true" className="size-5" />
        </span>
        <span>
          <span className="block text-sm font-semibold tracking-tight text-ink">
            FixQuest AI
          </span>
          <span className="block text-xs text-muted">Home care workspace</span>
        </span>
      </NavLink>

      <nav aria-label="Main navigation" className="flex-1 space-y-6">
        {visibleGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-colors",
                          isActive
                            ? "bg-brand-soft text-brand-ink"
                            : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            aria-hidden="true"
                            className={cn(
                              "size-[1.1rem]",
                              isActive ? "text-brand" : "text-muted",
                            )}
                          />
                          <span className="flex-1">{item.label}</span>
                          {item.to === "/app/notifications" && unreadCount > 0 ? (
                            <span
                              className="rounded-full bg-brand px-1.5 py-0.5 text-[0.65rem] font-semibold leading-none text-white"
                              aria-label={`${unreadCount} unread notifications`}
                            >
                              {unreadCount > 99 ? "99+" : unreadCount}
                            </span>
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="rounded-card border border-line bg-canvas p-3">
        <p className="text-xs font-medium text-ink-soft">Guided, not a guarantee</p>
        <p className="mt-1 text-xs leading-5 text-muted">
          AI guidance is informational. Hazardous repairs belong with qualified
          professionals.
        </p>
      </div>
    </div>
  );
}
