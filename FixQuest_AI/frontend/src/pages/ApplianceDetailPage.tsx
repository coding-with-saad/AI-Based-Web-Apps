import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Hash,
  MapPin,
  Pencil,
  RotateCcw,
  StickyNote,
} from "lucide-react";

import { ApplianceFormDialog } from "../components/appliances/ApplianceFormDialog";
import {
  ApplianceIcon,
  catalogLine,
  categoryLabel,
  formatDateOnly,
} from "../components/appliances/applianceMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { appliancesApi } from "../lib/api/endpoints";
import type { Appliance } from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-sm text-ink">{value}</dd>
      </div>
    </div>
  );
}

export function ApplianceDetailPage() {
  const { id = "" } = useParams();
  const { toast } = useToast();
  const [appliance, setAppliance] = useState<Appliance | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [actionOpen, setActionOpen] = useState(false);
  const [actionType, setActionType] = useState<"retire" | "restore">("retire");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setNotFound(false);

    appliancesApi
      .get(id)
      .then((record) => {
        if (current) {
          setAppliance(record);
        }
      })
      .catch((cause: unknown) => {
        if (!current) {
          return;
        }
        setAppliance(null);
        if (cause instanceof ApiError && cause.status === 404) {
          setNotFound(true);
        } else {
          setError(
            messageOf(
              cause,
              "Unable to load this appliance. Check your connection and try again.",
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
  }, [id, reloadKey]);

  const refresh = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const openAction = (type: "retire" | "restore") => {
    setActionType(type);
    setActionError(null);
    setActionOpen(true);
  };

  const handleAction = async () => {
    if (!appliance) {
      return;
    }
    setActionLoading(true);
    setActionError(null);
    try {
      if (actionType === "retire") {
        await appliancesApi.remove(appliance.id);
        setAppliance({ ...appliance, status: "retired" });
      } else {
        const restored = await appliancesApi.update(appliance.id, { status: "active" });
        setAppliance(restored);
      }
      toast({
        title: actionType === "retire" ? "Appliance retired" : "Appliance restored",
        description:
          actionType === "retire"
            ? `${appliance.name} is archived. Its history is retained.`
            : `${appliance.name} is back in your active inventory.`,
        variant: "success",
      });
      setActionOpen(false);
    } catch (cause) {
      setActionError(
        messageOf(cause, "Unable to update this appliance. Please try again."),
      );
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        to="/app/appliances"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-brand"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to appliances
      </Link>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : notFound ? (
        <Alert variant="warning" title="Appliance not found">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              This appliance does not exist or is not part of your inventory.
            </span>
            <Link to="/app/appliances" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              View appliances
            </Link>
          </div>
        </Alert>
      ) : error ? (
        <Alert variant="danger" title="Could not load appliance">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : appliance ? (
        <>
          <PageHeader
            eyebrow={categoryLabel(appliance.category)}
            title={appliance.name}
            description={catalogLine(appliance.brand, appliance.model)}
            actions={
              <>
                <Button variant="secondary" onClick={() => setFormOpen(true)}>
                  <Pencil aria-hidden="true" className="size-4" />
                  Edit
                </Button>
                {appliance.status === "retired" ? (
                  <Button onClick={() => openAction("restore")}>
                    <RotateCcw aria-hidden="true" className="size-4" />
                    Restore
                  </Button>
                ) : (
                  <Button variant="danger" onClick={() => openAction("retire")}>
                    <Archive aria-hidden="true" className="size-4" />
                    Retire
                  </Button>
                )}
              </>
            }
          />

          <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle>Appliance details</CardTitle>
                {appliance.status === "retired" ? (
                  <Badge variant="warning">Archived</Badge>
                ) : (
                  <Badge variant="success">Active</Badge>
                )}
              </CardHeader>
              <CardContent>
                <dl>
                  <DetailRow
                    icon={<ApplianceIcon category={appliance.category} className="size-4" />}
                    label="Category"
                    value={categoryLabel(appliance.category)}
                  />
                  <DetailRow
                    icon={<Hash aria-hidden="true" className="size-4" />}
                    label="Brand and model"
                    value={catalogLine(appliance.brand, appliance.model)}
                  />
                  <DetailRow
                    icon={<Hash aria-hidden="true" className="size-4" />}
                    label="Serial number"
                    value={appliance.serial_number?.trim() || "Not set"}
                  />
                  <DetailRow
                    icon={<MapPin aria-hidden="true" className="size-4" />}
                    label="Location"
                    value={appliance.location?.trim() || "Not set"}
                  />
                  <DetailRow
                    icon={<CalendarDays aria-hidden="true" className="size-4" />}
                    label="Purchase date"
                    value={formatDateOnly(appliance.purchase_date)}
                  />
                  <DetailRow
                    icon={<StickyNote aria-hidden="true" className="size-4" />}
                    label="Notes"
                    value={
                      appliance.notes ? (
                        <span className="whitespace-pre-wrap">{appliance.notes}</span>
                      ) : (
                        "No notes"
                      )
                    }
                  />
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Record history</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                      Added
                    </dt>
                    <dd className="mt-0.5 text-ink">{formatDateTime(appliance.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                      Last updated
                    </dt>
                    <dd className="mt-0.5 text-ink">{formatDateTime(appliance.updated_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                      Record status
                    </dt>
                    <dd className="mt-1">
                      {appliance.status === "retired" ? (
                        <span className="text-warning">
                          Retired records keep their history and can be restored.
                        </span>
                      ) : (
                        <span className="text-muted">
                          Active records can be used for future guidance and care planning.
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {appliance ? (
        <>
          <ApplianceFormDialog
            open={formOpen}
            onClose={() => setFormOpen(false)}
            appliance={appliance}
            onSaved={(saved) => setAppliance(saved)}
          />

          <ConfirmDialog
            open={actionOpen}
            onClose={() => {
              if (!actionLoading) {
                setActionOpen(false);
              }
            }}
            onConfirm={handleAction}
            title={
              actionType === "retire"
                ? "Retire this appliance?"
                : "Restore this appliance?"
            }
            description={`${appliance.name} · ${
              appliance.status === "retired" ? "Archived" : "Active"
            }`}
            confirmLabel={
              actionType === "retire" ? "Retire appliance" : "Restore appliance"
            }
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
        </>
      ) : null}
    </div>
  );
}
