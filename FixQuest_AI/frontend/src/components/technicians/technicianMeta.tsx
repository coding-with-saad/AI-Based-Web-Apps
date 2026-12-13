import { Badge } from "../ui/Badge";
import type { BadgeVariant } from "../ui/Badge";
import type { Technician, VerificationStatus } from "../../lib/api/types";

export const verificationOptions: Array<{
  value: VerificationStatus;
  label: string;
  variant: BadgeVariant;
}> = [
  { value: "unverified", label: "Not verified", variant: "neutral" },
  { value: "pending", label: "Verification pending", variant: "warning" },
  { value: "verified", label: "Verified listing", variant: "success" },
];

export function verificationLabel(status: VerificationStatus): string {
  return (
    verificationOptions.find((option) => option.value === status)?.label ?? status
  );
}

export function verificationVariant(status: VerificationStatus): BadgeVariant {
  return (
    verificationOptions.find((option) => option.value === status)?.variant ??
    "neutral"
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return (
    <Badge variant={verificationVariant(status)}>{verificationLabel(status)}</Badge>
  );
}

export function TechnicianBadges({ technician }: { technician: Technician }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <VerificationBadge status={technician.verification_status} />
      {technician.is_demo ? (
        <Badge variant="info">Fictional demo listing</Badge>
      ) : null}
      {!technician.is_active ? <Badge variant="neutral">Archived</Badge> : null}
    </div>
  );
}
