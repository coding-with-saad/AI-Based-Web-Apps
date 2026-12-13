import type { ReactNode } from "react";
import { Info, ShieldCheck, Wrench } from "lucide-react";

import type { Diagnosis } from "../../lib/api/types";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/Card";
import { LikelihoodBadge, UrgencyBadge, urgencyMeta } from "./diagnosisMeta";

function flagLabel(flag: string): string {
  return flag.replace(/_/g, " ");
}

function SafetyBanner({ diagnosis }: { diagnosis: Diagnosis }) {
  const { urgency, ai_response: advice, safety_flags: flags } = diagnosis;
  const warnings = advice.safety_warnings;
  const emergency = urgency === "emergency";
  const high = urgency === "high";
  const hasWarnings = warnings.length > 0 || flags.length > 0;
  const professional = advice.professional_help_recommended;

  if (!emergency && !high && !hasWarnings && !professional) {
    return null;
  }

  const variant = emergency ? "danger" : high || hasWarnings ? "warning" : "info";
  const title = emergency
    ? "Emergency safety warning"
    : high
      ? "High urgency — take safety precautions"
      : hasWarnings
        ? "Safety notice"
        : "Professional help recommended";

  return (
    <Alert variant={variant} title={title} className="border-2">
      <div className="space-y-2">
        {emergency ? (
          <p>
            Your description includes an emergency-level signal. Keep people and pets
            away. If there is fire, smoke, gas, or electric shock, call your local
            emergency services now. Do not touch damaged, wet, or hot parts.
          </p>
        ) : high ? (
          <p>
            Your description indicates high urgency. Stop using the appliance if it is
            safe to do so, avoid damaged or hot parts, and arrange qualified help
            promptly.
          </p>
        ) : null}

        {warnings.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}

        {professional ? (
          <p className="font-medium">
            Professional help is recommended for this situation.
          </p>
        ) : null}

        {flags.length > 0 ? (
          <p className="text-xs font-medium uppercase tracking-wide">
            Safety screening detected: {flags.map(flagLabel).join(", ")}
          </p>
        ) : null}
      </div>
    </Alert>
  );
}

function GuidanceList({
  title,
  description,
  items,
  icon,
}: {
  title: string;
  description: string;
  items: string[];
  icon: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
          {icon}
        </span>
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          <p className="text-sm leading-6 text-muted">{description}</p>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted">No specific items were listed.</p>
        ) : (
          <ol className="space-y-3">
            {items.map((item, index) => (
              <li key={`${index}-${item}`} className="flex gap-3 text-sm leading-6 text-ink-soft">
                <span
                  aria-hidden="true"
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-muted text-xs font-semibold text-ink-soft"
                >
                  {index + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

export function DiagnosisResult({ diagnosis }: { diagnosis: Diagnosis }) {
  const advice = diagnosis.ai_response;
  const urgency = urgencyMeta[diagnosis.urgency];

  return (
    <div className="space-y-4">
      <SafetyBanner diagnosis={diagnosis} />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Advisory summary</CardTitle>
              <Badge variant={diagnosis.ai_generated ? "brand" : "info"}>
                {diagnosis.ai_generated ? "AI-assisted" : "Safety-only guidance"}
              </Badge>
            </div>
            <p className="text-sm leading-6 text-muted">
              Based on the description you provided. This is guidance, not a confirmed
              diagnosis.
            </p>
          </div>
          <UrgencyBadge urgency={diagnosis.urgency} />
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm leading-7 text-ink-soft">{advice.summary}</p>
          <p className="text-xs leading-5 text-muted">{urgency.description}</p>
          {!diagnosis.ai_generated ? (
            <Alert variant="info" title="Generated by deterministic safety rules">
              The AI service was unavailable, so this response contains safety-first
              guidance only. It is not an AI diagnosis.
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Possible causes</CardTitle>
          <p className="text-sm leading-6 text-muted">
            These are possibilities to discuss with a qualified technician, not
            confirmed facts.
          </p>
        </CardHeader>
        <CardContent>
          {advice.possible_causes.length === 0 ? (
            <p className="text-sm text-muted">No specific possible causes were listed.</p>
          ) : (
            <ul className="space-y-3">
              {advice.possible_causes.map((cause) => (
                <li
                  key={`${cause.title}-${cause.likelihood_label}`}
                  className="rounded-control border border-line bg-canvas p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{cause.title}</h3>
                    <LikelihoodBadge likelihood={cause.likelihood_label} />
                  </div>
                  <p className="mt-1 text-sm leading-6 text-ink-soft">
                    {cause.explanation}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <GuidanceList
          title="Safe checks"
          description="Non-invasive checks you can do without opening panels or touching wiring."
          items={advice.safe_checks}
          icon={<ShieldCheck aria-hidden="true" className="size-4" />}
        />
        <GuidanceList
          title="Recommended next steps"
          description="Suggested actions, including when to involve a professional."
          items={advice.recommended_next_steps}
          icon={<Wrench aria-hidden="true" className="size-4" />}
        />
      </div>

      {advice.professional_help_recommended ? (
        <Alert variant="info" title="Professional help recommended">
          A qualified appliance technician or other appropriate professional should
          assess this issue before you rely on the appliance again.
        </Alert>
      ) : null}

      <Alert variant="info" title="Advisory guidance, not a confirmed diagnosis">
        <p>{advice.disclaimer}</p>
        <p className="mt-2">
          FixQuest AI does not inspect your appliance and cannot confirm the cause. If
          symptoms worsen, or if you are unsure, stop and seek qualified help.
        </p>
      </Alert>

      <p className="flex items-center gap-2 text-xs text-muted">
        <Info aria-hidden="true" className="size-3.5" />
        Safety screening: {diagnosis.safety_screened ? "completed" : "not recorded"}.
        AI-generated content is validated and advisory only.
      </p>
    </div>
  );
}
