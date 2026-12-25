import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Search, SearchX } from "lucide-react";

import { ApplianceCard } from "../components/appliances/ApplianceCard";
import { ApplianceFormDialog } from "../components/appliances/ApplianceFormDialog";
import { categoryOptions, statusOptions } from "../components/appliances/applianceMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Input, Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { appliancesApi } from "../lib/api/endpoints";
import { parsePage, useListQuery } from "../lib/utils/queryState";
import type {
  Appliance,
  ApplianceCategory,
  ApplianceStatus,
  Page,
} from "../lib/api/types";

const PAGE_SIZE = 9;

const emptyPage: Page<Appliance> = {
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

export function AppliancesPage() {
  const { toast } = useToast();
  const { params, update } = useListQuery();
  const page = parsePage(params.get("page"));
  const status = (params.get("status") ?? "active") as ApplianceStatus;
  const category = (params.get("category") ?? "") as ApplianceCategory | "";
  const search = params.get("search") ?? "";
  const [items, setItems] = useState<Appliance[]>([]);
  const [pageData, setPageData] = useState<Page<Appliance>>(emptyPage);
  const [searchInput, setSearchInput] = useState(search);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Appliance | null>(null);
  const [actionTarget, setActionTarget] = useState<Appliance | null>(null);
  const [actionType, setActionType] = useState<"retire" | "restore">("retire");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const requestRef = useRef(0);

  useEffect(() => {
    if (params.get("new") === "1") {
      setEditing(null);
      setFormOpen(true);
    }
  }, [params]);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    let active = true;
    setLoading(true);
    setError(null);

    appliancesApi
      .list({
        page,
        page_size: PAGE_SIZE,
        status,
        category: category || undefined,
        search: search || undefined,
      })
      .then((data) => {
        if (!active || requestRef.current !== requestId) {
          return;
        }
        setItems(data.items);
        setPageData(data);
      })
      .catch((cause: unknown) => {
        if (!active || requestRef.current !== requestId) {
          return;
        }
        setItems([]);
        setError(messageOf(cause, "Unable to load your appliances. Please try again."));
      })
      .finally(() => {
        if (active && requestRef.current === requestId) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [page, status, category, search, refreshKey]);

  const filtersActive = Boolean(search || category || status !== "active");

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    if (params.get("new") === "1") {
      update({ new: undefined }, { resetPage: false });
    }
  };

  const openEdit = (appliance: Appliance) => {
    setEditing(appliance);
    setFormOpen(true);
  };

  const handleSaved = (_appliance: Appliance, created: boolean) => {
    if (created) {
      update({
        status: "active",
        category: undefined,
        search: undefined,
        page: undefined,
      });
      setSearchInput("");
    }
    refresh();
  };

  const requestAction = (appliance: Appliance, type: "retire" | "restore") => {
    setActionTarget(appliance);
    setActionType(type);
    setActionError(null);
  };

  const confirmAction = async () => {
    if (!actionTarget) {
      return;
    }
    setActionLoading(true);
    setActionError(null);
    try {
      if (actionType === "retire") {
        await appliancesApi.remove(actionTarget.id);
      } else {
        await appliancesApi.update(actionTarget.id, { status: "active" });
      }
      toast({
        title: actionType === "retire" ? "Appliance retired" : "Appliance restored",
        description:
          actionType === "retire"
            ? `${actionTarget.name} is archived. Its history is retained.`
            : `${actionTarget.name} is back in your active inventory.`,
        variant: "success",
      });
      setActionTarget(null);
      if (items.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        refresh();
      }
    } catch (cause) {
      setActionError(messageOf(cause, "Unable to update this appliance. Please try again."));
    } finally {
      setActionLoading(false);
    }
  };

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ search: searchInput.trim() || undefined });
  };

  const clearFilters = () => {
    setSearchInput("");
    update({
      status: "active",
      category: undefined,
      search: undefined,
      page: undefined,
    });
  };

  const summary = useMemo(() => {
    if (loading) {
      return "Loading appliances…";
    }
    const noun = pageData.total === 1 ? "appliance" : "appliances";
    const statusLabel = status === "active" ? "active" : "archived";
    const suffix = search ? ` matching "${search}"` : "";
    return `${pageData.total} ${statusLabel} ${noun}${suffix}`;
  }, [loading, pageData.total, status, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Appliances"
        description="Keep the equipment in your home organized, with the details that make future guidance and records useful."
        actions={
          <Button onClick={openCreate}>
            <Plus aria-hidden="true" className="size-4" />
            Add appliance
          </Button>
        }
      />

      <form
        className="rounded-card border border-line bg-surface p-4 shadow-soft"
        onSubmit={handleSearch}
        role="search"
        aria-label="Filter appliances"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem_10rem_auto]">
          <div>
            <label htmlFor="appliance-search" className="mb-1.5 block text-xs font-medium text-muted">
              Search by name, brand, or model
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <Input
                id="appliance-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search appliances"
                className="pl-9"
                maxLength={100}
              />
            </div>
          </div>

          <div>
            <label htmlFor="appliance-category-filter" className="mb-1.5 block text-xs font-medium text-muted">
              Category
            </label>
            <Select
              id="appliance-category-filter"
              value={category}
              onChange={(event) =>
                update({ category: event.target.value || undefined })
              }
            >
              <option value="">All categories</option>
              {categoryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor="appliance-status-filter" className="mb-1.5 block text-xs font-medium text-muted">
              Status
            </label>
            <Select
              id="appliance-status-filter"
              value={status}
              onChange={(event) =>
                update({ status: event.target.value as ApplianceStatus })
              }
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-end gap-2">
            <Button type="submit" variant="secondary" className="flex-1 lg:flex-none">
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
        <Alert variant="danger" title="Could not load appliances">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
      ) : !error && items.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={<SearchX aria-hidden="true" className="size-6" />}
            title="No appliances match these filters"
            description="Try a different search term, category, or status."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No appliances yet"
            description="Add your first appliance to start building a useful home inventory."
            action={
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" className="size-4" />
                Add appliance
              </Button>
            }
          />
        )
      ) : !error ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((appliance) => (
            <ApplianceCard
              key={appliance.id}
              appliance={appliance}
              onEdit={openEdit}
              onRetire={(item) => requestAction(item, "retire")}
              onRestore={(item) => requestAction(item, "restore")}
            />
          ))}
        </div>
      ) : null}

      {!loading && !error && pageData.total_pages > 1 ? (
        <nav aria-label="Appliance pages" className="flex items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={pageData.page <= 1}
            onClick={() => update({ page: Math.max(1, page - 1) > 1 ? Math.max(1, page - 1) : undefined }, { resetPage: false })}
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

      <ApplianceFormDialog
        open={formOpen}
        onClose={closeForm}
        appliance={editing}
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
        title={actionType === "retire" ? "Retire this appliance?" : "Restore this appliance?"}
        description={
          actionTarget
            ? `${actionTarget.name} · ${
                actionTarget.status === "retired" ? "Archived" : "Active"
              }`
            : undefined
        }
        confirmLabel={actionType === "retire" ? "Retire appliance" : "Restore appliance"}
        variant={actionType === "retire" ? "danger" : "primary"}
        loading={actionLoading}
        error={actionError}
      >
        <p>
          {actionType === "retire"
            ? "Retiring is a soft delete: it keeps the appliance, its history, and linked records. The appliance moves out of your active inventory and can be restored later."
            : "Restoring returns this appliance to your active inventory. Its existing history stays unchanged."}
        </p>
      </ConfirmDialog>
    </div>
  );
}
