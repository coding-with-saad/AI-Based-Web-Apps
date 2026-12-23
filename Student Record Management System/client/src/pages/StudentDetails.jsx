import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import { getApiError, isStudentNotFoundError } from '../services/api.js';
import { fetchStudentById } from '../services/studentService.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import StudentNotFound from '../components/StudentNotFound.jsx';
import { formatDateTime, getInitials } from '../utils/formatters.js';

/**
 * One labelled value in the student details grid.
 */
function DetailItem({ icon, label, value, fullWidth = false, mono = false }) {
  return (
    <div className={`detail-item ${fullWidth ? 'detail-item-full' : ''}`}>
      <dt className="detail-label">
        <i className={`bi ${icon}`} aria-hidden="true" />
        {label}
      </dt>
      <dd className={`detail-value ${mono ? 'detail-value-mono' : ''}`}>{value || '—'}</dd>
    </div>
  );
}

/**
 * Student Details page.
 *
 * Fetches the complete record (all eight fields) from the backend with
 * GET /api/students/:id, so direct links and page refreshes work. Invalid ids
 * and missing records show a friendly "Student not found" state; network or
 * server problems show an error with a retry button.
 */
function StudentDetails() {
  const { id } = useParams();

  // `id` is stored with the result so that navigating to a different student
  // shows the loading state until that student's response arrives.
  const [loadState, setLoadState] = useState({
    id: null,
    status: 'loading',
    student: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;

    fetchStudentById(id)
      .then((student) => {
        if (!ignore) setLoadState({ id, status: 'ready', student, error: null });
      })
      .catch((error) => {
        if (ignore) return;
        const apiError = getApiError(error);
        if (isStudentNotFoundError(apiError)) {
          setLoadState({ id, status: 'notfound', student: null, error: null });
        } else {
          setLoadState({ id, status: 'error', student: null, error: apiError.message });
        }
      });

    return () => {
      ignore = true;
    };
  }, [id, attempt]);

  const current =
    loadState.id === id ? loadState : { id, status: 'loading', student: null, error: null };
  const { status, student, error } = current;

  const handleRetry = () => {
    setLoadState({ id: null, status: 'loading', student: null, error: null });
    setAttempt((previous) => previous + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Student Details"
        subtitle={
          status === 'ready' && student
            ? 'Complete information for this student record.'
            : 'Full information for a single student record.'
        }
        backTo="/students"
        backLabel="Back to View Students"
        actions={
          status === 'ready' && student ? (
            <Button
              as={Link}
              to={`/students/${student._id}/edit`}
              variant="primary"
              className="btn-icon-text"
            >
              <i className="bi bi-pencil-square" aria-hidden="true" />
              Edit Student
            </Button>
          ) : null
        }
      />

      {status === 'loading' && <LoadingState label="Loading student details..." />}

      {status === 'error' && (
        <ErrorState title="Unable to load student" message={error} onRetry={handleRetry} />
      )}

      {status === 'notfound' && <StudentNotFound id={id} />}

      {status === 'ready' && student && (
        <div className="row g-4">
          <div className="col-12 col-lg-4">
            <div className="section-card profile-card h-100">
              <div className="card-body p-4 text-center">
                <span className="avatar avatar-lg mx-auto mb-3" aria-hidden="true">
                  {getInitials(student.studentName)}
                </span>
                <h2 className="profile-card-name mb-2">{student.studentName}</h2>
                <span className="roll-chip">{student.rollNumber}</span>

                <div className="d-flex flex-wrap justify-content-center gap-2 mt-3">
                  <span className="detail-pill">
                    <i className="bi bi-building" aria-hidden="true" />
                    {student.department}
                  </span>
                  <span className="detail-pill">
                    <i className="bi bi-mortarboard" aria-hidden="true" />
                    Semester {student.semester} &middot; Section {student.section}
                  </span>
                </div>

                <div className="profile-card-actions mt-4">
                  <Button
                    as={Link}
                    to="/students"
                    variant="outline-primary"
                    className="btn-icon-text w-100"
                  >
                    <i className="bi bi-arrow-left" aria-hidden="true" />
                    Back to Student List
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-8">
            <SectionCard
              title="Student Information"
              icon="bi-person-badge"
              subtitle="All eight fields of the student record."
            >
              <dl className="detail-grid mb-0">
                <DetailItem icon="bi-person" label="Student Name" value={student.studentName} />
                <DetailItem icon="bi-hash" label="Roll Number" value={student.rollNumber} mono />
                <DetailItem icon="bi-envelope" label="Email Address" value={student.email} />
                <DetailItem icon="bi-telephone" label="Contact Number" value={student.contactNumber} />
                <DetailItem icon="bi-building" label="Department" value={student.department} />
                <DetailItem icon="bi-mortarboard" label="Semester" value={`Semester ${student.semester}`} />
                <DetailItem icon="bi-collection" label="Section" value={`Section ${student.section}`} />
                <DetailItem icon="bi-geo-alt" label="Address" value={student.address} fullWidth />
              </dl>

              {(student.createdAt || student.updatedAt) && (
                <div className="detail-meta">
                  {student.createdAt && (
                    <span>
                      <i className="bi bi-clock" aria-hidden="true" />
                      Added: {formatDateTime(student.createdAt)}
                    </span>
                  )}
                  {student.updatedAt && (
                    <span>
                      <i className="bi bi-arrow-repeat" aria-hidden="true" />
                      Last updated: {formatDateTime(student.updatedAt)}
                    </span>
                  )}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}

export default StudentDetails;
