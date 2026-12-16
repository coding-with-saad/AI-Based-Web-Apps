import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { UrgencyBadge } from "../components/diagnoses/diagnosisMeta";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { ApiError } from "../lib/api/client";
import { appliancesApi, diagnosesApi } from "../lib/api/endpoints";
import type { Appliance, Diagnosis, Page, Urgency } from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";

const PAGE_SIZE = 10;

const emptyPage: Page<Diagnosis> = {
  items: [],
  page: 1,
  page_size: PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

const urgencyFilters: Array<{ value: Urgency | ""; label: string }> = [
  { value: "", label: "All urgency levels" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "emergency", label: "Emergency" },
];

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

function snapshotName(diagnosis: Diagnosis): string {
  return diagnosis.appliance_snapshot?.name?.trim() || "General inquiry";
}

export function DiagnosesPage() {
  const [items, setItems] = useState<Diagnosis[]>([]);
  const [pageData, setPageData] = useState<Page<Diagnosis>>(emptyPage);
  const [page, setPage] = useState(1);
  const [urgency, setUrgency] = useState<Urgency | "">("");
  const [applianceFilter, setApplianceFilter] = useState("");
  const [appliances, setAppliances] = useState<Appliance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const requestRef = useRef(0);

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
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    let current = true;
    setLoading(true);
    setError(null);

    diagnosesApi
      .list({
        page,
        page_size: PAGE_SIZE,
        urgency: urgency || undefined,
        appliance_id: applianceFilter || undefined,
      })
      .then((data) => {
        if (!current || requestRef.current !== requestId) {
          return;
        }
        setItems(data.items);
        setPageData(data);
      })
      .catch((cause: unknown) => {
        if (!current || requestRef.current !== requestId) {
          return;
        }
        setItems([]);
        setError(
          messageOf(cause, "Unable to load diagnosis history. Please try again."),
        );
      })
      .finally(() => {
        if (current && requestRef.current === requestId) {
          setLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [page, urgency, applianceFilter, refreshKey]);

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  const filtersActive = Boolean(urgency || applianceFilter);

  const summary = useMemo(() => {
    if (loading) {
      return "Loading diagnosis history…";
    }
    const suffixes = [
      urgency ? `at ${urgency} urgency` : "",
      applianceFilter ? "for the selected appliance" : "",
    ].filter(Boolean);
    return `${pageData.total} ${
      pageData.total === 1 ? "diagnosis" : "diagnoses"
    }${suffixes.length ? ` ${suffixes.join(" ")}` : ""}`;
  }, [loading, pageData.total, urgency, applianceFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="Diagnosis history"
        description="Reopen past advisory guidance, safety notices, and feedback records."
        actions={
          <Link to="/app/diagnoses/new" className={buttonClasses()}>
            <Plus aria-hidden="true" className="size-4" />
            New diagnosis
          </Link>
        }
      />

      <Alert variant="info" title="AI conversation retention">
        Only your latest 10 AI troubleshooting conversations are kept. Starting an
        11th conversation permanently removes the oldest one. Saved diagnosis
        records are not affected.
      </Alert>

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-soft">
        <div className="grid w-full gap-3 sm:grid-cols-3 lg:w-auto lg:grid-cols-[12rem_14rem_auto]">
          <div>
            <label
              htmlFor="diagnosis-urgency-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Filter by urgency
            </label>
            <Select
              id="diagnosis-urgency-filter"
              value={urgency}
              onChange={(event) => {
                setUrgency(event.target.value as Urgency | "");
                setPage(1);
              }}
            >
              {urgencyFilters.map((option) => (
                <option key={option.value || "all"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label
              htmlFor="diagnosis-appliance-filter"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Filter by appliance
            </label>
            <Select
              id="diagnosis-appliance-filter"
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
          <div className="flex items-end">
            {filtersActive ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setUrgency("");
                  setApplianceFilter("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted" aria-live="polite">
            {summary}
          </p>
          {pageData.total_pages > 1 ? (
            <p className="text-xs text-muted">
              Page {pageData.page} of {pageData.total_pages}
            </p>
          ) : null}
        </div>
      </div>

      {error ? (
        <Alert variant="danger" title="Could not load diagnosis history">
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
            icon={<Stethoscope aria-hidden="true" className="size-6" />}
            title="No diagnoses match these filters"
            description="Try a different urgency level or appliance, or view all diagnosis records."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setUrgency("");
                  setApplianceFilter("");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Stethoscope aria-hidden="true" className="size-6" />}
            title="No diagnoses yet"
            description="Describe a symptom to receive advisory, safety-screened guidance. Saved results appear here."
            action={
              <Link to="/app/diagnoses/new" className={buttonClasses({ size: "sm" })}>
                Start a diagnosis
              </Link>
            }
          />
        )
      ) : !error ? (
        <ul className="space-y-3">
          {items.map((diagnosis) => (
            <li key={diagnosis.id}>
              <Link to={`/app/diagnoses/${diagnosis.id}`} className="block">
                <Card className="p-4 transition-colors hover:border-brand/30 hover:bg-brand-soft/20 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="line-clamp-2 text-sm font-semibold leading-6 text-ink">
                        {diagnosis.input_summary}
                      </p>
                      <p className="text-xs text-muted">
                        {snapshotName(diagnosis)} · {formatDateTime(diagnosis.created_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {diagnosis.safety_flags.length > 0 ? (
                        <Badge variant="danger">
                          <ShieldAlert aria-hidden="true" className="size-3.5" />
                          Safety warning
                        </Badge>
                      ) : null}
                      {!diagnosis.ai_generated ? (
                        <Badge variant="info">Safety-only</Badge>
                      ) : null}
                      <UrgencyBadge urgency={diagnosis.urgency} />
                    </div>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {!loading && !error && pageData.total_pages > 1 ? (
        <nav aria-label="Diagnosis history pages" className="flex items-center justify-between gap-3">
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
    </div>
  );
}
