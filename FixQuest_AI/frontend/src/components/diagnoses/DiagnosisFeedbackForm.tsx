import { useId, useState } from "react";
import type { FormEvent } from "react";
import { MessageSquareText, ThumbsDown, ThumbsUp } from "lucide-react";

import { ApiError } from "../../lib/api/client";
import { diagnosesApi } from "../../lib/api/endpoints";
import type { ApplianceCategory } from "../../lib/api/types";
import { categoryOptions } from "../appliances/applianceMeta";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/Card";
import { FormField, Select, Textarea } from "../ui/Input";
import { useToast } from "../ui/Toast";

export function DiagnosisFeedbackForm({ diagnosisId }: { diagnosisId: string }) {
  const { toast } = useToast();
  const fieldId = useId();
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [correctedCategory, setCorrectedCategory] = useState<ApplianceCategory | "">("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [previouslySubmitted, setPreviouslySubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (helpful === null || submitted) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await diagnosesApi.submitFeedback(diagnosisId, {
        helpful,
        corrected_category:
          helpful === false && correctedCategory ? correctedCategory : null,
        note: helpful === false ? note.trim() || null : null,
      });
      setSubmitted(true);
      setPreviouslySubmitted(false);
      toast({
        title: "Feedback saved",
        description:
          "Thank you. Feedback is stored separately and does not change the saved guidance.",
        variant: "success",
      });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setSubmitted(true);
        setPreviouslySubmitted(true);
      } else {
        setError(
          cause instanceof ApiError || cause instanceof Error
            ? cause.message || "Unable to save feedback. Please try again."
            : "Unable to save feedback. Please try again.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
          <MessageSquareText aria-hidden="true" className="size-4" />
        </span>
        <div className="space-y-1">
          <CardTitle>Was this guidance helpful?</CardTitle>
          <p className="text-sm leading-6 text-muted">
            Feedback is stored separately. It never changes the saved guidance or
            triggers automatic model training.
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {submitted ? (
          <Alert
            variant={previouslySubmitted ? "info" : "success"}
            title={previouslySubmitted ? "Feedback already submitted" : "Feedback recorded"}
          >
            {previouslySubmitted
              ? "Feedback has already been submitted for this diagnosis. The saved guidance has not been changed."
              : "Thank you for helping improve the guidance experience. This diagnosis record has not been changed."}
          </Alert>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div
              role="group"
              aria-label="Was this guidance helpful?"
              className="flex flex-wrap gap-2"
            >
              <Button
                type="button"
                variant={helpful === true ? "primary" : "secondary"}
                aria-pressed={helpful === true}
                onClick={() => setHelpful(true)}
                disabled={submitting}
              >
                <ThumbsUp aria-hidden="true" className="size-4" />
                Yes, helpful
              </Button>
              <Button
                type="button"
                variant={helpful === false ? "primary" : "secondary"}
                aria-pressed={helpful === false}
                onClick={() => setHelpful(false)}
                disabled={submitting}
              >
                <ThumbsDown aria-hidden="true" className="size-4" />
                No, not quite
              </Button>
            </div>

            {helpful === false ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id={`${fieldId}-category`}
                  label="Correct category (optional)"
                  hint="Only if a different appliance category fits better."
                >
                  <Select
                    id={`${fieldId}-category`}
                    value={correctedCategory}
                    onChange={(event) =>
                      setCorrectedCategory(event.target.value as ApplianceCategory | "")
                    }
                    disabled={submitting}
                  >
                    <option value="">No correction</option>
                    {categoryOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField
                  id={`${fieldId}-note`}
                  label="What could be better? (optional)"
                  hint={`${note.length}/1,000 characters`}
                >
                  <Textarea
                    id={`${fieldId}-note`}
                    rows={3}
                    maxLength={1000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    disabled={submitting}
                    placeholder="A short note about what was missing or unclear."
                  />
                </FormField>
              </div>
            ) : null}

            {error ? (
              <Alert variant="danger" title="Could not save feedback">
                {error}
              </Alert>
            ) : null}

            {helpful !== null ? (
              <Button type="submit" loading={submitting}>
                {submitting ? "Sending…" : "Send feedback"}
              </Button>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
