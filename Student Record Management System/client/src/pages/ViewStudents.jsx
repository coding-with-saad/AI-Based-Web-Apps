import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import { useStudents } from '../hooks/useStudents.js';
import usePagination from '../hooks/usePagination.js';
import { getApiError } from '../services/api.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import NoticeAlert from '../components/NoticeAlert.jsx';
import StudentFilters from '../components/StudentFilters.jsx';
import StudentTable from '../components/StudentTable.jsx';
import Pagination from '../components/Pagination.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { DEPARTMENTS, SEARCH_DEBOUNCE_MS, STUDENTS_PER_PAGE } from '../utils/constants.js';

const INITIAL_FILTERS = { search: '', department: '', semester: '' };
const INITIAL_SEARCH_STATE = { term: '', results: [], loading: false, error: null };

/**
 * View Students page.
 *
 * Data source: the shared student state (useStudents), which is loaded from
 * the backend. Typing in the search box asks the backend for matching records
 * (GET /api/students/search by name and by roll number). The department and
 * semester filters and pagination are then applied to those results.
 *
 * Loading, error, "no students yet", "searching", "search failed" and
 * "no matching students" states are all handled.
 */
function ViewStudents() {
  const { students, loading, error, refreshStudents, searchStudents } = useStudents();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [searchState, setSearchState] = useState(INITIAL_SEARCH_STATE);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [studentToDelete, setStudentToDelete] = useState(null);
  const [notice, setNotice] = useState(null);

  const searchTerm = filters.search.trim();

  // Backend search: wait until typing pauses, then ask the API for students
  // whose name or roll number matches the term.
  useEffect(() => {
    if (!searchTerm) return undefined;

    let ignore = false;

    const timer = setTimeout(async () => {
      if (ignore) return;
      setSearchState((previous) => ({ ...previous, loading: true, error: null }));

      try {
        const matches = await searchStudents(searchTerm);
        if (!ignore) {
          setSearchState({ term: searchTerm, results: matches, loading: false, error: null });
        }
      } catch (requestError) {
        if (!ignore) {
          setSearchState({
            term: searchTerm,
            results: [],
            loading: false,
            error: getApiError(requestError).message,
          });
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [searchTerm, searchAttempt, searchStudents]);

  const searchActive = searchTerm.length > 0;
  const searchSettled = searchState.term === searchTerm;
  const searchPending = searchActive && (!searchSettled || searchState.loading);
  const searchError = searchActive && searchSettled ? searchState.error : null;

  // When a search is active the matching rows come from the API; otherwise
  // all loaded students are used.
  const sourceStudents = useMemo(() => {
    if (!searchActive) return students;
    return searchSettled && !searchState.error ? searchState.results : [];
  }, [searchActive, searchSettled, searchState.results, searchState.error, students]);

  const departmentOptions = useMemo(() => {
    const fromStudents = students.map((student) => student.department).filter(Boolean);
    return [...new Set([...DEPARTMENTS, ...fromStudents])].sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredStudents = useMemo(() => {
    return sourceStudents.filter((student) => {
      const matchesDepartment = !filters.department || student.department === filters.department;
      const matchesSemester = !filters.semester || String(student.semester) === filters.semester;
      return matchesDepartment && matchesSemester;
    });
  }, [sourceStudents, filters.department, filters.semester]);

  const { page, totalPages, pageItems, totalItems, startIndex, endIndex, goToPage, resetPage } =
    usePagination(filteredStudents, STUDENTS_PER_PAGE);

  const hasSecondaryFilters = Boolean(filters.department || filters.semester);
  const hasActiveFilters = Boolean(searchTerm || hasSecondaryFilters);

  const handleFilterChange = (name, value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    resetPage();
  };

  const handleClearFilters = () => {
    setFilters(INITIAL_FILTERS);
    resetPage();
  };

  const handleRetrySearch = () => setSearchAttempt((previous) => previous + 1);

  const handleConfirmDelete = () => {
    if (!studentToDelete) return;

    setNotice({
      variant: 'info',
      message: `Deleting ${studentToDelete.studentName} (${studentToDelete.rollNumber}) is not connected yet — the DELETE /api/students/:id request will be wired up in the next step. No record was deleted.`,
    });
    setStudentToDelete(null);
  };

  const addStudentButton = (
    <Button as={Link} to="/students/add" variant="primary" className="btn-icon-text">
      <i className="bi bi-person-plus-fill" aria-hidden="true" />
      Add Student
    </Button>
  );

  const clearFiltersButton = (
    <Button
      type="button"
      variant="outline-primary"
      onClick={handleClearFilters}
      className="btn-icon-text"
    >
      <i className="bi bi-x-circle" aria-hidden="true" />
      Clear filters
    </Button>
  );

  let resultSummary = null;

  if (searchPending) {
    resultSummary = (
      <>
        Searching for <strong>&ldquo;{searchTerm}&rdquo;</strong>&hellip;
      </>
    );
  } else if (searchError) {
    resultSummary = <>Search could not be completed</>;
  } else if (searchActive) {
    resultSummary = (
      <>
        Found <strong>{totalItems}</strong> {totalItems === 1 ? 'student' : 'students'} matching{' '}
        <strong>&ldquo;{searchTerm}&rdquo;</strong>
        {hasSecondaryFilters ? ' (department/semester filters applied)' : ''}
      </>
    );
  } else {
    resultSummary = (
      <>
        Showing <strong>{totalItems}</strong> of <strong>{students.length}</strong>{' '}
        {students.length === 1 ? 'student' : 'students'}
        {hasActiveFilters ? ' (filters applied)' : ''}
      </>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="View Students"
        subtitle="Search, filter and manage all student records."
        actions={addStudentButton}
      />

      <NoticeAlert notice={notice} onClose={() => setNotice(null)} className="page-alert" />

      {loading && <LoadingState label="Loading students from the database..." />}

      {!loading && error && (
        <ErrorState title="Unable to load students" message={error} onRetry={refreshStudents} />
      )}

      {!loading && !error && (
        <SectionCard bodyClassName="p-0" className="students-card">
          {students.length > 0 && (
            <div className="students-toolbar">
              <StudentFilters
                filters={filters}
                departments={departmentOptions}
                hasActiveFilters={hasActiveFilters}
                searching={searchPending}
                onChange={handleFilterChange}
                onClear={handleClearFilters}
              />
              <p className="result-summary mb-0" aria-live="polite">
                {resultSummary}
              </p>
            </div>
          )}

          {students.length === 0 && (
            <EmptyState
              icon="bi-people"
              title="No students yet"
              description="The database has no student records. Start by registering your first student."
              action={addStudentButton}
            />
          )}

          {students.length > 0 && searchError && (
            <ErrorState title="Search failed" message={searchError} onRetry={handleRetrySearch} />
          )}

          {students.length > 0 && !searchError && searchPending && (
            <LoadingState label={`Searching for "${searchTerm}"...`} />
          )}

          {students.length > 0 && !searchError && !searchPending && filteredStudents.length === 0 && (
            <EmptyState
              icon="bi-search"
              title="No matching students"
              description={
                searchActive
                  ? `No student matches "${searchTerm}"${
                      hasSecondaryFilters ? ' with the selected department/semester filters' : ''
                    }. Check the spelling or try a different name or roll number.`
                  : 'No student matches the selected department and semester filters. Try different filters or clear them.'
              }
              action={clearFiltersButton}
            />
          )}

          {students.length > 0 && !searchError && !searchPending && filteredStudents.length > 0 && (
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
