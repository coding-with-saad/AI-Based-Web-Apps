import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin, Pencil, RotateCcw, Archive } from "lucide-react";

import type { Appliance } from "../../lib/api/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import {
  ApplianceIcon,
  catalogLine,
  categoryLabel,
  formatDateOnly,
} from "./applianceMeta";

export function ApplianceCard({
  appliance,
  onEdit,
  onRetire,
  onRestore,
}: {
  appliance: Appliance;
  onEdit: (appliance: Appliance) => void;
  onRetire: (appliance: Appliance) => void;
  onRestore: (appliance: Appliance) => void;
}) {
  const retired = appliance.status === "retired";

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
          <ApplianceIcon category={appliance.category} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="truncate text-sm font-semibold text-ink">{appliance.name}</h2>
            {retired ? <Badge variant="warning">Archived</Badge> : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">{categoryLabel(appliance.category)}</p>
        </div>
      </div>

      <p className="mt-4 truncate text-sm text-ink-soft">{catalogLine(appliance.brand, appliance.model)}</p>

      <dl className="mt-3 grid gap-2 text-xs text-muted">
        <div className="flex items-center gap-2">
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          <dt className="sr-only">Location</dt>
          <dd className="truncate">{appliance.location?.trim() || "Location not set"}</dd>
        </div>
        <div className="flex items-center gap-2">
          <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
          <dt className="sr-only">Purchase date</dt>
          <dd>Purchased {formatDateOnly(appliance.purchase_date)}</dd>
        </div>
      </dl>

      {appliance.notes ? (
        <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted">{appliance.notes}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <Link
          to={`/app/appliances/${appliance.id}`}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
        >
          Details
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
        <Button variant="ghost" size="sm" onClick={() => onEdit(appliance)}>
          <Pencil aria-hidden="true" className="size-3.5" />
          Edit
        </Button>
        {retired ? (
          <Button variant="ghost" size="sm" onClick={() => onRestore(appliance)}>
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Restore
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => onRetire(appliance)}>
            <Archive aria-hidden="true" className="size-3.5" />
            Retire
          </Button>
        )}
      </div>
    </Card>
  );
}
