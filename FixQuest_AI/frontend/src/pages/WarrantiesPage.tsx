import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Pencil,
  Plus,
  SearchX,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardTitle } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { WarrantyFormDialog } from "../components/warranties/WarrantyFormDialog";
import {
  WarrantyStatusBadge,
  warrantyExpiryLabel,
  warrantyStatusMeta,
} from "../components/warranties/warrantyMeta";
import { ApiError } from "../lib/api/client";
import { appliancesApi, warrantiesApi } from "../lib/api/endpoints";
import type { Appliance, Page, Warranty } from "../lib/api/types";
import {
  addDaysIsoDate,
  formatDateOnly,
  todayIsoDate,
} from "../lib/utils/date";

const PAGE_SIZE = 10;
const EXPIRING_WINDOW_DAYS = 30;

const emptyPage: Page<Warranty> = {
  items: [],
  page: 1,
  page_size: PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function WarrantiesPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<Warranty[]>([]);
  const [pageData, setPageData] = useState<Page<Warranty>>(emptyPage);
  const [page, setPage] = useState(1);
  const [applianceFilter, setApplianceFilter] = useState("");
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [appliances, setAppliances] = useState<Appliance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Warranty | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Warranty | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const expiryLimit = useMemo(
    () => addDaysIsoDate(todayIsoDate(), EXPIRING_WINDOW_DAYS),
    [],
  );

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

    warrantiesApi
      .list({
        page,
        page_size: PAGE_SIZE,
        appliance_id: applianceFilter || undefined,
        expiring_before: expiringOnly ? expiryLimit : undefined,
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
            messageOf(cause, "Unable to load warranties. Please try again."),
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
  }, [page, applianceFilter, expiringOnly, expiryLimit, refreshKey]);

  const filtersActive = Boolean(applianceFilter || expiringOnly);

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (warranty: Warranty) => {
    setEditing(warranty);
    setFormOpen(true);
  };

  const handleSaved = (_warranty: Warranty, created: boolean) => {
    if (created) {
      setApplianceFilter("");
      setExpiringOnly(false);
      setPage(1);
    }
    refresh();
  };

  const requestDelete = (warranty: Warranty) => {
    setDeleteTarget(warranty);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await warrantiesApi.remove(deleteTarget.id);
      toast({
        title: "Warranty deleted",
        description: "The warranty was removed from your records.",
        variant: "success",
      });
      setDeleteTarget(null);
      if (items.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        refresh();
      }
    } catch (cause) {
      setDeleteError(
        messageOf(cause, "Unable to delete this warranty. Please try again."),
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const clearFilters = () => {
    setApplianceFilter("");
    setExpiringOnly(false);
    setPage(1);
  };

  const summary = useMemo(() => {
    if (loading) {
      return "Loading warranties…";
    }
    const noun = pageData.total === 1 ? "warranty" : "warranties";
    const suffix = expiringOnly
      ? ` ending by ${formatDateOnly(expiryLimit)}`
      : applianceFilter
        ? " for the selected appliance"
        : "";
    return `${pageData.total} ${noun}${suffix}`;
  }, [loading, pageData.total, expiringOnly, expiryLimit, applianceFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Coverage"
        title="Warranties"
        description="Track provider details, coverage dates, and document metadata. Status badges are derived from the coverage dates."
        actions={
          <Button onClick={openCreate}>
            <Plus aria-hidden="true" className="size-4" />
            Add warranty
          </Button>
        }
      />

      <div className="rounded-card border border-line bg-surface p-4 shadow-soft">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_16rem_auto]">
          <div>
            <label
              htmlFor="warranty-appliance-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Appliance
            </label>
            <Select
              id="warranty-appliance-filter"
              value={applianceFilter}
              onChange={(event) => {
                setApplianceFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All appliances</option>
              {appliances.map((appliance) => (
                <option key={appliance.id} value={appliance.id}>
                  {appliance.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="warranty-expiry-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Coverage window
            </label>
            <Select
              id="warranty-expiry-filter"
              value={expiringOnly ? "30" : ""}
              onChange={(event) => {
                setExpiringOnly(event.target.value === "30");
                setPage(1);
              }}
            >
              <option value="">All coverage dates</option>
              <option value="30">
                Ends by {formatDateOnly(expiryLimit)}
              </option>
            </Select>
          </div>

          <div className="flex items-end">
            {filtersActive ? (
              <Button variant="ghost" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          The coverage window filter includes already-expired records up to that
          date. Status is always provided by the backend from the saved dates.
        </p>
      </div>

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
        <Alert variant="danger" title="Could not load warranties">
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
            title="No warranties match these filters"
            description="Try another appliance or clear the coverage window filter."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<ShieldCheck aria-hidden="true" className="size-6" />}
            title="No warranties yet"
            description="Add coverage details to keep policy dates and provider information in one place."
            action={
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" className="size-4" />
                Add warranty
              </Button>
            }
          />
        )
      ) : !error ? (
        <ul className="space-y-3">
          {items.map((warranty) => (
            <li key={warranty.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <WarrantyStatusBadge status={warranty.status} />
                      <Badge variant="neutral">
                        {warranty.appliance_snapshot?.name ?? "Unlinked record"}
                      </Badge>
                    </div>
                    <CardTitle className="text-base">
                      {warranty.provider_name}
                    </CardTitle>
                    <p className="text-xs leading-5 text-muted">
                      {warranty.policy_number
                        ? `Policy ${warranty.policy_number} · `
                        : ""}
                      {formatDateOnly(warranty.starts_on)} –{" "}
                      {formatDateOnly(warranty.expires_on)}
                    </p>
                    <p className="text-sm leading-6 text-ink-soft">
                      {warrantyExpiryLabel(warranty)}
                      {warranty.status === "active" ||
                      warranty.status === "expiring_soon"
                        ? ` · ${warrantyStatusMeta[warranty.status].description}`
                        : ""}
                    </p>
                    {warranty.coverage_summary ? (
                      <p className="line-clamp-2 text-sm leading-6 text-ink-soft">
                        {warranty.coverage_summary}
                      </p>
                    ) : null}
                    {!warranty.document ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        <FileWarning aria-hidden="true" className="size-3.5" />
                        No document metadata · uploads unavailable
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    <Link
                      to={`/app/warranties/${warranty.id}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      <CalendarDays aria-hidden="true" className="size-4" />
                      Details
                    </Link>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openEdit(warranty)}
                      aria-label={`Edit ${warranty.provider_name}`}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      Edit
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-danger hover:border-danger/40 hover:bg-danger-soft/40"
                      onClick={() => requestDelete(warranty)}
                      aria-label={`Delete ${warranty.provider_name}`}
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
          aria-label="Warranty pages"
          className="flex items-center justify-between gap-3"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page >= pageData.total_pages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}

      <WarrantyFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        warranty={editing}
        appliances={appliances}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={confirmDelete}
        title="Delete this warranty?"
        description={deleteTarget?.provider_name}
        confirmLabel="Delete warranty"
        variant="danger"
        loading={deleteLoading}
        error={deleteError}
      >
        <p>
          This removes the warranty from your records and stops future in-app
          expiry reminders for it. Existing notifications remain as a
          historical record.
        </p>
      </ConfirmDialog>
    </div>
  );
}
