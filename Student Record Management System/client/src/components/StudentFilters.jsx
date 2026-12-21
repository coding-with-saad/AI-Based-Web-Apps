import { Button, Form } from 'react-bootstrap';
import { SEMESTERS } from '../utils/constants.js';

/**
 * Search and filter controls for the student table.
 * All inputs are controlled by the parent (ViewStudents) through `filters`.
 */
function StudentFilters({ filters, departments, hasActiveFilters, onChange, onClear }) {
  return (
    <div className="student-filters" role="search" aria-label="Search and filter students">
      <div className="filter-search">
        <label htmlFor="student-search" className="visually-hidden">
          Search students
        </label>
        <i className="bi bi-search filter-search-icon" aria-hidden="true" />
        <Form.Control
          id="student-search"
          type="search"
          placeholder="Search by name, roll number or email..."
          value={filters.search}
          onChange={(event) => onChange('search', event.target.value)}
          className="filter-search-input"
        />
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
