const dateFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

// API timestamps are normalized UTC values. Display them in the viewer's
// local timezone; date-only fields are formatted separately below so they do
// not drift across timezone boundaries.
const dateTimeFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return null;
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** Format a backend date-only value without timezone drift. */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) {
    return "Not set";
  }
  const date = parseDateOnly(value);
  return date ? dateFormatter.format(date) : value;
}

/** Format an API UTC timestamp; invalid values fall back to the raw string. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return "Not recorded";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return dateTimeFormatter.format(date);
}

/** Today's UTC date as YYYY-MM-DD, matching backend date-only calculations. */
export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Add whole days to an ISO date-only value. */
export function addDaysIsoDate(value: string, days: number): string {
  const date = parseDateOnly(value);
  if (!date) {
    return value;
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
