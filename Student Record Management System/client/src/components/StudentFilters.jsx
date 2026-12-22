import { Button, Form } from 'react-bootstrap';
import { SEMESTERS } from '../utils/constants.js';

/**
 * Search and filter controls for the student table.
 * All inputs are controlled by the parent (ViewStudents) through `filters`.
 * `searching` shows a small spinner inside the search box while the backend
 * search request is running.
 */
function StudentFilters({ filters, departments, hasActiveFilters, searching = false, onChange, onClear }) {
  return (
    <div className="student-filters" role="search" aria-label="Search and filter students">
      <div className="filter-search">
        <label htmlFor="student-search" className="visually-hidden">
          Search by student name or roll number
        </label>
        <i className="bi bi-search filter-search-icon" aria-hidden="true" />
        <Form.Control
          id="student-search"
          type="search"
          placeholder="Search by name or roll number..."
          value={filters.search}
          onChange={(event) => onChange('search', event.target.value)}
          className="filter-search-input"
          autoComplete="off"
        />
        {searching && (
          <span className="spinner-border filter-search-spinner" role="status" aria-hidden="true" />
        )}
      </div>

      <div className="filter-select">
        <label htmlFor="filter-department" className="visually-hidden">
          Filter by department
        </label>
        <Form.Select
          id="filter-department"
          value={filters.department}
          onChange={(event) => onChange('department', event.target.value)}
        >
          <option value="">All Departments</option>
          {departments.map((department) => (
            <option key={department} value={department}>
              {department}
            </option>
          ))}
        </Form.Select>
      </div>

      <div className="filter-select">
        <label htmlFor="filter-semester" className="visually-hidden">
          Filter by semester
        </label>
        <Form.Select
          id="filter-semester"
          value={filters.semester}
          onChange={(event) => onChange('semester', event.target.value)}
        >
          <option value="">All Semesters</option>
          {SEMESTERS.map((semester) => (
            <option key={semester} value={String(semester)}>
              Semester {semester}
            </option>
          ))}
        </Form.Select>
      </div>

      {hasActiveFilters && (
        <Button
          type="button"
          variant="outline-secondary"
          onClick={onClear}
          className="btn-icon-text filter-clear-btn"
        >
          <i className="bi bi-x-circle" aria-hidden="true" />
          Clear filters
        </Button>
      )}
    </div>
  );
}

export default StudentFilters;
