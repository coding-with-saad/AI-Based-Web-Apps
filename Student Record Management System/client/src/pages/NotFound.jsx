import { Link } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import EmptyState from '../components/EmptyState.jsx';

function NotFound() {
  return (
    <div className="page">
      <div className="section-card bg-white">
        <EmptyState
          icon="bi-compass"
          title="404 — Page not found"
          description="The page you are looking for does not exist or may have been moved. Use the buttons below to get back to the dashboard or the student list."
          action={
            <>
              <Button as={Link} to="/dashboard" variant="primary" className="btn-icon-text">
                <i className="bi bi-grid-1x2-fill" aria-hidden="true" />
                Go to Dashboard
              </Button>
              <Button as={Link} to="/students" variant="outline-primary" className="btn-icon-text">
                <i className="bi bi-people" aria-hidden="true" />
                View Students
              </Button>
            </>
          }
        />
      </div>
    </div>
  );
}

export default NotFound;
