import type { HTMLAttributes, ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";

import { cn } from "../../lib/utils/cn";

export type AlertVariant = "info" | "success" | "warning" | "danger";

const variants: Record<
  AlertVariant,
  { container: string; icon: ReactNode; label: string }
> = {
  info: {
    container: "border-info/20 bg-info-soft text-ink-soft",
    icon: <Info aria-hidden="true" className="size-5 text-info" />,
    label: "Information",
  },
  success: {
    container: "border-success/20 bg-success-soft text-ink-soft",
    icon: <CheckCircle2 aria-hidden="true" className="size-5 text-success" />,
    label: "Success",
  },
  warning: {
    container: "border-warning/20 bg-warning-soft text-ink-soft",
    icon: <AlertTriangle aria-hidden="true" className="size-5 text-warning" />,
    label: "Warning",
  },
  danger: {
    container: "border-danger/20 bg-danger-soft text-ink-soft",
    icon: <ShieldAlert aria-hidden="true" className="size-5 text-danger" />,
    label: "Important",
  },
};

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
  children?: ReactNode;
}

export function Alert({
  variant = "info",
  title,
  className,
  children,
  ...props
}: AlertProps) {
  const config = variants[variant];
  return (
    <div
      role={variant === "danger" ? "alert" : "status"}
      className={cn(
        "flex gap-3 rounded-card border p-4 text-sm leading-6 animate-fade-in",
        config.container,
        className,
      )}
      {...props}
    >
      <span className="mt-0.5 shrink-0">{config.icon}</span>
      <div className="space-y-0.5">
        {title ? <p className="font-semibold text-ink">{title}</p> : null}
        <div>{children ?? config.label}</div>
      </div>
    </div>
  );
}
