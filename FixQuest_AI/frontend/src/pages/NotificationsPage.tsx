import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Search,
  SearchX,
  ShieldAlert,
} from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { Input, Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { notificationsApi } from "../lib/api/endpoints";
import type {
  AppNotification,
  NotificationType,
  Page,
} from "../lib/api/types";
import { useNotificationCenter } from "../lib/notifications/NotificationCenterContext";
import { formatDateTime } from "../lib/utils/date";
import { parsePage, useListQuery } from "../lib/utils/queryState";

const PAGE_SIZE = 10;

const emptyPage: Page<AppNotification> = {
  items: [],
  page: 1,
  page_size: PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

const typeMeta: Record<
  NotificationType,
  {
    label: string;
    badge: "warning" | "danger" | "info";
    icon: typeof CalendarClock;
  }
> = {
  maintenance_due: {
    label: "Maintenance due soon",
    badge: "warning",
    icon: CalendarClock,
  },
  overdue_maintenance: {
    label: "Maintenance overdue",
    badge: "danger",
    icon: AlertTriangle,
  },
  warranty_expiry: {
    label: "Warranty expiring",
    badge: "info",
    icon: ShieldAlert,
  },
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function NotificationsPage() {
  const { toast } = useToast();
  const { unreadCount, refreshUnreadCount, setUnreadCount } =
    useNotificationCenter();
  const { params, update } = useListQuery();
  const page = parsePage(params.get("page"));
  const search = params.get("search") ?? "";
  const unreadFilter = params.get("unread") ?? "";
  const typeFilter = (params.get("type") ?? "") as NotificationType | "";
  const [items, setItems] = useState<AppNotification[]>([]);
  const [pageData, setPageData] = useState<Page<AppNotification>>(emptyPage);
  const [searchInput, setSearchInput] = useState(search);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);
  const [readingIds, setReadingIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);

    notificationsApi
      .list({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        unread: unreadFilter === "unread" ? true : unreadFilter === "read" ? false : undefined,
        type: typeFilter || undefined,
      })
      .then((data) => {
        if (!current) {
          return;
        }
        setItems(data.items);
        setPageData(data);
        // Listing also generates eligible reminders, so refresh the shared
        // unread count after the server response.
        void refreshUnreadCount();
      })
      .catch((cause: unknown) => {
        if (current) {
          setItems([]);
          setError(
            messageOf(
              cause,
              "Unable to load notifications. Please try again.",
            ),
          );
        }
      })
      .finally(() => {
        if (current) {
          setLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [page, search, unreadFilter, typeFilter, refreshKey, refreshUnreadCount]);

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ search: searchInput.trim() || undefined });
  };

  const filtersActive = Boolean(search || unreadFilter || typeFilter);

  const clearFilters = () => {
    setSearchInput("");
    update({ search: undefined, unread: undefined, type: undefined });
  };

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  const handleMarkRead = async (notification: AppNotification) => {
    if (notification.is_read || readingIds.has(notification.id)) {
      return;
    }
    setReadingIds((current) => new Set(current).add(notification.id));
    try {
      const updated = await notificationsApi.markRead(notification.id);
      setItems((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      void refreshUnreadCount();
    } catch (cause) {
      toast({
        title: "Could not mark notification as read",
        description: messageOf(cause, "Please try again."),
        variant: "error",
      });
    } finally {
      setReadingIds((current) => {
        const next = new Set(current);
        next.delete(notification.id);
        return next;
      });
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) {
      return;
    }
    setMarkingAll(true);
    try {
      const result = await notificationsApi.markAllRead();
      const readAt = new Date().toISOString();
      setItems((current) =>
        current.map((item) =>
          item.is_read
            ? item
            : { ...item, is_read: true, read_at: item.read_at ?? readAt },
        ),
      );
      setUnreadCount(result.unread_count);
      void refreshUnreadCount();
      toast({
        title: "All caught up",
        description:
          result.updated === 1
            ? "1 notification marked as read."
            : `${result.updated} notifications marked as read.`,
        variant: "success",
      });
    } catch (cause) {
      toast({
        title: "Could not mark notifications as read",
        description: messageOf(cause, "Please try again."),
        variant: "error",
      });
    } finally {
      setMarkingAll(false);
    }
  };

  const summary = useMemo(() => {
    if (loading) {
      return "Loading notifications…";
    }
    const noun = pageData.total === 1 ? "notification" : "notifications";
    const unreadLabel = unreadCount === 1 ? "1 unread" : `${unreadCount} unread`;
    return `${pageData.total} ${noun} · ${unreadLabel}`;
  }, [loading, pageData.total, unreadCount]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="In-app reminders for maintenance due soon, overdue maintenance, and warranties nearing expiry. No email, SMS, or push messages are sent."
        actions={
          <Button
            variant="secondary"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0 || loading}
            loading={markingAll}
          >
            <CheckCheck aria-hidden="true" className="size-4" />
            Mark all as read
          </Button>
        }
      />

      <form
        className="rounded-card border border-line bg-surface p-4 shadow-soft"
        onSubmit={applySearch}
        role="search"
        aria-label="Filter notifications"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_11rem_13rem_auto]">
          <div>
            <label
              htmlFor="notification-search"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Search
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <Input
                id="notification-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search title or message"
                className="pl-9"
                maxLength={120}
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="notification-read-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Read state
            </label>
            <Select
              id="notification-read-filter"
              value={unreadFilter}
              onChange={(event) =>
                update({ unread: event.target.value || undefined })
              }
            >
              <option value="">All notifications</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </Select>
          </div>
          <div>
            <label
              htmlFor="notification-type-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Type
            </label>
            <Select
              id="notification-type-filter"
              value={typeFilter}
              onChange={(event) =>
                update({ type: event.target.value || undefined })
              }
            >
              <option value="">All types</option>
              <option value="maintenance_due">Maintenance due soon</option>
              <option value="overdue_maintenance">Maintenance overdue</option>
              <option value="warranty_expiry">Warranty expiring</option>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" variant="secondary">
              Search
            </Button>
            {filtersActive ? (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {summary}
        </p>
        {pageData.total_pages > 1 ? (
          <p className="text-xs text-muted">
            Page {pageData.page} of {pageData.total_pages}
          </p>
        ) : null}
      </div>

      {error ? (
        <Alert variant="danger" title="Could not load notifications">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : !error && items.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={<SearchX aria-hidden="true" className="size-6" />}
            title="No notifications match these filters"
            description="Try another search term or clear the read state and type filters."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Bell aria-hidden="true" className="size-6" />}
            title="No reminders right now"
            description="Invitations to act appear here when a pending maintenance task is due within 7 days, becomes overdue, or a warranty expires within 30 days."
          />
        )
      ) : !error ? (
        <ul className="space-y-3">
          {items.map((notification) => {
            const meta = typeMeta[notification.type];
            const Icon = meta.icon;
            const sourceLink =
              notification.source_type === "warranty"
                ? `/app/warranties/${notification.source_id}`
                : "/app/maintenance";
            return (
              <li key={notification.id}>
                <Card
                  className={
                    notification.is_read
                      ? "p-4 sm:p-5"
                      : "border-brand/30 bg-brand-soft/20 p-4 sm:p-5"
                  }
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 gap-3">
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-control bg-surface text-brand shadow-soft">
                        <Icon aria-hidden="true" className="size-4" />
                      </span>
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={meta.badge}>{meta.label}</Badge>
                          {!notification.is_read ? (
                            <Badge variant="brand">Unread</Badge>
                          ) : null}
                        </div>
                        <h2 className="text-base font-semibold tracking-tight text-ink">
                          {notification.title}
                        </h2>
                        <p className="text-sm leading-6 text-ink-soft">
                          {notification.message}
                        </p>
                        <p className="text-xs text-muted">
                          {formatDateTime(notification.created_at)}
                          {notification.is_read && notification.read_at
                            ? ` · Read ${formatDateTime(notification.read_at)}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Link
                        to={sourceLink}
                        className={buttonClasses({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        {notification.source_type === "warranty"
                          ? "View warranty"
                          : "View tasks"}
                      </Link>
                      {!notification.is_read ? (
                        <Button
                          size="sm"
                          onClick={() => handleMarkRead(notification)}
                          loading={readingIds.has(notification.id)}
                          aria-label={`Mark "${notification.title}" as read`}
                        >
                          Mark as read
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}

      {!loading && !error && pageData.total_pages > 1 ? (
        <nav
          aria-label="Notification pages"
          className="flex items-center justify-between gap-3"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page <= 1}
            onClick={() => update({ page: Math.max(1, page - 1) }, { resetPage: false })}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page >= pageData.total_pages}
            onClick={() => update({ page: page + 1 }, { resetPage: false })}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
