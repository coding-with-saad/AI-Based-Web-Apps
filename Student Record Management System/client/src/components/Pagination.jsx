/**
 * Build the list of page numbers to show. When there are many pages, first and
 * last pages stay visible with ellipses around the current page.
 */
function getPageItems(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) items.push('start-ellipsis');
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < totalPages - 1) items.push('end-ellipsis');
  items.push(totalPages);

  return items;
}

/**
 * Pagination footer for the student table: result count, previous/next buttons
 * and numbered page buttons.
 */
function Pagination({ page, totalPages, totalItems, startIndex, endIndex, onPageChange }) {
  if (totalItems === 0) return null;

  const pageItems = getPageItems(page, totalPages);

  return (
    <div className="table-pagination">
      <p className="pagination-summary mb-0" aria-live="polite">
        Showing <strong>{startIndex}–{endIndex}</strong> of <strong>{totalItems}</strong>{' '}
        {totalItems === 1 ? 'student' : 'students'}
      </p>

      {totalPages > 1 && (
        <nav aria-label="Student list pagination">
          <ul className="pagination mb-0">
            <li className={`page-item ${page === 1 ? 'disabled' : ''}`}>
              <button
                type="button"
                className="page-link"
                onClick={() => onPageChange(page - 1)}
                disabled={page === 1}
                aria-label="Previous page"
              >
                <i className="bi bi-chevron-left" aria-hidden="true" />
              </button>
            </li>

            {pageItems.map((item) =>
              typeof item === 'number' ? (
                <li key={item} className={`page-item ${item === page ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => onPageChange(item)}
                    aria-current={item === page ? 'page' : undefined}
                    aria-label={`Page ${item}`}
                  >
                    {item}
                  </button>
                </li>
              ) : (
                <li key={item} className="page-item disabled">
                  <span className="page-link" aria-hidden="true">
                    &hellip;
                  </span>
                </li>
              )
            )}

            <li className={`page-item ${page === totalPages ? 'disabled' : ''}`}>
              <button
                type="button"
                className="page-link"
                onClick={() => onPageChange(page + 1)}
                disabled={page === totalPages}
                aria-label="Next page"
              >
                <i className="bi bi-chevron-right" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}

export default Pagination;
