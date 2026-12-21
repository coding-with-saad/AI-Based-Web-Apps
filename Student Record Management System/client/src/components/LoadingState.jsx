import { Spinner } from 'react-bootstrap';

/**
 * Simple centered loading indicator with an accessible label.
 */
function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <Spinner animation="border" variant="primary" className="loading-spinner" />
      <span className="loading-label">{label}</span>
    </div>
  );
}

export default LoadingState;
