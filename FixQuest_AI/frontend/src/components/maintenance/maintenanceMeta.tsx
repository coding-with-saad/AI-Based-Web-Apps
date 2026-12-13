import type { BadgeVariant } from "../ui/Badge";
import { Badge } from "../ui/Badge";
import type {
  MaintenanceStatus,
  MaintenanceTask,
  Recurrence,
} from "../../lib/api/types";

export const maintenanceStatusOptions: Array<{
  value: MaintenanceStatus;
  label: string;
  variant: BadgeVariant;
}> = [
  { value: "pending", label: "Pending", variant: "info" },
  { value: "completed", label: "Completed", variant: "success" },
  { value: "skipped", label: "Skipped", variant: "neutral" },
];

export const recurrenceOptions: Array<{ value: Recurrence; label: string }> = [
  { value: "none", label: "Does not repeat" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "semi_annual", label: "Every 6 months" },
  { value: "annual", label: "Yearly" },
];

export function maintenanceStatusLabel(status: MaintenanceStatus): string {
  return (
    maintenanceStatusOptions.find((option) => option.value === status)?.label ??
    status
  );
}

export function maintenanceStatusVariant(
  status: MaintenanceStatus,
): BadgeVariant {
  return (
    maintenanceStatusOptions.find((option) => option.value === status)?.variant ??
    "neutral"
  );
}

export function recurrenceLabel(recurrence: Recurrence): string {
  return (
    recurrenceOptions.find((option) => option.value === recurrence)?.label ??
    recurrence
  );
}

export function MaintenanceStatusBadge({
  status,
}: {
  status: MaintenanceStatus;
}) {
  return (
    <Badge variant={maintenanceStatusVariant(status)}>
      {maintenanceStatusLabel(status)}
    </Badge>
  );
}

export interface DueIndicator {
  label: string;
  variant: BadgeVariant;
}

/** Use the server-computed due indicators rather than recalculating dates. */
export function dueIndicator(task: MaintenanceTask): DueIndicator {
  if (task.status === "completed") {
    return { label: "Completed", variant: "success" };
  }
  if (task.status === "skipped") {
    return { label: "Skipped", variant: "neutral" };
  }
  if (task.is_overdue) {
    const days = Math.abs(task.days_until_due);
    return {
      label: `Overdue by ${days} ${days === 1 ? "day" : "days"}`,
      variant: "danger",
    };
  }
  if (task.days_until_due === 0) {
    return { label: "Due today", variant: "warning" };
  }
  if (task.days_until_due === 1) {
    return { label: "Due tomorrow", variant: "warning" };
  }
  if (task.is_upcoming) {
    return {
      label: `Due in ${task.days_until_due} days`,
      variant: "warning",
    };
  }
  return { label: "Scheduled", variant: "neutral" };
}

export function DueBadge({ task }: { task: MaintenanceTask }) {
  const indicator = dueIndicator(task);
  return <Badge variant={indicator.variant}>{indicator.label}</Badge>;
}
