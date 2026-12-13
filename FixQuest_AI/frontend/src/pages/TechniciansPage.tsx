import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Wrench,
} from "lucide-react";

import { categoryLabel, categoryOptions } from "../components/appliances/applianceMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { TechnicianBadges } from "../components/technicians/technicianMeta";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { FormField, Input, Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { ApiError } from "../lib/api/client";
import { techniciansApi } from "../lib/api/endpoints";
import type { ApplianceCategory, Page, Technician } from "../lib/api/types";

const PAGE_SIZE = 9;

const emptyPage: Page<Technician> = {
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

export function TechniciansPage() {
  const [items, setItems] = useState<Technician[]>([]);
  const [pageData, setPageData] = useState<Page<Technician>>(emptyPage);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<ApplianceCategory | "">("");
  const [serviceArea, setServiceArea] = useState("");
  const [appliedCategory, setAppliedCategory] = useState<ApplianceCategory | "">("");
  const [appliedArea, setAppliedArea] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const filtersActive = appliedCategory !== "" || appliedArea.trim() !== "";

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);

    techniciansApi
      .list({
        page,
        page_size: PAGE_SIZE,
        category: appliedCategory || undefined,
        service_area: appliedArea || undefined,
      })
      .then((data) => {
        if (!current) {
          return;
        }
        setItems(data.items);
        setPageData(data);
      })
      .catch((cause: unknown) => {
        if (!current) {
          return;
        }
        setItems([]);
        setError(
          messageOf(cause, "Unable to load the technician directory. Please try again."),
        );
      })
      .finally(() => {
        if (current) {
          setLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [page, appliedCategory, appliedArea, reloadKey]);

  const summary = useMemo(() => {
    if (loading) {
      return "Loading published directory entries…";
    }
    if (pageData.total === 0) {
      return "No published entries to show.";
    }
    const start = (pageData.page - 1) * pageData.page_size + 1;
    const end = Math.min(pageData.page * pageData.page_size, pageData.total);
    return `Showing ${start}–${end} of ${pageData.total} published ${
      pageData.total === 1 ? "entry" : "entries"
    }.`;
  }, [loading, pageData]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedCategory(category);
    setAppliedArea(serviceArea.trim());
  }

  function clearFilters() {
    setCategory("");
    setServiceArea("");
    setAppliedCategory("");
    setAppliedArea("");
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Directory"
        title="Technicians"
        description="An informational directory of published service entries. FixQuest does not take bookings, confirm availability, quote prices, or guarantee certifications."
      />

      <Alert variant="info" title="Directory only, not a marketplace">
        Contact details are shown so you can reach an entry directly. No booking,
        scheduling, availability, price, rating, or certification guarantee is provided
        by FixQuest.
      </Alert>

      <Card className="p-5 sm:p-6">
        <form onSubmit={applyFilters} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <FormField id="directory-category" label="Service category">
              <Select
                id="directory-category"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as ApplianceCategory | "")
                }
              >
                <option value="">All categories</option>
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="directory-area" label="Service area">
              <Input
                id="directory-area"
                value={serviceArea}
                onChange={(event) => setServiceArea(event.target.value)}
                placeholder="City or region"
                maxLength={120}
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">
                <Search aria-hidden="true" className="size-4" />
                Search directory
              </Button>
              {filtersActive ? (
                <Button type="button" variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>
        </form>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {summary}
        </p>
        {filtersActive ? (
          <p className="text-xs text-muted">
            Filtered by{" "}
            {[
              appliedCategory ? categoryLabel(appliedCategory) : null,
              appliedArea ? `area “${appliedArea}”` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
      </div>

      {error ? (
        <Alert variant="danger" title="Directory unavailable">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setReloadKey((current) => current + 1)}
            >
              Try again
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : error ? null : items.length === 0 ? (
        <EmptyState
          icon={<Wrench aria-hidden="true" className="size-6" />}
          title={
            filtersActive
              ? "No directory entries match these filters"
              : "No published directory entries yet"
          }
          description={
            filtersActive
              ? "Try a different category or service area, or clear the filters."
              : "Published entries will appear here once administrators add them."
          }
          action={
            filtersActive ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((technician) => (
            <Card key={technician.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight text-ink">
                    {technician.name}
                  </h2>
                  {technician.business_name ? (
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {technician.business_name}
                    </p>
                  ) : null}
                </div>
                <span className="grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                  <Wrench aria-hidden="true" className="size-5" />
                </span>
              </div>

              <div className="mt-3">
                <TechnicianBadges technician={technician} />
              </div>

              {technician.is_demo && technician.demo_notice ? (
                <p className="mt-3 rounded-control bg-info-soft px-3 py-2 text-xs leading-5 text-ink-soft">
                  {technician.demo_notice}
                </p>
              ) : null}

              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex items-start gap-2">
                  <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
                  <div>
                    <dt className="sr-only">Service area</dt>
                    <dd className="text-ink-soft">{technician.service_area}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Wrench aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
                  <div>
                    <dt className="sr-only">Service categories</dt>
                    <dd className="text-ink-soft">
                      {technician.service_categories.length > 0
                        ? technician.service_categories
                            .map((value) => categoryLabel(value))
                            .join(", ")
                        : "Service categories not listed"}
                    </dd>
                  </div>
                </div>
                {technician.verification_status === "verified" &&
                technician.verified_at ? (
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-muted"
                    />
                    <div>
                      <dt className="sr-only">Verification recorded</dt>
                      <dd className="text-ink-soft">
                        Verification recorded by an administrator. This is a directory
                        state, not a certification guarantee.
                      </dd>
                    </div>
                  </div>
                ) : null}
              </dl>

              {technician.description ? (
                <p className="mt-3 line-clamp-4 text-sm leading-6 text-muted">
                  {technician.description}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                {technician.contact_phone ? (
                  <a
                    href={`tel:${technician.contact_phone.replace(/[^\d+]/g, "")}`}
                    aria-label={`Call ${technician.name}`}
                    className="inline-flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                  >
                    <Phone aria-hidden="true" className="size-4" />
                    Call
                  </a>
                ) : null}
                {technician.contact_email ? (
                  <a
                    href={`mailto:${technician.contact_email}`}
                    aria-label={`Email ${technician.name}`}
                    className="inline-flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                  >
                    <Mail aria-hidden="true" className="size-4" />
                    Email
                  </a>
                ) : null}
                {!technician.contact_phone && !technician.contact_email ? (
                  <p className="text-xs text-muted">
                    No contact details were published for this entry.
                  </p>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      {!loading && !error && pageData.total_pages > 1 ? (
        <nav
          className="flex flex-wrap items-center justify-between gap-3"
          aria-label="Technician directory pagination"
        >
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={pageData.page <= 1}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Previous
          </Button>
          <p className="text-sm text-muted">
            Page {pageData.page} of {pageData.total_pages}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setPage((current) => Math.min(pageData.total_pages, current + 1))
            }
            disabled={pageData.page >= pageData.total_pages}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}

      <Alert variant="warning" title="Verification meaning">
        “Verified listing” means an administrator recorded that state for this directory
        entry. It is not a certification, licence, insurance, or quality guarantee.
      </Alert>
    </div>
  );
}
