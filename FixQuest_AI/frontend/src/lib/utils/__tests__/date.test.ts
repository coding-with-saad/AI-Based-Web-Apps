import { describe, expect, it } from "vitest";

import {
  addDaysIsoDate,
  formatDateOnly,
  formatDateTime,
  todayIsoDate,
} from "../date";

const localDateTimeFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

describe("date display helpers", () => {
  it("formats date-only values without timezone drift", () => {
    expect(formatDateOnly("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDateOnly("2026-12-31")).toBe("Dec 31, 2026");
    expect(formatDateOnly(null)).toBe("Not set");
  });

  it("formats API UTC timestamps in the local display timezone", () => {
    const value = "2026-01-01T23:30:00Z";
    expect(formatDateTime(value)).toBe(
      localDateTimeFormatter.format(new Date(value)),
    );
    expect(formatDateTime(null)).toBe("Not recorded");
  });

  it("adds days to date-only values using calendar dates", () => {
    expect(addDaysIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(todayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
