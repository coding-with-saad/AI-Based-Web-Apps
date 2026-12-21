/**
 * Error panel with an optional retry button.
 */
function ErrorState({
  title = 'Unable to load data',
  message = 'Something went wrong while loading this information. Please try again.',
  onRetry,
}) {
  return (
    <div className="error-state" role="alert">
      <span className="error-state-icon" aria-hidden="true">
        <i className="bi bi-exclamation-triangle-fill" />
      </span>
      <h3 className="error-state-title">{title}</h3>
      <p className="error-state-text">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={onRetry}>
          <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}

export default ErrorState;
