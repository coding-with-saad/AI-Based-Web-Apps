import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export type QueryPatch = Record<string, string | number | boolean | undefined | null>;

function normalize(value: string | number | boolean | undefined | null): string | null {
  if (value === undefined || value === null || value === false || value === "") {
    return null;
  }
  if (value === true) {
    return "1";
  }
  return String(value);
}

/**
 * Small reusable wrapper over React Router's `useSearchParams` for list pages.
 * Filter changes reset pagination unless explicitly told not to, and empty
 * values are removed so URLs stay clean and refresh/back preserve state.
 */
export function useListQuery() {
  const [searchParams, setSearchParams] = useSearchParams();

  const update = useCallback(
    (patch: QueryPatch, options: { resetPage?: boolean } = {}) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(patch)) {
        const normalized = normalize(value);
        if (normalized === null) {
          next.delete(key);
        } else {
          next.set(key, normalized);
        }
      }
      if (options.resetPage !== false) {
        next.delete("page");
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  return { params: searchParams, update };
}

export function parsePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
