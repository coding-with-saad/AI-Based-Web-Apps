import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  Archive,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  MessageSquareWarning,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  WashingMachine,
  Wrench,
} from "lucide-react";

import { categoryLabel } from "../components/appliances/applianceMeta";
import { AdminTechnicianDialog } from "../components/admin/AdminTechnicianDialog";
import { PageHeader } from "../components/layout/PageHeader";
import {
  TechnicianBadges,
  verificationLabel,
} from "../components/technicians/technicianMeta";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { Dialog } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { adminApi } from "../lib/api/endpoints";
import type {
  AdminStats,
  ApplianceCategory,
  AuditLog,
  Feedback,
  Page,
  ReviewStatus,
  Technician,
  User,
} from "../lib/api/types";
import { useAuth } from "../lib/auth/AuthContext";
import { formatDateTime } from "../lib/utils/date";
import { parsePage, useListQuery } from "../lib/utils/queryState";

type AdminTab = "overview" | "users" | "feedback" | "technicians" | "audit";

const PAGE_SIZE = 10;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

function emptyPage<T>(): Page<T> {
  return {
    items: [],
    page: 1,
    page_size: PAGE_SIZE,
    total: 0,
    total_pages: 0,
  };
}

function reviewBadge(status: ReviewStatus) {
  switch (status) {
    case "approved":
      return <Badge variant="success">Approved</Badge>;
    case "rejected":
      return <Badge variant="danger">Rejected</Badge>;
    default:
      return <Badge variant="warning">Pending review</Badge>;
  }
}

function Pagination({
  page,
  totalPages,
  onChange,
  label,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  label: string;
}) {
  if (totalPages <= 1) {
    return null;
  }
  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3"
      aria-label={label}
    >
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Previous
      </Button>
      <p className="text-sm text-muted">
        Page {page} of {totalPages}
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
      >
        Next
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </nav>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label={label}>
      <SkeletonCard />
      <SkeletonCard />
    </div>
  );
}

interface PanelProps {
  onMutated: () => void;
}

