// Shared, non-data constants for the Student Record Management System UI.
// These lists mirror the validation rules of the backend Student model.

export const DEPARTMENTS = [
  'Computer Science',
  'Software Engineering',
  'Information Technology',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Business Administration',
  'Mathematics',
];

export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

export const SECTIONS = ['A', 'B', 'C', 'D'];

export const STUDENTS_PER_PAGE = 8;

// How long the search box waits after the last keystroke before asking the
// backend for matching students.
export const SEARCH_DEBOUNCE_MS = 350;

// Empty values for the Add Student form. Field names match the backend schema.
export const EMPTY_STUDENT_FORM = {
  studentName: '',
  rollNumber: '',
  email: '',
  department: '',
  semester: '',
  section: '',
  contactNumber: '',
  address: '',
};
