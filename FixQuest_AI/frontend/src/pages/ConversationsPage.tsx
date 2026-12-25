import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquarePlus, MessagesSquare, Search, SearchX, Trash2 } from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { Dialog } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { FormField, Input, Select } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { appliancesApi, conversationsApi } from "../lib/api/endpoints";
import type {
  Appliance,
  ApplianceCategory,
  Conversation,
  ConversationList,
} from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";
import { parsePage, useListQuery } from "../lib/utils/queryState";
import { categoryLabel, categoryOptions } from "../components/appliances/applianceMeta";

const emptyList: ConversationList = {
  items: [],
  total: 0,
  retention_limit: 10,
  retention_notice: "",
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function ConversationsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { params, update } = useListQuery();
  const page = parsePage(params.get("page"));
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const [appliances, setAppliances] = useState<Appliance[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<ApplianceCategory | "">("");
  const [newApplianceId, setNewApplianceId] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [data, setData] = useState<ConversationList>(emptyList);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    let current = true;
    appliancesApi
      .list({ page: 1, page_size: 100, status: "active" })
      .then((result) => {
        if (current) {
          setAppliances(result.items);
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
    conversationsApi
      .list({ page, page_size: 10, search: search || undefined })
      .then((result) => {
        if (current) {
          setData(result);
        }
      })
      .catch((cause: unknown) => {
        if (current) {
          setError(
            messageOf(cause, "Unable to load your conversations. Please try again."),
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
  }, [page, search, reloadKey]);

  const openCreate = () => {
    setNewTitle("");
    setNewCategory("");
    setNewApplianceId("");
    setCreateError(null);
    setCreateOpen(true);
  };

  const startConversation = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setCreating(true);
      setCreateError(null);
      try {
        const created = await conversationsApi.create({
          title: newTitle.trim() || undefined,
          category: newCategory || undefined,
          appliance_id: newApplianceId || undefined,
        });
        setCreateOpen(false);
        navigate(`/app/conversations/${created.id}`);
      } catch (cause) {
        setCreateError(messageOf(cause, "Please try again."));
        toast({
          title: "Could not start a conversation",
          description: messageOf(cause, "Please try again."),
          variant: "error",
        });
      } finally {
        setCreating(false);
      }
    },
    [navigate, newApplianceId, newCategory, newTitle, toast],
  );

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ search: searchInput.trim() || undefined });
  };

  const clearSearch = () => {
    setSearchInput("");
    update({ search: undefined });
  };

  const confirmDelete = useCallback(async () => {
    if (!target) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await conversationsApi.remove(target.id);
      setTarget(null);
      setReloadKey((current) => current + 1);
      toast({
        title: "Conversation deleted",
        description: "The conversation and its messages were removed.",
        variant: "success",
      });
    } catch (cause) {
      setDeleteError(messageOf(cause, "Unable to delete this conversation."));
    } finally {
      setDeleting(false);
    }
  }, [target, toast]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="AI conversations"
        description="Continue a troubleshooting session or reopen earlier guidance."
        actions={
          <Button onClick={openCreate}>
            <MessageSquarePlus aria-hidden="true" className="size-4" />
            New conversation
          </Button>
        }
      />

      <Alert variant="info" title="Conversation retention">
        {data.retention_notice ||
          `Only your latest ${data.retention_limit} AI troubleshooting conversations are retained.`}{" "}
        Saved diagnosis records are not affected.
      </Alert>

      <form
        className="rounded-card border border-line bg-surface p-4 shadow-soft"
        onSubmit={applySearch}
        role="search"
        aria-label="Search conversations"
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <label
              htmlFor="conversation-search"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Search conversations
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <Input
                id="conversation-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search by title"
                className="pl-9"
                maxLength={120}
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" variant="secondary">
              Search
            </Button>
            {search ? (
              <Button type="button" variant="ghost" onClick={clearSearch}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </form>

      {error ? (
        <Alert variant="danger" title="Could not load conversations">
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
        <div className="space-y-3" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : !error && data.items.length === 0 ? (
        search ? (
          <EmptyState
            icon={<SearchX aria-hidden="true" className="size-6" />}
            title="No conversations match your search"
            description="Try another title or clear the search to see all retained conversations."
            action={
              <Button variant="secondary" onClick={clearSearch}>
                Clear search
              </Button>
            }
          />
        ) : (
        <EmptyState
          icon={<MessagesSquare aria-hidden="true" className="size-6" />}
          title="No conversations yet"
          description="Start a conversation to get structured, safety-screened troubleshooting guidance. Your latest 10 conversations are kept."
          action={
            <Button onClick={openCreate}>
              Start a conversation
            </Button>
          }
        />
        )
      ) : !error ? (
        <ul className="space-y-3">
          {data.items.map((conversation) => (
            <li key={conversation.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <Link
                  to={`/app/conversations/${conversation.id}`}
                  className="min-w-0 flex-1 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                >
                  <p className="truncate text-sm font-semibold text-ink">
                    {conversation.title}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {conversation.category
                      ? `${categoryLabel(conversation.category)} · `
                      : ""}
                    {conversation.message_count}{" "}
                    {conversation.message_count === 1 ? "message" : "messages"} ·
                    Updated {formatDateTime(conversation.updated_at)}
                  </p>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete ${conversation.title}`}
                  onClick={() => {
                    setDeleteError(null);
                    setTarget(conversation);
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Delete
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-xs text-muted" aria-live="polite">
        {data.total} of your latest {data.retention_limit} conversations are kept.
      </p>

      <ConfirmDialog
        open={target !== null}
        onClose={() => setTarget(null)}
        onConfirm={confirmDelete}
        title="Delete this conversation?"
        description="This permanently removes the conversation and all of its messages. Saved diagnosis records are not deleted."
        confirmLabel="Delete conversation"
        variant="danger"
        loading={deleting}
        error={deleteError}
      />
      <Dialog
        open={createOpen}
        onClose={() => {
          if (!creating) {
            setCreateOpen(false);
          }
        }}
        title="Start a new conversation"
        description="Give the session a title and optional appliance context. Only validated, safety-screened AI replies are added to history."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Cancel
            </Button>
            <Button type="submit" form="new-conversation-form" loading={creating}>
              Start conversation
            </Button>
          </>
        }
      >
        <form id="new-conversation-form" className="space-y-4" onSubmit={startConversation}>
          {createError ? (
            <Alert variant="danger" title="Could not start a conversation">
              {createError}
            </Alert>
          ) : null}
          <FormField id="conversation-title" label="Title">
            <Input
              id="conversation-title"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="AC not cooling"
              maxLength={120}
              disabled={creating}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="conversation-category" label="Category">
              <Select
                id="conversation-category"
                value={newCategory}
                onChange={(event) =>
                  setNewCategory(event.target.value as ApplianceCategory | "")
                }
                disabled={creating}
              >
                <option value="">No category</option>
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="conversation-appliance" label="Link an appliance">
              <Select
                id="conversation-appliance"
                value={newApplianceId}
                onChange={(event) => {
                  setNewApplianceId(event.target.value);
                  const linked = appliances.find((item) => item.id === event.target.value);
                  if (linked && !newCategory) {
                    setNewCategory(linked.category);
                  }
                }}
                disabled={creating}
              >
                <option value="">No linked appliance</option>
                {appliances.map((appliance) => (
                  <option key={appliance.id} value={appliance.id}>
                    {appliance.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </form>
      </Dialog>

    </div>
  );
}
