import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={
        compact
          ? "flex flex-col items-center gap-3 px-5 py-8 text-center"
          : "flex flex-col items-center gap-4 rounded-card border border-dashed border-line-strong bg-surface/70 px-6 py-12 text-center"
      }
    >
      <span className="grid size-12 place-items-center rounded-full bg-surface-muted text-muted">
        {icon ?? <Inbox aria-hidden="true" className="size-6" />}
      </span>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {description ? (
          <p className="text-sm leading-6 text-muted">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