function UsersPanel({ onMutated }: PanelProps) {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<Page<User>>(emptyPage<User>());
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<"" | "user" | "admin">("");
  const [active, setActive] = useState<"" | "true" | "false">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [action, setAction] = useState<{
    kind: "role" | "status";
    user: User;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    adminApi
      .users({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        role: role || undefined,
        is_active: active === "" ? undefined : active === "true",
      })
      .then((response) => {
        if (current) {
          setData(response);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setData(emptyPage<User>());
          setError(messageOf(cause, "Unable to load users."));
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
  }, [page, search, role, active, reloadKey]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function confirmAction() {
    if (!action) {
      return;
    }
    setActing(true);
    setActionError(null);
    try {
      if (action.kind === "role") {
        await adminApi.updateUser(action.user.id, {
          role: action.user.role === "admin" ? "user" : "admin",
        });
        toast({ variant: "success", title: "User role updated" });
      } else {
        await adminApi.updateUser(action.user.id, {
          is_active: !action.user.is_active,
        });
        toast({
          variant: "success",
          title: action.user.is_active ? "User deactivated" : "User reactivated",
        });
      }
      setAction(null);
      setReloadKey((current) => current + 1);
      onMutated();
    } catch (cause) {
      setActionError(messageOf(cause, "Unable to update this user."));
    } finally {
      setActing(false);
    }
  }

  const isSelf = (user: User) => user.id === currentUser?.id;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Minimal user management</CardTitle>
          <CardDescription>
            Only id, email, name, role, status, and timestamps are exposed. Password
            hashes and tokens are never shown. Backend role checks remain authoritative.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={applySearch} className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
            <FormField id="admin-user-search" label="Search users">
              <Input
                id="admin-user-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Email or full name"
                maxLength={120}
              />
            </FormField>
            <FormField id="admin-user-role" label="Role">
              <Select
                id="admin-user-role"
                value={role}
                onChange={(event) => {
                  setPage(1);
                  setRole(event.target.value as "" | "user" | "admin");
                }}
              >
                <option value="">All roles</option>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </Select>
            </FormField>
            <FormField id="admin-user-active" label="Status">
              <Select
                id="admin-user-active"
                value={active}
                onChange={(event) => {
                  setPage(1);
                  setActive(event.target.value as "" | "true" | "false");
                }}
              >
                <option value="">All statuses</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </Select>
            </FormField>
            <Button type="submit">
              <Search aria-hidden="true" className="size-4" />
              Search
            </Button>
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="danger" title="Users unavailable">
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
        <LoadingState label="Loading users" />
      ) : error ? null : data.items.length === 0 ? (
        <EmptyState
          title="No users match these filters"
          description="Adjust the search or filters to see accounts."
        />
      ) : (
        <ul className="space-y-3">
          {data.items.map((user) => (
            <li key={user.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-ink">
                        {user.full_name}
                      </p>
                      <Badge variant={user.role === "admin" ? "brand" : "neutral"}>
                        {user.role === "admin" ? "Admin" : "User"}
                      </Badge>
                      <Badge variant={user.is_active ? "success" : "danger"}>
                        {user.is_active ? "Active" : "Inactive"}
                      </Badge>
                      {isSelf(user) ? <Badge variant="info">You</Badge> : null}
                    </div>
                    <p className="mt-1 truncate text-sm text-ink-soft">{user.email}</p>
                    <p className="mt-1 text-xs text-muted">
                      Joined {formatDateTime(user.created_at)} · User ID{" "}
                      <span className="font-mono">{user.id}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isSelf(user)}
                      onClick={() => {
                        setActionError(null);
                        setAction({ kind: "role", user });
                      }}
                    >
                      {user.role === "admin" ? "Demote to user" : "Make admin"}
                    </Button>
                    <Button
                      size="sm"
                      variant={user.is_active ? "danger" : "secondary"}
                      disabled={isSelf(user)}
                      onClick={() => {
                        setActionError(null);
                        setAction({ kind: "status", user });
                      }}
                    >
                      {user.is_active ? "Deactivate" : "Reactivate"}
                    </Button>
                  </div>
                </div>
                {isSelf(user) ? (
                  <p className="mt-2 text-xs text-muted">
                    You cannot change your own role or access from this screen.
                  </p>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error ? (
        <Pagination
          page={data.page}
          totalPages={data.total_pages}
          onChange={setPage}
          label="User pagination"
        />
      ) : null}

      <ConfirmDialog
        open={action !== null}
        title={
          action?.kind === "role"
            ? action.user.role === "admin"
              ? "Demote this admin to user?"
              : "Grant admin access?"
            : action?.user.is_active
              ? "Deactivate this account?"
              : "Reactivate this account?"
        }
        description={
          action?.kind === "role"
            ? `The database role for ${action?.user.email} will be updated. The backend rejects invalid self-demotion and last-admin removal attempts.`
            : `The account ${action?.user.email} will be ${
                action?.user.is_active ? "unable to sign in" : "able to sign in again"
              }.`
        }
        confirmLabel={
          action?.kind === "role"
            ? action.user.role === "admin"
              ? "Demote"
              : "Grant admin"
            : action?.user.is_active
              ? "Deactivate"
              : "Reactivate"
        }
        variant={action?.kind === "status" && action?.user.is_active ? "danger" : "primary"}
        loading={acting}
        error={actionError}
        onClose={() => {
          if (!acting) {
            setAction(null);
          }
        }}
        onConfirm={confirmAction}
      />
    </div>
  );
}

function FeedbackPanel({ onMutated }: PanelProps) {
  const { toast } = useToast();
  const { params, update } = useListQuery();
  const page = parsePage(params.get("page"));
  const status = (params.get("review_status") ?? "") as ReviewStatus | "";
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const [data, setData] = useState<Page<Feedback>>(emptyPage<Feedback>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [target, setTarget] = useState<Feedback | null>(null);
  const [decision, setDecision] = useState<"approved" | "rejected">("approved");
  const [note, setNote] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    adminApi
      .feedback({
        page,
        page_size: PAGE_SIZE,
        review_status: status || undefined,
        search: search || undefined,
      })
      .then((response) => {
        if (current) {
          setData(response);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setData(emptyPage<Feedback>());
          setError(messageOf(cause, "Unable to load feedback."));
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
  }, [page, status, search, reloadKey]);

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ search: searchInput.trim() || undefined });
  };

  const clearFilters = () => {
    setSearchInput("");
    update({ search: undefined, review_status: undefined });
  };

  const filtersActive = Boolean(search || status);

  function openReview(feedback: Feedback, nextDecision: "approved" | "rejected") {
    setTarget(feedback);
    setDecision(nextDecision);
    setNote(feedback.review_note ?? "");
    setReviewError(null);
  }

  async function submitReview() {
    if (!target) {
      return;
    }
    setReviewing(true);
    setReviewError(null);
    try {
      await adminApi.reviewFeedback(target.id, {
        decision,
        note: note.trim() || undefined,
      });
      toast({
        variant: "success",
        title: decision === "approved" ? "Feedback approved" : "Feedback rejected",
      });
      setTarget(null);
      setReloadKey((current) => current + 1);
      onMutated();
    } catch (cause) {
      setReviewError(messageOf(cause, "Unable to record this review."));
    } finally {
      setReviewing(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Feedback review</CardTitle>
          <CardDescription>
            Reviewing feedback records a decision and audit entry. It never changes the
            diagnosis, AI output, or model training data.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={applySearch}
            role="search"
            aria-label="Search and filter feedback"
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto]"
          >
            <FormField id="admin-feedback-search" label="Search feedback">
              <Input
                id="admin-feedback-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Note, category, or review note"
                maxLength={120}
              />
            </FormField>
            <FormField id="admin-feedback-status" label="Review status">
              <Select
                id="admin-feedback-status"
                value={status}
                onChange={(event) =>
                  update({ review_status: event.target.value || undefined })
                }
              >
                <option value="">All feedback</option>
                <option value="pending">Pending review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            </FormField>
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
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="danger" title="Feedback unavailable">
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
        <LoadingState label="Loading feedback" />
      ) : error ? null : data.items.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={<Search aria-hidden="true" className="size-6" />}
            title="No feedback matches these filters"
            description="Try another search term or clear the review status filter."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<MessageSquareWarning aria-hidden="true" className="size-6" />}
            title="No feedback in this view"
            description="Feedback submitted on diagnosis results appears here for review."
          />
        )
      ) : (
        <ul className="space-y-3">
          {data.items.map((feedback) => (
            <li key={feedback.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {reviewBadge(feedback.review_status)}
                      <Badge variant={feedback.helpful ? "success" : "neutral"}>
                        {feedback.helpful ? "Marked helpful" : "Marked not helpful"}
                      </Badge>
                      {feedback.corrected_category ? (
                        <Badge variant="info">
                          Category: {categoryLabel(feedback.corrected_category)}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-sm leading-6 text-ink">
                      {feedback.note?.trim() || "No written note was provided."}
                    </p>
                    <p className="text-xs text-muted">
                      Diagnosis{" "}
                      <span className="font-mono">{feedback.diagnosis_id}</span> ·
                      Owner <span className="font-mono">{feedback.owner_id}</span> ·
                      Submitted {formatDateTime(feedback.created_at)}
                    </p>
                    {feedback.review_status !== "pending" ? (
                      <p className="text-xs text-muted">
                        Reviewed {formatDateTime(feedback.reviewed_at)}
                        {feedback.reviewed_by ? (
                          <>
                            {" "}
                            by <span className="font-mono">{feedback.reviewed_by}</span>
                          </>
                        ) : null}
                        {feedback.review_note ? ` · Note: ${feedback.review_note}` : ""}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openReview(feedback, "approved")}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => openReview(feedback, "rejected")}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error ? (
        <Pagination
          page={data.page}
          totalPages={data.total_pages}
          onChange={(nextPage) =>
            update(
              { page: nextPage > 1 ? nextPage : undefined },
              { resetPage: false },
            )
          }
          label="Feedback pagination"
        />
      ) : null}

      <Dialog
        open={target !== null}
        onClose={() => {
          if (!reviewing) {
            setTarget(null);
          }
        }}
        title={decision === "approved" ? "Approve feedback?" : "Reject feedback?"}
        description="The decision is recorded with your admin identity and an audit entry. The diagnosis and AI output are not modified."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setTarget(null)}
              disabled={reviewing}
            >
              Cancel
            </Button>
            <Button
              variant={decision === "approved" ? "primary" : "danger"}
              onClick={submitReview}
              loading={reviewing}
            >
              {decision === "approved" ? "Approve feedback" : "Reject feedback"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {reviewError ? (
            <Alert variant="danger" title="Could not record review">
              {reviewError}
            </Alert>
          ) : null}
          <FormField
            id="admin-review-note"
            label="Review note (optional)"
            hint="Up to 1000 characters."
          >
            <Textarea
              id="admin-review-note"
              value={note}
              maxLength={1000}
              rows={3}
              onChange={(event) => setNote(event.target.value)}
            />
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}

function TechniciansPanel({ onMutated }: PanelProps) {
  const { toast } = useToast();
  const [data, setData] = useState<Page<Technician>>(emptyPage<Technician>());
  const [page, setPage] = useState(1);
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [category, setCategory] = useState<ApplianceCategory | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Technician | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Technician | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [republishingId, setRepublishingId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    adminApi
      .technicians({
        page,
        page_size: PAGE_SIZE,
        is_active:
          activeFilter === "" ? undefined : activeFilter === "true",
        category: category || undefined,
      })
      .then((response) => {
        if (current) {
          setData(response);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setData(emptyPage<Technician>());
          setError(messageOf(cause, "Unable to load technician entries."));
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
  }, [page, activeFilter, category, reloadKey]);

  function refresh() {
    setReloadKey((current) => current + 1);
    onMutated();
  }

  async function confirmArchive() {
    if (!archiveTarget) {
      return;
    }
    setArchiving(true);
    setArchiveError(null);
    try {
      await adminApi.archiveTechnician(archiveTarget.id);
      toast({ variant: "success", title: "Directory entry archived" });
      setArchiveTarget(null);
      refresh();
    } catch (cause) {
      setArchiveError(messageOf(cause, "Unable to archive this entry."));
    } finally {
      setArchiving(false);
    }
  }

  async function republish(technician: Technician) {
    setRepublishingId(technician.id);
    setError(null);
    try {
      await adminApi.updateTechnician(technician.id, { is_active: true });
      toast({ variant: "success", title: "Directory entry republished" });
      refresh();
    } catch (cause) {
      setError(messageOf(cause, "Unable to republish this entry."));
    } finally {
      setRepublishingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Technician directory management</CardTitle>
            <CardDescription>
              Create and edit informational entries. Archive hides an entry from the
              public directory without deleting its record. Demo entries are
              server-owned and clearly labelled.
            </CardDescription>
          </div>
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Wrench aria-hidden="true" className="size-4" />
            Add entry
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="admin-tech-active" label="Publication status">
              <Select
                id="admin-tech-active"
                value={activeFilter}
                onChange={(event) => {
                  setPage(1);
                  setActiveFilter(event.target.value as "" | "true" | "false");
                }}
              >
                <option value="">All entries</option>
                <option value="true">Published</option>
                <option value="false">Archived</option>
              </Select>
            </FormField>
            <FormField id="admin-tech-category" label="Service category">
              <Select
                id="admin-tech-category"
                value={category}
                onChange={(event) => {
                  setPage(1);
                  setCategory(event.target.value as ApplianceCategory | "");
                }}
              >
                <option value="">All categories</option>
                {["air_conditioner", "refrigerator", "washing_machine", "electronics", "other"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {categoryLabel(value as ApplianceCategory)}
                    </option>
                  ),
                )}
              </Select>
            </FormField>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="danger" title="Directory management unavailable">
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
        <LoadingState label="Loading technician entries" />
      ) : error ? null : data.items.length === 0 ? (
        <EmptyState
          icon={<Wrench aria-hidden="true" className="size-6" />}
          title="No directory entries in this view"
          description="Add an entry or change the filters."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              Add entry
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {data.items.map((technician) => (
            <li key={technician.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{technician.name}</p>
                      {technician.business_name ? (
                        <p className="text-sm text-muted">{technician.business_name}</p>
                      ) : null}
                    </div>
                    <TechnicianBadges technician={technician} />
                    <p className="text-xs text-muted">
                      {technician.service_area} ·{" "}
                      {technician.service_categories
                        .map((value) => categoryLabel(value))
                        .join(", ")}
                    </p>
                    <p className="text-xs text-muted">
                      {technician.contact_phone || "No phone"} ·{" "}
                      {technician.contact_email || "No email"} · Updated{" "}
                      {formatDateTime(technician.updated_at)}
                    </p>
                    {technician.archived_at ? (
                      <p className="text-xs text-muted">
                        Archived {formatDateTime(technician.archived_at)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditing(technician);
                        setDialogOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    {technician.is_active ? (
                      <Button
                        size="sm"
                        variant="danger"
                        aria-label={`Archive ${technician.name}`}
                        onClick={() => {
                          setArchiveError(null);
                          setArchiveTarget(technician);
                        }}
                      >
                        <Archive aria-hidden="true" className="size-4" />
                        Archive
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => republish(technician)}
                        loading={republishingId === technician.id}
                      >
                        Republish
                      </Button>
                    )}
                  </div>
                </div>
                {technician.verification_status === "verified" &&
                technician.verified_at ? (
                  <p className="mt-2 text-xs text-muted">
                    Verification recorded {formatDateTime(technician.verified_at)}. This
                    is a directory state, not a certification guarantee.
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted">
                    {verificationLabel(technician.verification_status)}. Verification is
                    a directory state, not a certification guarantee.
                  </p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error ? (
        <Pagination
          page={data.page}
          totalPages={data.total_pages}
          onChange={setPage}
          label="Technician management pagination"
        />
      ) : null}

      <AdminTechnicianDialog
        open={dialogOpen}
        technician={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={() => {
          setDialogOpen(false);
          toast({
            variant: "success",
            title: editing ? "Directory entry updated" : "Directory entry added",
          });
          refresh();
        }}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive this directory entry?"
        description={
          archiveTarget
            ? `${archiveTarget.name} will be hidden from the public directory. The record is retained and can be republished later.`
            : undefined
        }
        confirmLabel="Archive entry"
        variant="danger"
        loading={archiving}
        error={archiveError}
        onClose={() => {
          if (!archiving) {
            setArchiveTarget(null);
          }
        }}
        onConfirm={confirmArchive}
      />
    </div>
  );
}

function AuditPanel() {
  const [data, setData] = useState<Page<AuditLog>>(emptyPage<AuditLog>());
  const [page, setPage] = useState(1);
  const [actionInput, setActionInput] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    adminApi
      .auditLogs({
        page,
        page_size: PAGE_SIZE,
        action: actionFilter || undefined,
      })
      .then((response) => {
        if (current) {
          setData(response);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setData(emptyPage<AuditLog>());
          setError(messageOf(cause, "Unable to load audit logs."));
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
  }, [page, actionFilter, reloadKey]);

  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setActionFilter(actionInput.trim());
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Audit context</CardTitle>
          <CardDescription>
            Sensitive admin actions append audit entries with actor context, target, and
            UTC time. Secrets, tokens, passwords, and full request bodies are not stored
            or displayed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={applyFilter} className="flex flex-wrap items-end gap-3">
            <FormField id="admin-audit-action" label="Action filter" className="min-w-56 flex-1">
              <Input
                id="admin-audit-action"
                value={actionInput}
                onChange={(event) => setActionInput(event.target.value)}
                placeholder="e.g. admin.user.update"
                maxLength={120}
              />
            </FormField>
            <Button type="submit" variant="secondary">
              <Search aria-hidden="true" className="size-4" />
              Filter
            </Button>
            {actionFilter ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setActionInput("");
                  setActionFilter("");
                  setPage(1);
                }}
              >
                Clear
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="danger" title="Audit log unavailable">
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
        <LoadingState label="Loading audit logs" />
      ) : error ? null : data.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList aria-hidden="true" className="size-6" />}
          title="No audit entries in this view"
          description="Admin actions that record audit context will appear here."
        />
      ) : (
        <ul className="space-y-3">
          {data.items.map((entry) => (
            <li key={entry.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink">{entry.action}</p>
                    <p className="text-xs text-muted">
                      {entry.actor_role ?? "Unknown role"} ·{" "}
                      {entry.actor_id ? (
                        <span className="font-mono">{entry.actor_id}</span>
                      ) : (
                        "No actor id"
                      )}{" "}
                      · {formatDateTime(entry.created_at)}
                    </p>
                    <p className="text-xs text-muted">
                      Target: {entry.target_collection ?? "none"}
                      {entry.target_id ? (
                        <>
                          {" "}
                          / <span className="font-mono">{entry.target_id}</span>
                        </>
                      ) : null}
                    </p>
                    {entry.metadata && Object.keys(entry.metadata).length > 0 ? (
                      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        {Object.entries(entry.metadata).map(([key, value]) => (
                          <div key={key} className="flex gap-1">
                            <dt className="font-medium text-ink-soft">{key}:</dt>
                            <dd className="break-all">
                              {typeof value === "string"
                                ? value
                                : JSON.stringify(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                  </div>
                  <span className="font-mono text-xs text-muted">{entry.id}</span>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error ? (
        <Pagination
          page={data.page}
          totalPages={data.total_pages}
          onChange={setPage}
          label="Audit log pagination"
        />
      ) : null}
    </div>
  );
}

const tabs: Array<{ id: AdminTab; label: string; icon: typeof Users }> = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "users", label: "Users", icon: Users },
  { id: "feedback", label: "Feedback", icon: MessageSquareWarning },
  { id: "technicians", label: "Technicians", icon: Wrench },
  { id: "audit", label: "Audit log", icon: ClipboardList },
];

export function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsReloadKey, setStatsReloadKey] = useState(0);

  useEffect(() => {
    let current = true;
    setStatsLoading(true);
    setStatsError(null);
    adminApi
      .stats()
      .then((response) => {
        if (current) {
          setStats(response);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setStats(null);
          setStatsError(messageOf(cause, "Unable to load admin statistics."));
        }
      })
      .finally(() => {
        if (current) {
          setStatsLoading(false);
        }
      });
    return () => {
      current = false;
    };
  }, [statsReloadKey]);

  const statValue = (value: number | undefined) =>
    statsLoading || !stats ? "—" : (value ?? 0);

  const overviewCards = useMemo(
    () =>
      stats
        ? [
            {
              label: "Users",
              value: stats.users_total,
              meta: `${stats.users_active} active · ${stats.admins_total} admins (${stats.admins_active} active)`,
              icon: <Users aria-hidden="true" className="size-5" />,
            },
            {
              label: "Appliances",
              value: stats.appliances_total,
              meta: `${stats.appliances_active} active records`,
              icon: <WashingMachine aria-hidden="true" className="size-5" />,
            },
            {
              label: "Diagnoses",
              value: stats.diagnoses_total,
              meta: "Advisory guidance records",
              icon: <Stethoscope aria-hidden="true" className="size-5" />,
            },
            {
              label: "Maintenance tasks",
              value: stats.maintenance_tasks_total,
              meta: "Owner-scoped care tasks",
              icon: <CalendarCheck2 aria-hidden="true" className="size-5" />,
            },
            {
              label: "Warranties",
              value: stats.warranties_total,
              meta: "Owner-scoped coverage records",
              icon: <ShieldCheck aria-hidden="true" className="size-5" />,
            },
            {
              label: "Technicians",
              value: stats.technicians_total,
              meta: `${stats.technicians_active} published · ${stats.technicians_demo} demo`,
              icon: <Wrench aria-hidden="true" className="size-5" />,
            },
            {
              label: "Feedback",
              value: stats.feedback_total,
              meta: `${stats.feedback_pending} pending · ${stats.feedback_approved} approved · ${stats.feedback_rejected} rejected`,
              icon: <MessageSquareWarning aria-hidden="true" className="size-5" />,
            },
            {
              label: "Audit entries",
              value: stats.audit_logs_total,
              meta: "Recorded admin actions",
              icon: <ClipboardList aria-hidden="true" className="size-5" />,
            },
          ]
        : [],
    [stats],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Protected area"
        title="Admin"
        description={`Signed in as ${user?.email ?? "an administrator"}. Management tools use real admin APIs and database-backed role checks.`}
        actions={
          <Button
            variant="secondary"
            onClick={() => setStatsReloadKey((current) => current + 1)}
            loading={statsLoading}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh stats
          </Button>
        }
      />

      <Alert variant="warning" title="Backend authorization is authoritative">
        This route guard is a usability aid only. Every admin API call re-checks the
        database role on the server; non-admin requests receive{" "}
        <code className="font-mono text-xs">403</code>. No password hashes or tokens are
        displayed, and statistics are bounded count-only aggregates.
      </Alert>

      {statsError ? (
        <Alert variant="danger" title="Statistics unavailable">
          <div className="flex flex-wrap items-center gap-3">
            <span>{statsError}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStatsReloadKey((current) => current + 1)}
            >
              Try again
            </Button>
          </div>
        </Alert>
      ) : (
        <section
          aria-label="Platform statistics"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {(statsLoading || !stats
            ? Array.from({ length: 8 }).map((_, index) => ({
                label: [
                  "Users",
                  "Appliances",
                  "Diagnoses",
                  "Maintenance tasks",
                  "Warranties",
                  "Technicians",
                  "Feedback",
                  "Audit entries",
                ][index],
                value: "—" as const,
                meta: "Loading…",
                icon: <Activity aria-hidden="true" className="size-5" />,
              }))
            : overviewCards
          ).map((card) => (
            <StatCard
              key={card.label}
              label={card.label}
              value={statValue(stats ? Number(card.value) : undefined)}
              meta={card.meta}
              icon={card.icon}
            />
          ))}
        </section>
      )}

      <div
        role="tablist"
        aria-label="Admin sections"
        onKeyDown={(event) => {
          if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
            return;
          }
          event.preventDefault();
          const index = tabs.findIndex((item) => item.id === tab);
          let nextIndex = index;
          if (event.key === "ArrowRight") {
            nextIndex = (index + 1) % tabs.length;
          } else if (event.key === "ArrowLeft") {
            nextIndex = (index - 1 + tabs.length) % tabs.length;
          } else if (event.key === "Home") {
            nextIndex = 0;
          } else {
            nextIndex = tabs.length - 1;
          }
          const next = tabs[nextIndex];
          setTab(next.id);
          event.currentTarget
            .querySelector<HTMLElement>(`#admin-tab-${next.id}`)
            ?.focus();
        }}
        className="flex flex-wrap gap-1 rounded-card border border-line bg-surface p-1"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              id={`admin-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="admin-tabpanel"
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(item.id)}
              className={
                selected
                  ? "inline-flex flex-1 items-center justify-center gap-2 rounded-control bg-brand-soft px-3 py-2 text-sm font-medium text-brand-ink"
                  : "inline-flex flex-1 items-center justify-center gap-2 rounded-control px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
              }
            >
              <Icon aria-hidden="true" className="size-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        id="admin-tabpanel"
        role="tabpanel"
        aria-labelledby={`admin-tab-${tab}`}
        tabIndex={0}
      >
        {tab === "overview" ? (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Admin dashboard</CardTitle>
                <CardDescription>
                  These counts come directly from the admin statistics endpoint. They are
                  not fabricated analytics or time-series data.
                </CardDescription>
              </div>
              <UserRound aria-hidden="true" className="size-5 text-brand" />
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Button variant="secondary" onClick={() => setTab("users")}>
                  <Users aria-hidden="true" className="size-4" />
                  Manage users
                </Button>
                <Button variant="secondary" onClick={() => setTab("feedback")}>
                  <MessageSquareWarning aria-hidden="true" className="size-4" />
                  Review feedback
                </Button>
                <Button variant="secondary" onClick={() => setTab("technicians")}>
                  <Wrench aria-hidden="true" className="size-4" />
                  Manage directory
                </Button>
                <Button variant="secondary" onClick={() => setTab("audit")}>
                  <ClipboardList aria-hidden="true" className="size-4" />
                  View audit log
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : tab === "users" ? (
          <UsersPanel onMutated={() => setStatsReloadKey((current) => current + 1)} />
        ) : tab === "feedback" ? (
          <FeedbackPanel onMutated={() => setStatsReloadKey((current) => current + 1)} />
        ) : tab === "technicians" ? (
          <TechniciansPanel
            onMutated={() => setStatsReloadKey((current) => current + 1)}
          />
        ) : (
          <AuditPanel />
        )}
      </div>
    </div>
  );
}
