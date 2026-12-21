import { Button } from 'react-bootstrap';
import { getInitials } from '../utils/formatters.js';

/**
 * Student management table.
 *
 * Desktop (xxl, 1400px and up): full 8-column table with fixed column widths so
 * every column - including the row actions - stays visible without scrolling.
 * Long text (a very long department name) is truncated with an ellipsis and the
 * full value is available through the title tooltip.
 *
 * Below 1400px (tablets, phones and smaller laptops): the same records are
 * shown as compact cards so no horizontal scrolling is needed.
 *
 * Props:
 * - students: array of student records for the current page
 * - onView(student), onEdit(student), onDelete(student): action handlers
 */
function StudentTable({ students, onView, onEdit, onDelete }) {
  return (
    <>
      {/* Desktop table (1400px and wider) */}
      <div className="table-wrap d-none d-xxl-block">
        <table className="table app-table align-middle student-table student-table-fixed mb-0">
          <colgroup>
            <col className="col-student" />
            <col className="col-roll" />
            <col className="col-email" />
            <col className="col-department" />
            <col className="col-semester" />
            <col className="col-section" />
            <col className="col-contact" />
            <col className="col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Student Name</th>
              <th scope="col">Roll Number</th>
              <th scope="col">Email</th>
              <th scope="col">Department</th>
              <th scope="col">Semester</th>
              <th scope="col">Section</th>
              <th scope="col">Contact Number</th>
              <th scope="col" className="text-end">
                Actions
              </th>
            </tr>
          </thead>

          <tbody>
            {students.map((student) => (
              <tr key={student._id}>
                <td>
                  <div className="d-flex align-items-center gap-2 min-w-0">
                    <span className="avatar avatar-sm" aria-hidden="true">
                      {getInitials(student.studentName)}
                    </span>
                    <span className="fw-semibold student-name-cell" title={student.studentName}>
                      {student.studentName}
                    </span>
                  </div>
                </td>
                <td>
                  <span className="roll-chip">{student.rollNumber}</span>
                </td>
                <td>
                  <a
                    href={`mailto:${student.email}`}
                    className="table-link email-cell"
                    title={student.email}
                  >
                    {student.email}
                  </a>
                </td>
                <td title={student.department}>{student.department}</td>
                <td>
                  <span className="soft-badge">Sem {student.semester}</span>
                </td>
                <td>
                  <span className="soft-badge">Sec {student.section}</span>
                </td>
                <td title={student.contactNumber}>{student.contactNumber}</td>
                <td className="text-end">
                  <div
                    className="d-inline-flex gap-1 table-actions"
                    role="group"
                    aria-label={`Actions for ${student.studentName}`}
                  >
                    <button
                      type="button"
                      className="action-btn"
                      title="View details"
                      aria-label={`View details of ${student.studentName}`}
                      onClick={() => onView(student)}
                    >
                      <i className="bi bi-eye" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      title="Edit student"
                      aria-label={`Edit ${student.studentName}`}
                      onClick={() => onEdit(student)}
                    >
                      <i className="bi bi-pencil-square" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="action-btn action-btn-danger"
                      title="Delete student"
                      aria-label={`Delete ${student.studentName}`}
                      onClick={() => onDelete(student)}
                    >
                      <i className="bi bi-trash3" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Card list for tablets, phones and laptops below 1400px */}
      <ul className="list-unstyled student-cards d-xxl-none mb-0">
        {students.map((student) => (
          <li key={student._id} className="student-card">
            <div className="d-flex align-items-start gap-3">
              <span className="avatar" aria-hidden="true">
                {getInitials(student.studentName)}
              </span>
              <div className="min-w-0 flex-grow-1">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <h3 className="student-card-name mb-0">{student.studentName}</h3>
                  <span className="roll-chip">{student.rollNumber}</span>
                </div>
                <p className="student-card-meta mb-0 text-truncate">
                  <i className="bi bi-envelope" aria-hidden="true" />
                  <span>{student.email}</span>
                </p>
              </div>
            </div>

            <dl className="student-card-grid mb-0">
              <div>
                <dt>Department</dt>
                <dd>{student.department}</dd>
              </div>
              <div>
                <dt>Semester</dt>
                <dd>Semester {student.semester}</dd>
              </div>
              <div>
                <dt>Section</dt>
                <dd>Section {student.section}</dd>
              </div>
              <div>
                <dt>Contact Number</dt>
                <dd>{student.contactNumber}</dd>
              </div>
            </dl>

            <div className="student-card-actions">
              <Button
                type="button"
                size="sm"
                variant="outline-primary"
                className="btn-icon-text"
                onClick={() => onView(student)}
                aria-label={`View details of ${student.studentName}`}
              >
                <i className="bi bi-eye" aria-hidden="true" />
                View
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline-primary"
                className="btn-icon-text"
                onClick={() => onEdit(student)}
                aria-label={`Edit ${student.studentName}`}
              >
                <i className="bi bi-pencil-square" aria-hidden="true" />
                Edit
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline-danger"
                className="btn-icon-text"
                onClick={() => onDelete(student)}
                aria-label={`Delete ${student.studentName}`}
              >
                <i className="bi bi-trash3" aria-hidden="true" />
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export default StudentTable;
