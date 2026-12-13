import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  CalendarCheck2,
  Clock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  WashingMachine,
} from "lucide-react";

import { ApplianceIcon, catalogLine, categoryLabel } from "../components/appliances/applianceMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { SkeletonCard } from "../components/ui/Skeleton";
import { diagnosesApi, appliancesApi, maintenanceApi, warrantiesApi } from "../lib/api/endpoints";
import type {
  Appliance,
  Diagnosis,
  MaintenanceTask,
  Page,
  Urgency,
  Warranty,
} from "../lib/api/types";
import { useAuth } from "../lib/auth/AuthContext";
import { addDaysIsoDate, formatDateOnly, formatDateTime, todayIsoDate } from "../lib/utils/date";

const DUE_SOON_DAYS = 7;
const WARRANTY_WINDOW_DAYS = 30;

interface DashboardData {
  activeAppliances: Page<Appliance>;
  archivedAppliances: Page<Appliance>;
  pendingMaintenance: Page<MaintenanceTask>;
  maintenanceDueSoon: number;
  maintenanceOverdue: number;
  warranties: Page<Warranty>;
  expiringWarranties: Page<Warranty>;
  expiredWarranties: Page<Warranty>;
  recentDiagnoses: Page<Diagnosis>;
}

function firstName(fullName: string | undefined): string {
  return fullName?.trim().split(/\s+/)[0] || "there";
}

function urgencyBadge(urgency: Urgency) {
  switch (urgency) {
    case "emergency":
      return <Badge variant="danger">Emergency</Badge>;
    case "high":
      return <Badge variant="warning">High urgency</Badge>;
    case "medium":
      return <Badge variant="info">Medium urgency</Badge>;
    default:
      return <Badge variant="neutral">Low urgency</Badge>;
  }
}

function dueLabel(task: MaintenanceTask): string {
  if (task.is_overdue) {
    const days = Math.abs(task.days_until_due);
    return `${days} ${days === 1 ? "day" : "days"} overdue`;
  }
  if (task.days_until_due === 0) {
    return "Due today";
  }
  return `${task.days_until_due} ${task.days_until_due === 1 ? "day" : "days"} left`;
}

