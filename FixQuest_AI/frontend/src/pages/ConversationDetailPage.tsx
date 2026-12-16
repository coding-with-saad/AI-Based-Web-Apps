import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  LoaderCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";

import { categoryLabel } from "../components/appliances/applianceMeta";
import { UrgencyBadge } from "../components/diagnoses/diagnosisMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { FormField, Textarea } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { conversationsApi } from "../lib/api/endpoints";
import type {
  ConversationDetail,
  ConversationMessage,
} from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";

const MAX_MESSAGE = 4000;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

function MessageList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">No specific items were listed.</p>;
  }
  return (
    <ol className="space-y-2">
      {items.map((item, index) => (
        <li key={`${index}-${item}`} className="flex gap-2.5 text-sm leading-6 text-ink-soft">
          <span
            aria-hidden="true"
            className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-semibold text-ink-soft"
          >
            {index + 1}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  );
}

function AssistantMessage({ message }: { message: ConversationMessage }) {
  const advice = message.ai_response;
  return (
    <Card className="border-brand/20 bg-brand-soft/10">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-control bg-brand-soft text-brand">
            <Sparkles aria-hidden="true" className="size-4" />
          </span>
          <div>
            <CardTitle>Advisory guidance</CardTitle>
            <p className="text-xs text-muted">
              {message.ai_generated === false
                ? "Deterministic safety-only guidance"
                : "AI-assisted and safety-screened"}{" "}
              · {formatDateTime(message.created_at)}
            </p>
          </div>
        </div>
        {message.urgency ? <UrgencyBadge urgency={message.urgency} /> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-7 text-ink-soft">{message.content}</p>

        {message.safety_flags.length > 0 || (advice?.safety_warnings.length ?? 0) > 0 ? (
          <Alert variant="warning" title="Safety notice">
            <div className="space-y-2">
              {advice?.safety_warnings.length ? (
                <ul className="list-disc space-y-1 pl-5">
                  {advice.safety_warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : null}
              {message.safety_flags.length > 0 ? (
                <p className="text-xs font-medium uppercase tracking-wide">
                  Screening detected: {message.safety_flags.join(", ")}
                </p>
              ) : null}
            </div>
          </Alert>
        ) : null}

        {advice ? (
          <>
            {advice.possible_causes.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-ink">Possible causes</h3>
                <ul className="space-y-2">
                  {advice.possible_causes.map((cause) => (
                    <li
                      key={`${cause.title}-${cause.likelihood_label}`}
                      className="rounded-control border border-line bg-surface p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-ink">{cause.title}</p>
                        <Badge variant="info">{cause.likelihood_label} likelihood</Badge>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-ink-soft">
                        {cause.explanation}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-control border border-line bg-surface p-3">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <ShieldCheck aria-hidden="true" className="size-4 text-brand" />
                  Safe checks
                </h3>
                <MessageList items={advice.safe_checks} />
              </div>
              <div className="rounded-control border border-line bg-surface p-3">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Wrench aria-hidden="true" className="size-4 text-brand" />
                  Next steps
                </h3>
                <MessageList items={advice.recommended_next_steps} />
              </div>
            </div>

            <p className="text-xs leading-5 text-muted">{advice.disclaimer}</p>
          </>
        ) : null}

        {message.diagnosis_id ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Link
              to={`/app/diagnoses/${message.diagnosis_id}`}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              View full guidance & give feedback
            </Link>
            <span className="text-xs text-muted">
              Feedback is stored separately and never changes this guidance.
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function ConversationDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const endRef = useRef<HTMLDivElement>(null);

  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<{ title: string; message: string } | null>(
    null,
  );

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setNotFound(false);
    conversationsApi
      .get(id)
      .then((record) => {
        if (current) {
          setConversation(record);
        }
      })
      .catch((cause: unknown) => {
        if (!current) {
          return;
        }
        setConversation(null);
        if (cause instanceof ApiError && cause.status === 404) {
          setNotFound(true);
        } else {
          setError(messageOf(cause, "Unable to load this conversation."));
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

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content) {
      setSendError({
        title: "Describe the issue first",
        message: "Write what you are noticing before sending.",
      });
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const result = await conversationsApi.exchange(id, content);
      setConversation((current) =>
        current
          ? {
              ...current,
              message_count: current.message_count + 2,
              updated_at: result.assistant_message.created_at,
              messages: [
                ...current.messages,
                result.user_message,
                result.assistant_message,
              ],
            }
          : current,
      );
      setDraft("");
      toast({
        title: "Guidance ready",
        description: "A safety-screened advisory response was saved to this conversation.",
        variant: "success",
      });
      requestAnimationFrame(() =>
        endRef.current?.scrollIntoView?.({ block: "end" }),
      );
    } catch (cause) {
      const unavailable =
        cause instanceof ApiError && cause.code === "AI_UNAVAILABLE";
      setSendError({
        title: unavailable ? "AI guidance is unavailable" : "Could not send message",
        message: unavailable
          ? "AI diagnosis is not configured or is temporarily unavailable. No response was invented and nothing was saved. Your message is still here so you can retry."
          : messageOf(cause, "Please try again."),
      });
    } finally {
      setSending(false);
    }
  };

  const confirmDelete = useCallback(async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await conversationsApi.remove(id);
      toast({
        title: "Conversation deleted",
        description: "The conversation and its messages were removed.",
        variant: "success",
      });
      navigate("/app/conversations", { replace: true });
    } catch (cause) {
      setDeleteError(messageOf(cause, "Unable to delete this conversation."));
    } finally {
      setDeleting(false);
    }
  }, [id, navigate, toast]);

  return (
    <div className="space-y-6">
      <Link
        to="/app/conversations"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-brand"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to conversations
      </Link>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : notFound ? (
        <Alert variant="warning" title="Conversation not found">
          <div className="flex flex-wrap items-center gap-3">
            <span>This conversation does not exist or is not part of your account.</span>
            <Link
              to="/app/conversations"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              View conversations
            </Link>
          </div>
        </Alert>
      ) : error ? (
        <Alert variant="danger" title="Could not load conversation">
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
      ) : conversation ? (
        <>
          <PageHeader
            eyebrow={conversation.category ? categoryLabel(conversation.category) : "General"}
            title={conversation.title}
            description="Advisory, safety-screened guidance. Not a confirmed diagnosis."
            actions={
              <Button
                variant="secondary"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                Delete
              </Button>
            }
          />

          <Alert variant="info" title="Safety first">
            If you notice smoke, sparks, a burning smell, a gas smell, or electric shock,
            stop and contact your local emergency services. Never open electrical panels,
            touch exposed wiring, bypass safety devices, handle refrigerants, or work on
            gas lines.
          </Alert>

          <div className="space-y-4">
            {conversation.messages.length === 0 ? (
              <Card className="p-6 text-center">
                <p className="text-sm font-medium text-ink">
                  Describe what you are noticing
                </p>
                <p className="mt-1 text-sm text-muted">
                  Include when it happens and anything that changed recently. You will get
                  possible causes, safe checks, urgency, and next steps.
                </p>
              </Card>
            ) : (
              conversation.messages.map((message) =>
                message.role === "user" ? (
                  <div key={message.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-card bg-brand px-4 py-3 text-sm leading-6 text-white shadow-soft">
                      {message.content}
                      <p className="mt-1 text-[11px] text-white/70">
                        {formatDateTime(message.created_at)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <AssistantMessage key={message.id} message={message} />
                ),
              )
            )}
            <div ref={endRef} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Continue this conversation</CardTitle>
              <p className="text-sm leading-6 text-muted">
                Only the latest six messages are used as context. Each answer is validated
                and safety-screened before it is saved.
              </p>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={handleSend} noValidate>
                {sendError ? (
                  <Alert variant="danger" title={sendError.title}>
                    {sendError.message}
                  </Alert>
                ) : null}

                <FormField
                  id="conversation-message"
                  label="Your message"
                  hint={`${draft.length}/${MAX_MESSAGE.toLocaleString()} characters`}
                >
                  <Textarea
                    id="conversation-message"
                    rows={4}
                    maxLength={MAX_MESSAGE}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setSendError(null);
                    }}
                    disabled={sending}
                    placeholder="Example: The refrigerator runs, but the lower section is not getting cold."
                  />
                </FormField>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <ShieldAlert aria-hidden="true" className="size-3.5" />
                    Advisory guidance only — not a confirmed diagnosis.
                  </p>
                  <Button type="submit" loading={sending} disabled={!draft.trim()}>
                    {sending ? (
                      <>
                        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                        Analyzing…
                      </>
                    ) : (
                      <>
                        <Send aria-hidden="true" className="size-4" />
                        Send
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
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
