import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button } from 'react-bootstrap';
import { useStudents } from '../hooks/useStudents.js';
import usePagination from '../hooks/usePagination.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StudentFilters from '../components/StudentFilters.jsx';
import StudentTable from '../components/StudentTable.jsx';
import Pagination from '../components/Pagination.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { DEPARTMENTS, STUDENTS_PER_PAGE } from '../utils/constants.js';

const INITIAL_FILTERS = { search: '', department: '', semester: '' };

/**
 * View Students page.
 *
 * Data source: the shared student state (useStudents). Search, department and
 * semester filters work on that state, and pagination limits the table to
 * STUDENTS_PER_PAGE rows per page. Loading, error, "no students yet" and
 * "no matching students" states are all handled.
 *
 * Delete asks for confirmation first. The actual DELETE /api/students/:id call
 * is wired up in Part 3 - until then the confirmation shows an honest notice
 * and removes nothing.
 */
function ViewStudents() {
  const { students, loading, error } = useStudents();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [studentToDelete, setStudentToDelete] = useState(null);
  const [notice, setNotice] = useState(null);

  const departmentOptions = useMemo(() => {
    const fromStudents = students.map((student) => student.department).filter(Boolean);
    return [...new Set([...DEPARTMENTS, ...fromStudents])].sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const searchTerm = filters.search.trim().toLowerCase();

    return students.filter((student) => {
      const matchesSearch =
        !searchTerm ||
        [student.studentName, student.rollNumber, student.email].some((value) =>
          String(value ?? '').toLowerCase().includes(searchTerm)
        );

      const matchesDepartment = !filters.department || student.department === filters.department;
      const matchesSemester =
        !filters.semester || String(student.semester) === filters.semester;

      return matchesSearch && matchesDepartment && matchesSemester;
    });
  }, [students, filters]);

  const { page, totalPages, pageItems, totalItems, startIndex, endIndex, goToPage, resetPage } =
    usePagination(filteredStudents, STUDENTS_PER_PAGE);

  const hasActiveFilters = Boolean(
    filters.search.trim() || filters.department || filters.semester
  );

  const handleFilterChange = (name, value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    resetPage();
  };

  const handleClearFilters = () => {
    setFilters(INITIAL_FILTERS);
    resetPage();
  };

  const handleConfirmDelete = () => {
    if (!studentToDelete) return;

    setNotice({
      variant: 'info',
      message: `Deleting ${studentToDelete.studentName} (${studentToDelete.rollNumber}) is not connected yet — the DELETE /api/students/:id request will be wired up in Part 3. No record was deleted.`,
    });
    setStudentToDelete(null);
  };

  const addStudentButton = (
    <Button as={Link} to="/students/add" variant="primary" className="btn-icon-text">
      <i className="bi bi-person-plus-fill" aria-hidden="true" />
      Add Student
    </Button>
  );

  return (
    <div className="page">
      <PageHeader
        title="View Students"
        subtitle="Search, filter and manage all student records."
        actions={addStudentButton}
      />

      {notice && (
        <Alert
          variant={notice.variant}
          dismissible
          onClose={() => setNotice(null)}
          className="page-alert"
        >
          <i className="bi bi-info-circle-fill alert-icon" aria-hidden="true" />
          <span>{notice.message}</span>
        </Alert>
      )}

      {loading && <LoadingState label="Loading students..." />}

      {!loading && error && <ErrorState title="Unable to load students" message={error} />}

      {!loading && !error && (
        <SectionCard bodyClassName="p-0" className="students-card">
          {students.length > 0 && (
            <div className="students-toolbar">
              <StudentFilters
                filters={filters}
                departments={departmentOptions}
                hasActiveFilters={hasActiveFilters}
                onChange={handleFilterChange}
                onClear={handleClearFilters}
              />
              <p className="result-summary mb-0" aria-live="polite">
                Showing <strong>{totalItems}</strong> of <strong>{students.length}</strong>{' '}
                {students.length === 1 ? 'student' : 'students'}
                {hasActiveFilters ? ' (filters applied)' : ''}
              </p>
            </div>
          )}

          {students.length === 0 && (
            <EmptyState
              icon="bi-people"
              title="No students yet"
              description="Student records will appear here once they are available. Start by registering your first student."
              action={addStudentButton}
            />
          )}

          {students.length > 0 && filteredStudents.length === 0 && (
            <EmptyState
              icon="bi-search"
              title="No matching students"
              description="No student matches the current search and filter criteria. Try a different keyword or clear the filters."
              action={
                <Button
                  type="button"
                  variant="outline-primary"
                  onClick={handleClearFilters}
                  className="btn-icon-text"
                >
                  <i className="bi bi-x-circle" aria-hidden="true" />
                  Clear filters
                </Button>
              }
            />
          )}

          {filteredStudents.length > 0 && (
            <>
              <StudentTable
                students={pageItems}
                onView={(student) => navigate(`/students/${student._id}`)}
                onEdit={(student) => navigate(`/students/${student._id}/edit`)}
                onDelete={(student) => setStudentToDelete(student)}
              />
              <Pagination
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                startIndex={startIndex}
                endIndex={endIndex}
                onPageChange={goToPage}
              />
            </>
          )}
        </SectionCard>
      )}

      <ConfirmDialog
        show={Boolean(studentToDelete)}
        title="Delete student?"
        confirmLabel="Delete Student"
        cancelLabel="Cancel"
        confirmIcon="bi-trash3"
        onConfirm={handleConfirmDelete}
        onCancel={() => setStudentToDelete(null)}
        message={
          studentToDelete ? (
            <>
              Are you sure you want to delete{' '}
              <strong>{studentToDelete.studentName}</strong> (
              <span className="roll-chip">{studentToDelete.rollNumber}</span>)? This action
              cannot be undone.
            </>
          ) : null
        }
      />
    </div>
  );
}

export default ViewStudents;
