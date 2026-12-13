import type { BadgeVariant } from "../ui/Badge";
import { Badge } from "../ui/Badge";
import type { Warranty, WarrantyStatus } from "../../lib/api/types";

export const warrantyStatusMeta: Record<
  WarrantyStatus,
  { label: string; variant: BadgeVariant; description: string }
> = {
  active: {
    label: "Active",
    variant: "success",
    description: "Coverage is currently in effect.",
  },
  expiring_soon: {
    label: "Expiring soon",
    variant: "warning",
    description: "Coverage ends within the next 30 days.",
  },
  expired: {
    label: "Expired",
    variant: "danger",
    description: "The coverage end date has passed.",
  },
  not_started: {
    label: "Not started",
    variant: "info",
    description: "The coverage start date is in the future.",
  },
};

export function WarrantyStatusBadge({ status }: { status: WarrantyStatus }) {
  const meta = warrantyStatusMeta[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

/** Use the server-computed days value, which is signed for expired warranties. */
export function warrantyExpiryLabel(warranty: Warranty): string {
  if (warranty.status === "not_started") {
    return "Coverage has not started yet";
  }
  if (warranty.days_until_expiry < 0) {
    const days = Math.abs(warranty.days_until_expiry);
    return `Expired ${days} ${days === 1 ? "day" : "days"} ago`;
  }
  if (warranty.days_until_expiry === 0) {
    return "Expires today";
  }
  return `Expires in ${warranty.days_until_expiry} ${
    warranty.days_until_expiry === 1 ? "day" : "days"
  }`;
}
