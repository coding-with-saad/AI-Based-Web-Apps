import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  SkipForward,
  Trash2,
} from "lucide-react";

import { categoryLabel } from "../components/appliances/applianceMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { MaintenanceFormDialog } from "../components/maintenance/MaintenanceFormDialog";
import {
  DueBadge,
  MaintenanceStatusBadge,
  recurrenceLabel,
} from "../components/maintenance/maintenanceMeta";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card, CardTitle, StatCard } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Input, Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { useListQuery, parsePage } from "../lib/utils/queryState";
import { appliancesApi, maintenanceApi } from "../lib/api/endpoints";
import type {
  Appliance,
  MaintenanceStatus,
  MaintenanceTask,
  Page,
} from "../lib/api/types";
import {
  addDaysIsoDate,
  formatDateOnly,
  formatDateTime,
  todayIsoDate,
} from "../lib/utils/date";

const PAGE_SIZE = 10;
const DUE_SOON_DAYS = 7;

const emptyPage: Page<MaintenanceTask> = {
  items: [],
  page: 1,
  page_size: PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

type ActionType = "complete" | "skip" | "reopen";

interface TaskSummary {
  overdue: number;
  dueSoon: number;
  pending: number;
  completed: number;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function MaintenancePage() {
  const { toast } = useToast();
  const [items, setItems] = useState<MaintenanceTask[]>([]);
  const [pageData, setPageData] = useState<Page<MaintenanceTask>>(emptyPage);
  const { params, update } = useListQuery();
  const page = parsePage(params.get("page"));
  const status = (params.get("status") ?? "") as MaintenanceStatus | "";
  const applianceFilter = params.get("appliance_id") ?? "";
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const [snoozingId, setSnoozingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [appliances, setAppliances] = useState<Appliance[]>([]);

  const [summary, setSummary] = useState<TaskSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceTask | null>(null);
  const [prefillApplianceId, setPrefillApplianceId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    if (params.get("new") === "1") {
      setEditing(null);
      setPrefillApplianceId(params.get("appliance_id") ?? undefined);
      setFormOpen(true);
    }
  }, [params]);
  const [actionTarget, setActionTarget] = useState<MaintenanceTask | null>(null);
  const [actionType, setActionType] = useState<ActionType>("complete");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceTask | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    appliancesApi
      .list({ page: 1, page_size: 100, status: "active" })
      .then((data) => {
        if (current) {
          setAppliances(data.items);
        }
      })
      .catch(() => {
        if (current) {
          setAppliances([]);
        }
      });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);

    maintenanceApi
      .list({
        page,
        page_size: PAGE_SIZE,
        status: status || undefined,
        appliance_id: applianceFilter || undefined,
        search: search || undefined,
      })
      .then((data) => {
        if (current) {
          setItems(data.items);
          setPageData(data);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setItems([]);
          setError(
            messageOf(cause, "Unable to load maintenance tasks. Please try again."),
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
  }, [page, status, applianceFilter, search, refreshKey]);

  useEffect(() => {
    let current = true;
    setSummaryLoading(true);

    const today = todayIsoDate();
    const yesterday = addDaysIsoDate(today, -1);
    const dueSoonLimit = addDaysIsoDate(today, DUE_SOON_DAYS);

    Promise.all([
      maintenanceApi.list({
        page: 1,
        page_size: 1,
        status: "pending",
        due_before: yesterday,
      }),
      maintenanceApi.list({
        page: 1,
        page_size: 1,
        status: "pending",
        due_before: dueSoonLimit,
      }),
      maintenanceApi.list({ page: 1, page_size: 1, status: "pending" }),
      maintenanceApi.list({ page: 1, page_size: 1, status: "completed" }),
    ])
      .then(([overduePage, soonPage, pendingPage, completedPage]) => {
        if (!current) {
          return;
        }
        setSummary({
          overdue: overduePage.total,
          dueSoon: Math.max(0, soonPage.total - overduePage.total),
          pending: pendingPage.total,
          completed: completedPage.total,
        });
      })
      .catch(() => {
        if (current) {
          setSummary(null);
        }
      })
      .finally(() => {
        if (current) {
          setSummaryLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [refreshKey]);

  const filtersActive = Boolean(status || applianceFilter || search);

  const setPage = useCallback(
    (value: number) => update({ page: value > 1 ? value : undefined }, { resetPage: false }),
    [update],
  );

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ search: searchInput.trim() || undefined });
  };

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  const applianceName = useCallback(
    (applianceId: string | null) => {
      if (!applianceId) {
        return "No linked appliance";
      }
      return (
        appliances.find((appliance) => appliance.id === applianceId)?.name ??
        "Appliance record unavailable"
      );
    },
    [appliances],
  );

  const openCreate = () => {
    setEditing(null);
    setPrefillApplianceId(undefined);
    setFormOpen(true);
  };

  const openEdit = (task: MaintenanceTask) => {
    setEditing(task);
    setFormOpen(true);
  };

  const handleSaved = (_task: MaintenanceTask, created: boolean) => {
    if (created) {
      update({
        status: undefined,
        appliance_id: undefined,
        search: undefined,
        page: undefined,
      });
      setSearchInput("");
    }
    refresh();
  };

  const requestAction = (task: MaintenanceTask, type: ActionType) => {
    setActionTarget(task);
    setActionType(type);
    setActionError(null);
  };

  const requestDelete = (task: MaintenanceTask) => {
    setDeleteTarget(task);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await maintenanceApi.remove(deleteTarget.id);
      toast({
        title: "Task deleted",
        description: "The maintenance task was removed from your plan.",
        variant: "success",
      });
      setDeleteTarget(null);
      if (items.length === 1 && page > 1) {
        setPage(Math.max(1, page - 1));
      } else {
        refresh();
      }
    } catch (cause) {
      setDeleteError(
        messageOf(cause, "Unable to delete this task. Please try again."),
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const confirmAction = async () => {
    if (!actionTarget) {
      return;
    }
    setActionLoading(true);
    setActionError(null);
    try {
      if (actionType === "complete") {
        await maintenanceApi.complete(actionTarget.id);
      } else {
        await maintenanceApi.update(actionTarget.id, {
          status: actionType === "skip" ? "skipped" : "pending",
        });
      }
      toast({
        title:
          actionType === "complete"
            ? "Task completed"
            : actionType === "skip"
              ? "Task skipped"
              : "Task reopened",
        description:
          actionType === "complete"
            ? "Completion is saved. Recurring tasks schedule their next occurrence."
            : actionType === "skip"
              ? "This occurrence is marked skipped."
              : "The task is back in your pending list.",
        variant: "success",
      });
      setActionTarget(null);
      if (items.length === 1 && page > 1) {
        setPage(Math.max(1, page - 1));
      } else {
        refresh();
      }
    } catch (cause) {
      setActionError(
        messageOf(cause, "Unable to update this task. Please try again."),
      );
    } finally {
      setActionLoading(false);
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    update({
      status: undefined,
      appliance_id: undefined,
      search: undefined,
      page: undefined,
    });
  };

  const handleSnooze = async (task: MaintenanceTask) => {
    setSnoozingId(task.id);
    try {
      await maintenanceApi.snooze(task.id);
      toast({
        title: "Task snoozed",
        description: `${task.title} is due again in 7 days.`,
        variant: "success",
      });
      refresh();
    } catch (cause) {
      toast({
        title: "Could not snooze this task",
        description: messageOf(cause, "Please try again."),
        variant: "error",
      });
    } finally {
      setSnoozingId(null);
    }
  };

  const summaryText = useMemo(() => {
    if (loading) {
      return "Loading maintenance tasks…";
    }
    const noun = pageData.total === 1 ? "task" : "tasks";
    const suffixes = [
      status ? `marked ${status}` : "",
      applianceFilter ? "for the selected appliance" : "",
      search ? `matching "${search}"` : "",
    ].filter(Boolean);
    return `${pageData.total} ${noun}${suffixes.length ? ` ${suffixes.join(" ")}` : ""}`;
  }, [loading, pageData.total, status, applianceFilter]);

  const actionCopy: Record<
    ActionType,
    {
      title: string;
      confirm: string;
      description: string | undefined;
      body: string;
    }
  > = {
    complete: {
      title: "Mark this task complete?",
      confirm: "Mark complete",
      description: actionTarget?.title,
      body:
        "Completion is saved immediately. If this task repeats, the next occurrence is created once from the due date.",
    },
    skip: {
      title: "Skip this occurrence?",
      confirm: "Skip task",
      description: actionTarget?.title,
      body:
        "The task stays in your history as skipped. You can reopen it later if you want to complete it.",
    },
    reopen: {
      title: "Reopen this task?",
      confirm: "Reopen task",
      description: actionTarget?.title,
      body:
        "The task returns to the pending list. Reopening does not create another recurring occurrence.",
    },
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Planning"
        title="Maintenance"
        description="Plan routine care with in-app due indicators. FixQuest AI does not send push, email, or SMS reminders."
        actions={
          <Button onClick={openCreate}>
            <Plus aria-hidden="true" className="size-4" />
            Add task
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryLoading ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-5" aria-hidden="true">
              <div className="space-y-3">
                <div className="h-3 w-1/2 animate-pulse-soft rounded bg-surface-muted" />
                <div className="h-7 w-1/3 animate-pulse-soft rounded bg-surface-muted" />
              </div>
            </Card>
          ))
        ) : summary ? (
          <>
            <StatCard
              label="Overdue"
              value={summary.overdue}
              meta="Pending tasks past their due date"
              icon={<AlertTriangle aria-hidden="true" className="size-5" />}
            />
            <StatCard
              label="Due within 7 days"
              value={summary.dueSoon}
              meta="Includes today, excludes overdue"
              icon={<CalendarClock aria-hidden="true" className="size-5" />}
            />
            <StatCard
              label="Pending"
              value={summary.pending}
              meta="Open tasks in your plan"
              icon={<ListChecks aria-hidden="true" className="size-5" />}
            />
            <StatCard
              label="Completed"
              value={summary.completed}
              meta="Finished occurrences"
              icon={<CheckCircle2 aria-hidden="true" className="size-5" />}
            />
          </>
        ) : (
          <Card className="p-5 sm:col-span-2 xl:col-span-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
              <span>Task summary is temporarily unavailable.</span>
              <Button variant="secondary" size="sm" onClick={refresh}>
                Retry summary
              </Button>
            </div>
          </Card>
        )}
      </div>

      <form
        className="rounded-card border border-line bg-surface p-4 shadow-soft"
        onSubmit={applySearch}
        role="search"
        aria-label="Filter maintenance tasks"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem_14rem_auto]">
          <div>
            <label
              htmlFor="maintenance-search"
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
                id="maintenance-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search title or description"
                className="pl-9"
                maxLength={120}
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="maintenance-status-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Status
            </label>
            <Select
              id="maintenance-status-filter"
              value={status}
              onChange={(event) =>
                update({ status: event.target.value || undefined })
              }
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="skipped">Skipped</option>
            </Select>
          </div>

          <div>
            <label
              htmlFor="maintenance-appliance-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Appliance
            </label>
            <Select
              id="maintenance-appliance-filter"
              value={applianceFilter}
              onChange={(event) =>
                update({ appliance_id: event.target.value || undefined })
              }
            >
              <option value="">All appliances</option>
              {appliances.map((appliance) => (
                <option key={appliance.id} value={appliance.id}>
                  {appliance.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-end gap-2">
            <Button type="submit" variant="secondary">
              Search
            </Button>
            {filtersActive ? (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          Due dates are calendar dates. Overdue and upcoming labels come from the
          server; no background notification is sent.
        </p>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {summaryText}
        </p>
        {pageData.total_pages > 1 ? (
          <p className="text-xs text-muted">
            Page {pageData.page} of {pageData.total_pages}
          </p>
        ) : null}
      </div>

      {error ? (
        <Alert variant="danger" title="Could not load maintenance tasks">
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
            title="No tasks match these filters"
            description="Try another status or appliance, or clear the filters to see the full plan."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<CalendarCheck2 aria-hidden="true" className="size-6" />}
            title="No maintenance tasks yet"
            description="Add routine upkeep like filter cleaning or a yearly inspection. Due indicators stay inside the app."
            action={
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" className="size-4" />
                Add task
              </Button>
            }
          />
        )
      ) : !error ? (
        <ul className="space-y-3">
          {items.map((task) => (
            <li key={task.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <DueBadge task={task} />
                      <MaintenanceStatusBadge status={task.status} />
                      {task.recurrence !== "none" ? (
                        <span className="text-xs text-muted">
                          Repeats {recurrenceLabel(task.recurrence).toLowerCase()}
                        </span>
                      ) : null}
                    </div>
                    <CardTitle className="text-base">{task.title}</CardTitle>
                    <p className="text-xs leading-5 text-muted">
                      Due {formatDateOnly(task.due_date)} ·{" "}
                      {applianceName(task.appliance_id)}
                      {task.category ? ` · ${categoryLabel(task.category)}` : ""}
                    </p>
                    {task.description ? (
                      <p className="line-clamp-2 text-sm leading-6 text-ink-soft">
                        {task.description}
                      </p>
                    ) : null}
                    {task.completed_at ? (
                      <p className="text-xs text-muted">
                        Completed {formatDateTime(task.completed_at)}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {task.status === "pending" ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => requestAction(task, "complete")}
                          aria-label={`Complete ${task.title}`}
                        >
                          <CheckCircle2 aria-hidden="true" className="size-4" />
                          Complete
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => requestAction(task, "skip")}
                          aria-label={`Skip ${task.title}`}
                        >
                          <SkipForward aria-hidden="true" className="size-4" />
                          Skip
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleSnooze(task)}
                          loading={snoozingId === task.id}
                          aria-label={`Snooze ${task.title} for 7 days`}
                        >
                          <CalendarClock aria-hidden="true" className="size-4" />
                          Snooze 7d
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => requestAction(task, "reopen")}
                        aria-label={`Reopen ${task.title}`}
                      >
                        <RotateCcw aria-hidden="true" className="size-4" />
                        Reopen
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openEdit(task)}
                      aria-label={`Edit ${task.title}`}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      Edit
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-danger hover:border-danger/40 hover:bg-danger-soft/40"
                      onClick={() => requestDelete(task)}
                      aria-label={`Delete ${task.title}`}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      {!loading && !error && pageData.total_pages > 1 ? (
        <nav
          aria-label="Maintenance task pages"
          className="flex items-center justify-between gap-3"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page <= 1}
            onClick={() => setPage(Math.max(1, page - 1))}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page >= pageData.total_pages}
            onClick={() => setPage(page + 1)}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}

      <MaintenanceFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setPrefillApplianceId(undefined);
          if (params.get("new") === "1") {
            update({ new: undefined, appliance_id: undefined }, { resetPage: false });
          }
        }}
        task={editing}
        initialApplianceId={prefillApplianceId}
        appliances={appliances}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={actionTarget !== null}
        onClose={() => {
          if (!actionLoading) {
            setActionTarget(null);
          }
        }}
        onConfirm={confirmAction}
        title={actionCopy[actionType].title}
        description={actionCopy[actionType].description}
        confirmLabel={actionCopy[actionType].confirm}
        loading={actionLoading}
        error={actionError}
      >
        <p>{actionCopy[actionType].body}</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={confirmDelete}
        title="Delete this maintenance task?"
        description={deleteTarget?.title}
        confirmLabel="Delete task"
        variant="danger"
        loading={deleteLoading}
        error={deleteError}
      >
        <p>
          This removes the task from your maintenance plan and history. Any
          existing in-app reminder for it remains in your notifications as a
          historical record; deleted tasks do not generate new reminders.
        </p>
      </ConfirmDialog>
    </div>
  );
}
