import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, LogOut, UserRound } from "lucide-react";

import { useAuth } from "../../lib/auth/AuthContext";
import { Badge } from "../ui/Badge";
import { useToast } from "../ui/Toast";

export function UserMenu() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusFirstOnOpenRef = useRef(false);

  const menuItems = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );

  useEffect(() => {
    if (!open) {
      return;
    }
    if (focusFirstOnOpenRef.current) {
      focusFirstOnOpenRef.current = false;
      menuItems()[0]?.focus();
    }
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!user) {
    return null;
  }

  const initials = user.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  const handleLogout = () => {
    logout();
    setOpen(false);
    toast({
      title: "Signed out",
      description: "You have been signed out.",
      variant: "success",
    });
    navigate("/login", { replace: true });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") {
            return;
          }
          event.preventDefault();
          if (open) {
            menuItems()[0]?.focus();
          } else {
            focusFirstOnOpenRef.current = true;
            setOpen(true);
          }
        }}
        className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-brand/30 hover:text-ink"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.full_name}`}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[0.65rem] font-semibold text-brand-ink">
          {initials || "U"}
        </span>
        <span className="hidden max-w-32 truncate sm:inline">{user.full_name}</span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          onKeyDown={(event) => {
            const items = menuItems();
            if (items.length === 0) {
              return;
            }
            const index = items.indexOf(document.activeElement as HTMLElement);
            if (event.key === "ArrowDown") {
              event.preventDefault();
              items[(index + 1) % items.length].focus();
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              items[(index - 1 + items.length) % items.length].focus();
            } else if (event.key === "Home") {
              event.preventDefault();
              items[0].focus();
            } else if (event.key === "End") {
              event.preventDefault();
              items[items.length - 1].focus();
            }
          }}
          className="absolute right-0 top-12 z-40 w-64 rounded-card border border-line bg-surface p-2 shadow-lifted animate-rise"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{user.full_name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={user.role === "admin" ? "brand" : "neutral"}>
                {user.role === "admin" ? "Administrator" : "Member"}
              </Badge>
              {user.is_demo ? <Badge variant="warning">Demo account</Badge> : null}
              {!user.is_active ? <Badge variant="warning">Inactive</Badge> : null}
            </div>
          </div>
          <Link
            to="/app/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mt-1.5 flex items-center gap-2 rounded-control px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <UserRound aria-hidden="true" className="size-4 text-muted" />
            Profile
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            className="mt-0.5 flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft"
          >
            <LogOut aria-hidden="true" className="size-4" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
