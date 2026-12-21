import { useMemo, useState } from 'react';

/**
 * Client-side pagination helper.
 * Returns the items for the current page plus the information needed to render
 * page controls. The page number is clamped automatically when the list shrinks.
 */
export default function usePagination(items, pageSize) {
  const [requestedPage, setRequestedPage] = useState(1);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const pageItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  const startIndex = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalItems);

  const goToPage = (nextPage) => {
    setRequestedPage(Math.min(Math.max(1, nextPage), totalPages));
  };

  const resetPage = () => setRequestedPage(1);

  return { page, totalPages, pageItems, totalItems, startIndex, endIndex, goToPage, resetPage };
}
