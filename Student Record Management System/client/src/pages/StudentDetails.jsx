import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import { useStudents } from '../hooks/useStudents.js';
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
 * Shows the complete record (all eight fields) for the id in the URL, with a
 * button back to the student list and an Edit shortcut. Missing or invalid ids
 * show a friendly "Student not found" state.
 */
function StudentDetails() {
  const { id } = useParams();
  const { students, loading, error } = useStudents();

  const student = useMemo(
    () => students.find((item) => item._id === id),
    [students, id]
  );

  return (
    <div className="page">
      <PageHeader
        title="Student Details"
        subtitle={
          student
            ? 'Complete information for this student record.'
            : 'Full information for a single student record.'
        }
        backTo="/students"
        backLabel="Back to View Students"
        actions={
          student ? (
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

      {loading && <LoadingState label="Loading student details..." />}

      {!loading && error && <ErrorState title="Unable to load student" message={error} />}

      {!loading && !error && !student && <StudentNotFound id={id} />}

      {!loading && !error && student && (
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
