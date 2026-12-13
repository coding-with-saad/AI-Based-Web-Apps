import {
  AirVent,
  Boxes,
  MonitorSmartphone,
  Refrigerator,
  WashingMachine,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { ApplianceCategory, ApplianceStatus } from "../../lib/api/types";

export const categoryOptions: Array<{
  value: ApplianceCategory;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "air_conditioner", label: "Air conditioner", icon: AirVent },
  { value: "refrigerator", label: "Refrigerator", icon: Refrigerator },
  { value: "washing_machine", label: "Washing machine", icon: WashingMachine },
  { value: "electronics", label: "Electronics", icon: MonitorSmartphone },
  { value: "other", label: "Other", icon: Boxes },
];

export const statusOptions: Array<{ value: ApplianceStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "retired", label: "Archived" },
];

export function categoryLabel(category: ApplianceCategory): string {
  return categoryOptions.find((option) => option.value === category)?.label ?? "Other";
}

export function ApplianceIcon({
  category,
  className = "size-5",
}: {
  category: ApplianceCategory;
  className?: string;
}) {
  const Icon = categoryOptions.find((option) => option.value === category)?.icon ?? Boxes;
  return <Icon aria-hidden="true" className={className} />;
}

const dateFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** Format a backend date-only value without timezone drift. */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) {
    return "Not set";
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return value;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return dateFormatter.format(date);
}

export function catalogLine(
  brand: string | null,
  model: string | null,
): string {
  const parts = [brand?.trim(), model?.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Brand and model not set";
}
