import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquarePlus, MessagesSquare, Trash2 } from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { conversationsApi } from "../lib/api/endpoints";
import type { Conversation, ConversationList } from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";
import { categoryLabel } from "../components/appliances/applianceMeta";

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
  const [data, setData] = useState<ConversationList>(emptyList);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    conversationsApi
      .list({ page: 1, page_size: 10 })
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
  }, [reloadKey]);

  const startConversation = useCallback(async () => {
    setCreating(true);
    try {
      const created = await conversationsApi.create({});
      navigate(`/app/conversations/${created.id}`);
    } catch (cause) {
      toast({
        title: "Could not start a conversation",
        description: messageOf(cause, "Please try again."),
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  }, [navigate, toast]);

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
          <Button onClick={startConversation} loading={creating}>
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
        <EmptyState
          icon={<MessagesSquare aria-hidden="true" className="size-6" />}
          title="No conversations yet"
          description="Start a conversation to get structured, safety-screened troubleshooting guidance. Your latest 10 conversations are kept."
          action={
            <Button onClick={startConversation} loading={creating}>
              Start a conversation
            </Button>
          }
        />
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
    </div>
  );
}
