import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  FileText,
  Pencil,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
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
import type { Appliance, Warranty } from "../lib/api/types";
import { formatDateOnly, formatDateTime } from "../lib/utils/date";

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return "Size not recorded";
  }
  if (value < 1024) {
    return `${value} bytes`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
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
    <div className="flex gap-3 border-b border-line py-3 last:border-b-0">
      <span className="mt-0.5 shrink-0 text-muted">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-medium uppercase tracking-wide text-muted">
          {label}
        </dt>
        <dd className="mt-0.5 text-sm leading-6 text-ink">{value}</dd>
      </div>
    </div>
  );
}

export function WarrantyDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [warranty, setWarranty] = useState<Warranty | null>(null);
  const [appliances, setAppliances] = useState<Appliance[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setNotFound(false);

    warrantiesApi
      .get(id)
      .then((record) => {
        if (current) {
          setWarranty(record);
        }
      })
      .catch((cause: unknown) => {
        if (!current) {
          return;
        }
        setWarranty(null);
        if (cause instanceof ApiError && cause.status === 404) {
          setNotFound(true);
        } else {
          setError(
            messageOf(
              cause,
              "Unable to load this warranty. Check your connection and try again.",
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

  const refresh = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const openDelete = () => {
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const confirmDelete = async () => {
    if (!warranty) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await warrantiesApi.remove(warranty.id);
      toast({
        title: "Warranty deleted",
        description: "The warranty was removed from your records.",
        variant: "success",
      });
      setDeleteOpen(false);
      navigate("/app/warranties", { replace: true });
    } catch (cause) {
      setDeleteError(
        messageOf(cause, "Unable to delete this warranty. Please try again."),
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        to="/app/warranties"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-brand"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to warranties
      </Link>

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : notFound ? (
        <Alert variant="warning" title="Warranty not found">
          <div className="flex flex-wrap items-center gap-3">
            <span>This warranty does not exist or is not part of your records.</span>
            <Link
              to="/app/warranties"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              View warranties
            </Link>
          </div>
        </Alert>
      ) : error ? (
        <Alert variant="danger" title="Could not load warranty">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : warranty ? (
        <>
          <PageHeader
            eyebrow="Coverage"
            title={warranty.provider_name}
            description={warrantyExpiryLabel(warranty)}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => setFormOpen(true)}>
                  <Pencil aria-hidden="true" className="size-4" />
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  className="text-danger hover:border-danger/40 hover:bg-danger-soft/40"
                  onClick={openDelete}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Delete
                </Button>
              </div>
            }
          />

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <WarrantyStatusBadge status={warranty.status} />
            <span>{warrantyStatusMeta[warranty.status].description}</span>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle>Coverage details</CardTitle>
                <WarrantyStatusBadge status={warranty.status} />
              </CardHeader>
              <CardContent>
                <dl>
                  <DetailRow
                    icon={<ShieldCheck aria-hidden="true" className="size-4" />}
                    label="Provider"
                    value={warranty.provider_name}
                  />
                  <DetailRow
                    icon={<FileText aria-hidden="true" className="size-4" />}
                    label="Policy number"
                    value={warranty.policy_number?.trim() || "Not set"}
                  />
                  <DetailRow
                    icon={<CalendarDays aria-hidden="true" className="size-4" />}
                    label="Coverage period"
                    value={`${formatDateOnly(warranty.starts_on)} – ${formatDateOnly(
                      warranty.expires_on,
                    )}`}
                  />
                  <DetailRow
                    icon={<CalendarDays aria-hidden="true" className="size-4" />}
                    label="Status"
                    value={`${warrantyStatusMeta[warranty.status].label} · ${warrantyExpiryLabel(
                      warranty,
                    )}`}
                  />
                  <DetailRow
                    icon={<ShieldCheck aria-hidden="true" className="size-4" />}
                    label="Linked appliance"
                    value={
                      warranty.appliance_id ? (
                        <Link
                          to={`/app/appliances/${warranty.appliance_id}`}
                          className="font-medium text-brand hover:text-brand-strong"
                        >
                          {warranty.appliance_snapshot?.name ??
                            "View linked appliance"}
                        </Link>
                      ) : (
                        "No linked appliance"
                      )
                    }
                  />
                  <DetailRow
                    icon={<FileText aria-hidden="true" className="size-4" />}
                    label="Coverage summary"
                    value={
                      warranty.coverage_summary ? (
                        <span className="whitespace-pre-wrap">
                          {warranty.coverage_summary}
                        </span>
                      ) : (
                        "No coverage summary"
                      )
                    }
                  />
                </dl>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Document metadata</CardTitle>
                </CardHeader>
                <CardContent>
                  {warranty.document ? (
                    <dl className="space-y-3 text-sm">
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                          File name
                        </dt>
                        <dd className="mt-0.5 break-all text-ink">
                          {warranty.document.file_name}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                          Type
                        </dt>
                        <dd className="mt-0.5 text-ink">
                          {warranty.document.content_type || "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                          Size
                        </dt>
                        <dd className="mt-0.5 text-ink">
                          {formatBytes(warranty.document.size_bytes)}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-sm leading-6 text-muted">
                      No document metadata is stored for this warranty.
                    </p>
                  )}
                  <p className="mt-3 rounded-control bg-surface-muted px-3 py-2 text-xs leading-5 text-muted">
                    Uploads and downloads are not available. Only metadata can be
                    recorded by the backend contract; no file bytes are stored.
                  </p>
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
                      <dd className="mt-0.5 text-ink">
                        {formatDateTime(warranty.created_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                        Last updated
                      </dt>
                      <dd className="mt-0.5 text-ink">
                        {formatDateTime(warranty.updated_at)}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>

          <WarrantyFormDialog
            open={formOpen}
            onClose={() => setFormOpen(false)}
            warranty={warranty}
            appliances={appliances}
            onSaved={(saved) => setWarranty(saved)}
          />

          <ConfirmDialog
            open={deleteOpen}
            onClose={() => {
              if (!deleteLoading) {
                setDeleteOpen(false);
              }
            }}
            onConfirm={confirmDelete}
            title="Delete this warranty?"
            description={warranty.provider_name}
            confirmLabel="Delete warranty"
            variant="danger"
            loading={deleteLoading}
            error={deleteError}
          >
            <p>
              This removes the warranty from your records and stops future
              in-app expiry reminders for it. Existing notifications remain as a
              historical record.
            </p>
          </ConfirmDialog>
        </>
      ) : null}
    </div>
  );
}
