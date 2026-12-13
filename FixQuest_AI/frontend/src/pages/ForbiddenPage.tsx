import { Link } from "react-router-dom";
import { ShieldX } from "lucide-react";

import { buttonClasses } from "../components/ui/Button";

export function ForbiddenPage() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="max-w-md space-y-4 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-card bg-warning-soft text-warning">
          <ShieldX aria-hidden="true" className="size-6" />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Administrator access required
          </h1>
          <p className="text-sm leading-6 text-muted">
            Your account does not have the admin role. This page is only a
            convenience guard; the backend rejects unauthorized admin requests.
          </p>
        </div>
        <Link to="/app" className={buttonClasses({ variant: "secondary" })}>
          Return to dashboard
        </Link>
      </div>
    </div>
  );
}
