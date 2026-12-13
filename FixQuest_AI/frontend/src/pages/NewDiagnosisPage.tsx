import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  LoaderCircle,
  Sparkles,
  Stethoscope,
  WashingMachine,
} from "lucide-react";

import {
  categoryLabel,
  categoryOptions,
} from "../components/appliances/applianceMeta";
import { examplesFor } from "../components/diagnoses/diagnosisMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { FormField, Select, Textarea } from "../components/ui/Input";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { appliancesApi, diagnosesApi } from "../lib/api/endpoints";
import type { Appliance, ApplianceCategory } from "../lib/api/types";

const MAX_SYMPTOMS = 2000;

type ContextMode = "appliance" | "category";

function contextCardClasses(selected: boolean): string {
  return `relative flex cursor-pointer items-start gap-3 rounded-control border p-4 transition-colors focus-within:ring-2 focus-within:ring-brand/20 ${
    selected
      ? "border-brand bg-brand-soft/50"
      : "border-line bg-canvas hover:border-brand/30"
  }`;
}

export function NewDiagnosisPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const stepTwoHeadingRef = useRef<HTMLHeadingElement>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<ContextMode>("appliance");
  const [appliances, setAppliances] = useState<Appliance[] | null>(null);
  const [applianceError, setApplianceError] = useState<string | null>(null);
  const [applianceReloadKey, setApplianceReloadKey] = useState(0);
  const [applianceId, setApplianceId] = useState("");
  const [category, setCategory] = useState<ApplianceCategory | "">("");
  const [contextError, setContextError] = useState<string | null>(null);

  const [symptoms, setSymptoms] = useState("");
  const [symptomError, setSymptomError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let current = true;
    setApplianceError(null);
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
          setApplianceError(
            "Unable to load your appliances. You can still describe the issue without selecting one.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, [applianceReloadKey]);

  useEffect(() => {
    if (step === 2) {
      stepTwoHeadingRef.current?.focus();
    }
  }, [step]);

  const selectedAppliance = appliances?.find((item) => item.id === applianceId) ?? null;
  const activeCategory: ApplianceCategory | null =
    mode === "appliance" ? selectedAppliance?.category ?? null : category || null;
  const examples = examplesFor(activeCategory);

  const retryAppliances = useCallback(() => {
    setAppliances(null);
    setApplianceReloadKey((current) => current + 1);
  }, []);

  const continueToSymptoms = () => {
    if (mode === "appliance" && !applianceId) {
      setContextError("Choose an appliance, or switch to describing it without one.");
      return;
    }
    if (mode === "category" && !category) {
      setContextError("Choose an appliance category.");
      return;
    }
    setContextError(null);
    setStep(2);
  };

  const useExample = (example: string) => {
    setSymptoms(example);
    setSymptomError(null);
    setSubmitError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const cleaned = symptoms.trim();
    if (!cleaned) {
      setSymptomError("Describe what you are noticing before analyzing.");
      return;
    }
    if (cleaned.length > MAX_SYMPTOMS) {
      setSymptomError(`Keep the description to ${MAX_SYMPTOMS} characters or fewer.`);
      return;
    }
    setSymptomError(null);
    setSubmitting(true);

    try {
      const diagnosis =
        mode === "appliance"
          ? await diagnosesApi.create({
              appliance_id: applianceId,
              symptoms: cleaned,
            })
          : await diagnosesApi.create({
              category: category as ApplianceCategory,
              symptoms: cleaned,
            });
      toast({
        title: "Guidance ready",
        description: "Your advisory diagnosis result was saved to history.",
        variant: "success",
      });
      navigate(`/app/diagnoses/${diagnosis.id}`, { replace: true });
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "AI_UNAVAILABLE") {
        setSubmitError({
          title: "AI guidance is unavailable",
          message:
            "AI diagnosis is not configured or is temporarily unavailable. No diagnosis was created, and no guidance was generated. Your description is still here so you can try again later.",
        });
      } else if (cause instanceof ApiError && cause.status === 404) {
        setSubmitError({
          title: "Appliance not found",
          message:
            "The selected appliance could not be found. Go back and choose another appliance.",
        });
      } else {
        setSubmitError({
          title: "Could not analyze symptoms",
          message:
            cause instanceof ApiError || cause instanceof Error
              ? cause.message || "Unable to analyze these symptoms. Please try again."
              : "Unable to analyze these symptoms. Please try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <PageHeader
      eyebrow="Guidance"
      title="New diagnosis"
      description="Describe what you notice in everyday language. Safety screening runs before any advisory guidance is shown."
      actions={
        <Link
          to="/app/diagnoses"
          className={buttonClasses({ variant: "secondary" })}
        >
          Diagnosis history
        </Link>
      }
    />
  );

  if (submitting) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
              <LoaderCircle aria-hidden="true" className="size-7 animate-spin" />
            </span>
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="max-w-md space-y-2"
            >
              <h2 className="text-lg font-semibold text-ink">
                Analyzing your description…
              </h2>
              <p className="text-sm leading-6 text-muted">
                Safety screening runs first. If the AI provider is unavailable, no
                result will be invented and you will see an honest error.
              </p>
              <p className="text-xs text-muted">
                This usually takes a few seconds. Please keep this page open.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      <ol
        aria-label="Diagnosis steps"
        className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted"
      >
        <li
          aria-current={step === 1 ? "step" : undefined}
          className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 ${
            step === 1 ? "bg-brand-soft text-brand-ink" : ""
          }`}
        >
          {step > 1 ? <Check aria-hidden="true" className="size-3.5" /> : null}
          1. Appliance
        </li>
        <li
          aria-current={step === 2 ? "step" : undefined}
          className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 ${
            step === 2 ? "bg-brand-soft text-brand-ink" : ""
          }`}
        >
          2. Symptoms
        </li>
      </ol>

      {step === 1 ? (
        <Card>
          <CardHeader className="space-y-1">
            <CardTitle>What are you troubleshooting?</CardTitle>
            <p className="text-sm leading-6 text-muted">
              Choose an appliance from your inventory for more relevant examples and
              context, or describe the category without linking a record.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <fieldset>
              <legend className="sr-only">Appliance context</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={contextCardClasses(mode === "appliance")}>
                  <input
                    type="radio"
                    name="diagnosis-context"
                    value="appliance"
                    checked={mode === "appliance"}
                    onChange={() => {
                      setMode("appliance");
                      setContextError(null);
                    }}
                    className="sr-only"
                  />
                  <span className="grid size-9 shrink-0 place-items-center rounded-control bg-surface text-brand">
                    <WashingMachine aria-hidden="true" className="size-4" />
                  </span>
                  <span className="space-y-0.5">
                    <span className="block text-sm font-semibold text-ink">
                      Choose an appliance
                    </span>
                    <span className="block text-xs leading-5 text-muted">
                      {applianceError
                        ? "Inventory unavailable — describe without one instead"
                        : appliances === null
                          ? "Loading your active appliances…"
                          : `${appliances.length} active ${
                              appliances.length === 1 ? "appliance" : "appliances"
                            } available`}
                    </span>
                  </span>
                </label>

                <label className={contextCardClasses(mode === "category")}>
                  <input
                    type="radio"
                    name="diagnosis-context"
                    value="category"
                    checked={mode === "category"}
                    onChange={() => {
                      setMode("category");
                      setContextError(null);
                    }}
                    className="sr-only"
                  />
                  <span className="grid size-9 shrink-0 place-items-center rounded-control bg-surface text-brand">
                    <Stethoscope aria-hidden="true" className="size-4" />
                  </span>
                  <span className="space-y-0.5">
                    <span className="block text-sm font-semibold text-ink">
                      Describe without an appliance
                    </span>
                    <span className="block text-xs leading-5 text-muted">
                      Pick a category and continue without linking a record.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            {mode === "appliance" ? (
              appliances === null ? (
                <SkeletonCard />
              ) : applianceError ? (
                <Alert variant="warning" title="Appliances unavailable">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>{applianceError}</span>
                    <Button variant="secondary" size="sm" onClick={retryAppliances}>
                      Try again
                    </Button>
                  </div>
                </Alert>
              ) : appliances.length === 0 ? (
                <Alert variant="info" title="No active appliances">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Add an appliance, or switch to describing the issue without one.
                    </span>
                    <Link
                      to="/app/appliances?new=1"
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      Add appliance
                    </Link>
                  </div>
                </Alert>
              ) : (
                <FormField
                  id="diagnosis-appliance"
                  label="Which appliance?"
                  required
                  error={contextError ?? undefined}
                >
                  <Select
                    id="diagnosis-appliance"
                    value={applianceId}
                    onChange={(event) => {
                      setApplianceId(event.target.value);
                      setContextError(null);
                    }}
                    invalid={Boolean(contextError)}
                  >
                    <option value="">Choose an appliance</option>
                    {appliances.map((appliance) => (
                      <option key={appliance.id} value={appliance.id}>
                        {appliance.name} · {categoryLabel(appliance.category)}
                      </option>
                    ))}
                  </Select>
                </FormField>
              )
            ) : (
              <FormField
                id="diagnosis-category"
                label="Appliance category"
                required
                error={contextError ?? undefined}
              >
                <Select
                  id="diagnosis-category"
                  value={category}
                  onChange={(event) => {
                    setCategory(event.target.value as ApplianceCategory | "");
                    setContextError(null);
                  }}
                  invalid={Boolean(contextError)}
                >
                  <option value="">Choose a category</option>
                  {categoryOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}

            {contextError && mode === "appliance" && appliances?.length === 0 ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {contextError}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button onClick={continueToSymptoms}>
                Continue
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-soft">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Troubleshooting
              </p>
              <p className="truncate text-sm font-semibold text-ink">
                {mode === "appliance"
                  ? selectedAppliance?.name ?? "Selected appliance"
                  : category
                    ? categoryLabel(category)
                    : "Appliance category"}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setStep(1)}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              Change
            </Button>
          </div>

          <Alert variant="warning" title="Safety first">
            If you notice smoke, sparks, a burning smell, a gas smell, or electric
            shock, stop and contact your local emergency services now. Do not use this
            tool as a substitute for emergency help.
          </Alert>

          <Card>
            <CardHeader className="space-y-1">
              <h2
                ref={stepTwoHeadingRef}
                tabIndex={-1}
                className="text-base font-semibold tracking-tight text-ink focus:outline-none"
              >
                Describe the symptoms
              </h2>
              <p className="text-sm leading-6 text-muted">
                Explain what you see, hear, smell, or feel. Include when it happens and
                anything that changed recently.
              </p>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={handleSubmit} noValidate>
                {submitError ? (
                  <Alert variant="danger" title={submitError.title}>
                    {submitError.message}
                  </Alert>
                ) : null}

                <FormField
                  id="diagnosis-symptoms"
                  label="What are you noticing?"
                  required
                  hint="Up to 2,000 characters. Plain language is fine."
                  error={symptomError ?? undefined}
                >
                  <Textarea
                    id="diagnosis-symptoms"
                    rows={6}
                    maxLength={MAX_SYMPTOMS}
                    value={symptoms}
                    onChange={(event) => {
                      setSymptoms(event.target.value);
                      setSymptomError(null);
                      setSubmitError(null);
                    }}
                    invalid={Boolean(symptomError)}
                    placeholder="Example: The refrigerator is running, but the lower section is not getting cold."
                    aria-describedby={
                      symptomError
                        ? "diagnosis-symptoms-error"
                        : "diagnosis-symptoms-hint"
                    }
                  />
                </FormField>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted">
                    Examples you can start from
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {examples.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => useExample(example)}
                        className="rounded-pill border border-line-strong bg-surface px-3 py-1.5 text-left text-xs leading-5 text-ink-soft transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-muted">
                  <span aria-live="polite">{symptoms.length}/2,000 characters</span>
                  <span>Advisory guidance only — not a confirmed diagnosis.</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => setStep(1)}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                    Back
                  </Button>
                  <Button type="submit">
                    <Sparkles aria-hidden="true" className="size-4" />
                    Analyze symptoms
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <p className="flex items-start gap-2 text-xs leading-5 text-muted">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            The AI may be unavailable. In that case, no result is invented and you will
            see an honest error. Hazardous descriptions may receive deterministic
            safety-only guidance instead of an AI answer.
          </p>
        </div>
      )}
    </div>
  );
}
