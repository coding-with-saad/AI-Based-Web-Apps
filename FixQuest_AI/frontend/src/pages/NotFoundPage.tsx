import { Link } from "react-router-dom";
import { Compass } from "lucide-react";

import { buttonClasses } from "../components/ui/Button";

export function NotFoundPage() {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-16">
      <div className="w-full max-w-md space-y-5 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-card bg-brand-soft text-brand">
          <Compass aria-hidden="true" className="size-7" />
        </span>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">
            404
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            This page wandered off.
          </h1>
          <p className="text-sm leading-6 text-muted">
            The address may be mistyped, or the screen may not exist in this preview.
          </p>
        </div>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className={buttonClasses()}>
            Back to overview
          </Link>
          <Link to="/app" className={buttonClasses({ variant: "secondary" })}>
            Open workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
