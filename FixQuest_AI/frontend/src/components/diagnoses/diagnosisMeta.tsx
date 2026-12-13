import type { LucideIcon } from "lucide-react";
import { ShieldAlert, ShieldCheck } from "lucide-react";

import { Badge } from "../ui/Badge";
import type { BadgeVariant } from "../ui/Badge";
import type { ApplianceCategory, Urgency } from "../../lib/api/types";

export const urgencyMeta: Record<
  Urgency,
  { label: string; variant: BadgeVariant; description: string }
> = {
  low: {
    label: "Low urgency",
    variant: "neutral",
    description: "No urgent safety signal was identified from the description.",
  },
  medium: {
    label: "Medium urgency",
    variant: "info",
    description: "Prompt attention is reasonable; monitor for worsening symptoms.",
  },
  high: {
    label: "High urgency",
    variant: "warning",
    description: "Take safety precautions and seek qualified help promptly.",
  },
  emergency: {
    label: "Emergency",
    variant: "danger",
    description: "Treat this as a potential emergency and get help now.",
  },
};

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  const meta = urgencyMeta[urgency];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

const likelihoodVariants: Record<string, BadgeVariant> = {
  low: "neutral",
  medium: "info",
  high: "warning",
};

export function LikelihoodBadge({ likelihood }: { likelihood: string }) {
  return (
    <Badge variant={likelihoodVariants[likelihood] ?? "neutral"}>
      {likelihood.charAt(0).toUpperCase() + likelihood.slice(1)} likelihood
    </Badge>
  );
}

export const symptomExamples: Record<ApplianceCategory, string[]> = {
  air_conditioner: [
    "It runs but does not cool the room.",
    "It leaks water onto the floor.",
    "It makes a loud rattling noise.",
  ],
  refrigerator: [
    "The fridge is warm but the freezer still works.",
    "Water pools under the crisper drawers.",
    "It runs constantly and makes a clicking sound.",
  ],
  washing_machine: [
    "It stops mid-cycle and will not drain.",
    "It shakes violently during the spin cycle.",
    "Water leaks from under the door.",
  ],
  electronics: [
    "The device will not turn on.",
    "It turns off by itself after a few minutes.",
    "The screen flickers and the device feels warm.",
  ],
  other: [
    "It makes an unusual noise during use.",
    "It stopped working suddenly.",
    "It leaks or gives off an unusual smell.",
  ],
};

export function examplesFor(category: ApplianceCategory | null): string[] {
  return symptomExamples[category ?? "other"];
}

export function safetyIconFor(urgency: Urgency): LucideIcon {
  if (urgency === "emergency" || urgency === "high") {
    return ShieldAlert;
  }
  return ShieldCheck;
}
