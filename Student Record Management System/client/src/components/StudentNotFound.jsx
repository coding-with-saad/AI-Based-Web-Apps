import { Link } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import EmptyState from './EmptyState.jsx';

/**
 * Graceful "missing student" state for the Details and Update pages.
 * Shown when the id in the URL is invalid or the backend reports that no
 * student record exists for it (removed record or wrong link).
 */
function StudentNotFound({ id }) {
  return (
    <div className="section-card bg-white">
      <EmptyState
        icon="bi-person-x"
        title="Student not found"
        description={
          <>
            No student record matches the ID{' '}
            {id ? <code className="inline-id">{id}</code> : 'provided'}. The record may have been
            removed, or the link may be incorrect.
          </>
        }
        action={
          <>
            <Button as={Link} to="/students" variant="primary" className="btn-icon-text">
              <i className="bi bi-arrow-left" aria-hidden="true" />
              Back to View Students
            </Button>
            <Button as={Link} to="/students/add" variant="outline-primary" className="btn-icon-text">
              <i className="bi bi-person-plus-fill" aria-hidden="true" />
              Add Student
            </Button>
          </>
        }
      />
    </div>
  );
}

export default StudentNotFound;