function snapshotName(snapshot: { name: string } | null): string {
  return snapshot?.name?.trim() || "Unlinked record";
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);

    const today = todayIsoDate();
    const dueSoonLimit = addDaysIsoDate(today, DUE_SOON_DAYS);
    const yesterday = addDaysIsoDate(today, -1);
    const warrantyLimit = addDaysIsoDate(today, WARRANTY_WINDOW_DAYS);

    Promise.all([
      appliancesApi.list({ page: 1, page_size: 4, status: "active" }),
      appliancesApi.list({ page: 1, page_size: 1, status: "retired" }),
      maintenanceApi.list({ page: 1, page_size: 5, status: "pending" }),
      maintenanceApi.list({
        page: 1,
        page_size: 1,
        status: "pending",
        due_before: dueSoonLimit,
      }),
      maintenanceApi.list({
        page: 1,
        page_size: 1,
        status: "pending",
        due_before: yesterday,
      }),
      warrantiesApi.list({ page: 1, page_size: 1 }),
      warrantiesApi.list({ page: 1, page_size: 3, expiring_before: warrantyLimit }),
      warrantiesApi.list({ page: 1, page_size: 1, expiring_before: yesterday }),
      diagnosesApi.list({ page: 1, page_size: 4 }),
    ])
      .then(
        ([
          activeAppliances,
          archivedAppliances,
          pendingMaintenance,
          dueSoonPage,
          overduePage,
          warranties,
          expiringWarranties,
          expiredWarranties,
          recentDiagnoses,
        ]) => {
          if (!current) {
            return;
          }
          setData({
            activeAppliances,
            archivedAppliances,
            pendingMaintenance,
            maintenanceDueSoon: Math.max(
              0,
              dueSoonPage.total - overduePage.total,
            ),
            maintenanceOverdue: overduePage.total,
            warranties,
            expiringWarranties,
            expiredWarranties,
            recentDiagnoses,
          });
        },
      )
      .catch(() => {
        if (current) {
          setData(null);
          setError(
            "Unable to load your workspace summary. Check your connection and try again.",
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
  }, [reloadKey]);

  const totals = useMemo(() => {
    if (!data) {
      return null;
    }
    return {
      active: data.activeAppliances.total,
      archived: data.archivedAppliances.total,
      pending: data.pendingMaintenance.total,
      dueSoon: data.maintenanceDueSoon,
      overdue: data.maintenanceOverdue,
      warranties: data.warranties.total,
      expiring: Math.max(
        0,
        data.expiringWarranties.total - data.expiredWarranties.total,
      ),
      diagnoses: data.recentDiagnoses.total,
    };
  }, [data]);

  const firstRun =
    !loading &&
    !error &&
    totals !== null &&
    totals.active === 0 &&
    totals.archived === 0 &&
    totals.pending === 0 &&
    totals.warranties === 0 &&
    totals.diagnoses === 0;

  const statValue = (value: number | undefined) =>
    loading || !data ? "—" : (value ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title={`Welcome back, ${firstName(user?.full_name)}`}
        description="A calm starting point for your appliance records, care planning, and guidance."
        actions={
          <Link to="/app/appliances?new=1" className={buttonClasses()}>
            <Sparkles aria-hidden="true" className="size-4" />
            Add appliance
          </Link>
        }
      />

      {error ? (
        <Alert variant="danger" title="Summary unavailable">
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

      <section aria-label="Workspace summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active appliances"
          value={statValue(totals?.active)}
          meta={
            data && !loading
              ? `${totals?.archived ?? 0} archived`
              : "Included in your active inventory"
          }
          icon={<WashingMachine aria-hidden="true" className="size-5" />}
        />
        <StatCard
          label="Upcoming maintenance"
          value={statValue(totals?.dueSoon)}
          meta={
            data && !loading
              ? `${totals?.overdue ?? 0} overdue · ${totals?.pending ?? 0} pending`
              : `Due within ${DUE_SOON_DAYS} days`
          }
          icon={<CalendarCheck2 aria-hidden="true" className="size-5" />}
        />
        <StatCard
          label="Warranties tracked"
          value={statValue(totals?.warranties)}
          meta={
            data && !loading
              ? `${totals?.expiring ?? 0} expiring within ${WARRANTY_WINDOW_DAYS} days`
              : "Coverage records you have added"
          }
          icon={<ShieldCheck aria-hidden="true" className="size-5" />}
        />
        <StatCard
          label="Diagnoses recorded"
          value={statValue(totals?.diagnoses)}
          meta={
            data && data.recentDiagnoses.items.length > 0
              ? `Latest ${formatDateTime(data.recentDiagnoses.items[0]?.created_at)}`
              : "Advisory guidance history"
          }
          icon={<Stethoscope aria-hidden="true" className="size-5" />}
        />
      </section>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : firstRun ? (
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <EmptyState
              icon={<Sparkles aria-hidden="true" className="size-6" />}
              title="Set up your home care workspace"
              description="Add your first appliance to unlock a useful inventory. Maintenance tasks, warranty records, and diagnosis history will appear here as you create them."
              action={
                <Link to="/app/appliances?new=1" className={buttonClasses({ size: "sm" })}>
                  Add your first appliance
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : error ? null : data ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Recently added appliances</CardTitle>
                  <CardDescription>Your newest active records.</CardDescription>
                </div>
                <WashingMachine aria-hidden="true" className="size-5 text-brand" />
              </CardHeader>
              <CardContent>
                {data.activeAppliances.items.length === 0 ? (
                  <EmptyState
                    compact
                    title="No active appliances yet"
                    description="Add an appliance to start building your home inventory."
                    action={
                      <Link to="/app/appliances?new=1" className={buttonClasses({ size: "sm" })}>
                        Add appliance
                      </Link>
                    }
                  />
                ) : (
                  <ul className="space-y-2">
                    {data.activeAppliances.items.map((appliance) => (
                      <li key={appliance.id}>
                        <Link
                          to={`/app/appliances/${appliance.id}`}
                          className="flex items-start gap-3 rounded-control border border-line bg-canvas p-3 transition-colors hover:border-brand/30 hover:bg-brand-soft/30"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                            <ApplianceIcon category={appliance.category} className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-ink">
                              {appliance.name}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {categoryLabel(appliance.category)} ·{" "}
                              {catalogLine(appliance.brand, appliance.model)}
                            </span>
                            {appliance.location ? (
                              <span className="mt-0.5 block truncate text-xs text-muted">
                                {appliance.location}
                              </span>
                            ) : null}
                          </span>
                          <ArrowRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to="/app/appliances"
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:text-brand-strong"
                >
                  View all appliances
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Care queue</CardTitle>
                  <CardDescription>Pending tasks ordered by due date.</CardDescription>
                </div>
                <CalendarCheck2 aria-hidden="true" className="size-5 text-brand" />
              </CardHeader>
              <CardContent>
                {data.pendingMaintenance.items.length === 0 ? (
                  <EmptyState
                    compact
                    title="No pending maintenance"
                    description="Scheduled care tasks will appear here once maintenance is planned."
                  />
                ) : (
                  <ul className="space-y-2">
                    {data.pendingMaintenance.items.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-control border border-line bg-canvas p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-ink">{task.title}</p>
                          {task.is_overdue ? (
                            <Badge variant="danger">Overdue</Badge>
                          ) : task.is_upcoming ? (
                            <Badge variant="warning">Due soon</Badge>
                          ) : (
                            <Badge variant="neutral">Scheduled</Badge>
                          )}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock aria-hidden="true" className="size-3.5" />
                            {formatDateOnly(task.due_date)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{dueLabel(task)}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Recent diagnoses</CardTitle>
                  <CardDescription>Your latest advisory guidance records.</CardDescription>
                </div>
                <Stethoscope aria-hidden="true" className="size-5 text-brand" />
              </CardHeader>
              <CardContent>
                {data.recentDiagnoses.items.length === 0 ? (
                  <EmptyState
                    compact
                    title="No diagnoses yet"
                    description="Advisory diagnosis history will appear here after your first symptom check."
                  />
                ) : (
                  <ul className="space-y-2">
                    {data.recentDiagnoses.items.map((diagnosis) => (
                      <li key={diagnosis.id}>
                        <Link
                          to={`/app/diagnoses/${diagnosis.id}`}
                          className="block rounded-control border border-line bg-canvas p-3 transition-colors hover:border-brand/30 hover:bg-brand-soft/30"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                              {diagnosis.input_summary}
                            </p>
                            {urgencyBadge(diagnosis.urgency)}
                          </div>
                          <p className="mt-1 text-xs text-muted">
                            {snapshotName(diagnosis.appliance_snapshot)} ·{" "}
                            {formatDateTime(diagnosis.created_at)}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to="/app/diagnoses"
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:text-brand-strong"
                >
                  View all diagnoses
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Warranty watch</CardTitle>
                  <CardDescription>
                    Coverage expiring within {WARRANTY_WINDOW_DAYS} days.
                  </CardDescription>
                </div>
                <ShieldCheck aria-hidden="true" className="size-5 text-brand" />
              </CardHeader>
              <CardContent>
                {data.expiringWarranties.items.length === 0 ? (
                  <EmptyState
                    compact
                    title="Nothing expiring soon"
                    description="Warranty records approaching their expiry date will appear here."
                  />
                ) : (
                  <ul className="space-y-2">
                    {data.expiringWarranties.items.map((warranty) => (
                      <li
                        key={warranty.id}
                        className="rounded-control border border-line bg-canvas p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                            {warranty.provider_name}
                          </p>
                          {warranty.status === "expired" ? (
                            <Badge variant="danger">Expired</Badge>
                          ) : warranty.status === "expiring_soon" ? (
                            <Badge variant="warning">Expiring soon</Badge>
                          ) : warranty.status === "not_started" ? (
                            <Badge variant="info">Not started</Badge>
                          ) : (
                            <Badge variant="success">Active</Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          {snapshotName(warranty.appliance_snapshot)} · Expires{" "}
                          {formatDateOnly(warranty.expires_on)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {data.archivedAppliances.total > 0 ? (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Archive aria-hidden="true" className="size-3.5" />
              {data.archivedAppliances.total} archived{" "}
              {data.archivedAppliances.total === 1 ? "appliance" : "appliances"} retained
              with their history.
            </p>
          ) : null}
        </>
      ) : null}

      <Alert variant="info" title="Advisory guidance, not a confirmed diagnosis">
        Appliance records feed future symptom guidance. AI-assisted troubleshooting is
        advisory, safety-screened server-side, and never a substitute for a qualified
        professional when a hazard is present.
      </Alert>
    </div>
  );
}
