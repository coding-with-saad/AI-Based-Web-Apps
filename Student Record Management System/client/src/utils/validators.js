import { EMPTY_STUDENT_FORM } from './constants.js';

// These rules mirror the backend Mongoose schema so the form catches problems
// early, while the server still performs its own validation.

const ROLL_NUMBER_REGEX = /^[A-Za-z0-9-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTACT_NUMBER_REGEX = /^\+?[0-9\s()-]{7,20}$/;

/**
 * Validate a single field. Returns an error message, or an empty string when
 * the value is valid.
 */
export function validateField(name, value) {
  const text = value === null || value === undefined ? '' : String(value).trim();

  switch (name) {
    case 'studentName':
      if (!text) return 'Student name is required.';
      if (text.length < 2) return 'Student name must be at least 2 characters.';
      if (text.length > 100) return 'Student name cannot exceed 100 characters.';
      return '';

    case 'rollNumber':
      if (!text) return 'Roll number is required.';
      if (text.length < 3) return 'Roll number must be at least 3 characters.';
      if (text.length > 30) return 'Roll number cannot exceed 30 characters.';
      if (!ROLL_NUMBER_REGEX.test(text)) {
        return 'Use only letters, numbers and hyphens (for example FA22-BCS-001).';
      }
      return '';

    case 'email':
      if (!text) return 'Email address is required.';
      if (text.length > 254) return 'Email address cannot exceed 254 characters.';
      if (!EMAIL_REGEX.test(text)) return 'Enter a valid email address (for example name@example.com).';
      return '';

    case 'department':
      if (!text) return 'Department is required.';
      if (text.length < 2) return 'Department must be at least 2 characters.';
      if (text.length > 100) return 'Department cannot exceed 100 characters.';
      return '';

    case 'semester': {
      if (text === '') return 'Semester is required.';
      const semester = Number(text);
      if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
        return 'Select a semester between 1 and 8.';
      }
      return '';
    }

    case 'section':
      if (!text) return 'Section is required.';
      if (text.length > 10) return 'Section cannot exceed 10 characters.';
      return '';

    case 'contactNumber': {
      if (!text) return 'Contact number is required.';
      if (!CONTACT_NUMBER_REGEX.test(text)) {
        return 'Enter a valid contact number (7–20 digits, optional leading +).';
      }
      return '';
    }

    case 'address':
      if (!text) return 'Address is required.';
      if (text.length < 3) return 'Address must be at least 3 characters.';
      if (text.length > 300) return 'Address cannot exceed 300 characters.';
      return '';

    default:
      return '';
  }
}

/**
 * Validate all eight student fields.
 * Returns an object like { email: 'Enter a valid email address...' }.
 * An empty object means the form is valid.
 */
export function validateStudentForm(values) {
  const errors = {};

  for (const field of Object.keys(EMPTY_STUDENT_FORM)) {
    const message = validateField(field, values[field]);
    if (message) errors[field] = message;
  }

  return errors;
}

/**
 * Convert form values into the format expected by the backend before they are
 * sent (trimmed strings, uppercase roll number/section, numeric semester).
 */
export function normalizeStudentValues(values) {
  return {
    studentName: String(values.studentName ?? '').trim(),
    rollNumber: String(values.rollNumber ?? '').trim().toUpperCase(),
    email: String(values.email ?? '').trim().toLowerCase(),
    department: String(values.department ?? '').trim(),
    semester: Number(values.semester),
    section: String(values.section ?? '').trim().toUpperCase(),
    contactNumber: String(values.contactNumber ?? '').trim(),
    address: String(values.address ?? '').trim(),
  };
}

/**
 * Convert a student record received from the API into controlled form values.
 * Select inputs work with strings, so semester becomes a string here.
 */
export function studentToFormValues(student) {
  return {
    studentName: student.studentName ?? '',
    rollNumber: student.rollNumber ?? '',
    email: student.email ?? '',
    department: student.department ?? '',
    semester:
      student.semester !== undefined && student.semester !== null ? String(student.semester) : '',
    section: student.section ?? '',
    contactNumber: student.contactNumber ?? '',
    address: student.address ?? '',
  };
}
