import axios from 'axios';

// Base URL of the Express API. It can be overridden with VITE_API_BASE_URL
// in client/.env (see client/.env.example).
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
});

// Readable names for the student fields, used to build friendly messages when
// the server reports a problem without a detailed per-field message.
const FIELD_LABELS = {
  studentName: 'Student name',
  rollNumber: 'Roll number',
  email: 'Email address',
  department: 'Department',
  semester: 'Semester',
  section: 'Section',
  contactNumber: 'Contact number',
  address: 'Address',
};

function cleanFieldMessage(field, message) {
  const text = String(message ?? '').trim();
  if (!text) return '';

  // MongoDB's duplicate key message uses the raw field name; make it readable.
  if (/^This rollNumber is already in use/i.test(text)) {
    return 'This roll number is already in use. Please use a different roll number.';
  }

  return text;
}

/**
 * Convert any error thrown by Axios / the API into a predictable shape:
 *   { status, message, fieldErrors }
 * - status is 0 when no HTTP response was received (network error / timeout)
 * - fieldErrors is an object like { rollNumber: "..." } or null
 */
export function getApiError(error) {
  if (axios.isAxiosError(error)) {
    const { response, code } = error;

    if (!response) {
      if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
        return {
          status: 0,
          message: 'The request timed out. The server took too long to respond. Please try again.',
          fieldErrors: null,
        };
      }

      return {
        status: 0,
        message: `Cannot reach the backend server. Make sure the API is running at ${BASE_URL} and try again.`,
        fieldErrors: null,
      };
    }

    const status = response.status;
    const data = response.data && typeof response.data === 'object' ? response.data : {};

    let fieldErrors = null;
    if (data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
      const entries = Object.entries(data.errors)
        .map(([field, message]) => [field, cleanFieldMessage(field, message)])
        .filter(([, message]) => Boolean(message));

      if (entries.length > 0) fieldErrors = Object.fromEntries(entries);
    }

    let message = typeof data.message === 'string' ? data.message.trim() : '';

    if (status === 409) {
      // Duplicate roll number (or another unique field) rejected by MongoDB.
      const field = fieldErrors ? Object.keys(fieldErrors)[0] : 'rollNumber';
      const label = FIELD_LABELS[field] || 'value';
      message = `A student with this ${label.toLowerCase()} already exists. ${label}s must be unique.`;
    } else if (status === 400 && fieldErrors) {
      message = 'Please fix the highlighted fields and try again.';
    } else if (!message) {
      if (status === 404) message = 'The requested record was not found.';
      else if (status === 503) message = 'The database is currently unavailable. Please try again later.';
      else if (status >= 500) message = 'The server ran into a problem. Please try again.';
      else message = `Request failed with status ${status}.`;
    }

    return { status, message, fieldErrors };
  }

  return {
    status: 0,
    message: error?.message || 'Something went wrong. Please try again.',
    fieldErrors: null,
  };
}

/**
 * True when the API rejected an id as invalid (400) or the record is missing (404).
 */
export function isStudentNotFoundError(apiError) {
  if (!apiError) return false;
  if (apiError.status === 404) return true;
  return apiError.status === 400 && /invalid id/i.test(apiError.message || '');
}

export default api;
