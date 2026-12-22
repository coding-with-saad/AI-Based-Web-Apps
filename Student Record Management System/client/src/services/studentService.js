import api from './api.js';

/**
 * Central place for every HTTP request to the Student API defined in
 * server/routes/studentRoutes.js. Field names match the Mongoose Student schema.
 *
 * Each function returns the `data` part of the JSON response:
 * - fetchStudents / fetchStudentById / searchStudents -> student(s) from MongoDB
 * - createStudent / updateStudent / deleteStudent -> the affected student record
 *
 * Failures are Axios errors; pages turn them into friendly messages with
 * getApiError() from services/api.js.
 */
const STUDENTS_PATH = '/students';

export async function fetchStudents() {
  const response = await api.get(STUDENTS_PATH);
  return response.data.data;
}

export async function fetchStudentById(id) {
  const response = await api.get(`${STUDENTS_PATH}/${id}`);
  return response.data.data;
}

/**
 * GET /api/students/search?name=...&rollNumber=...
 * At least one parameter is required by the backend; both are matched as
 * case-insensitive partial text.
 */
export async function searchStudents({ name, rollNumber } = {}) {
  const params = {};
  if (name) params.name = name;
  if (rollNumber) params.rollNumber = rollNumber;

  const response = await api.get(`${STUDENTS_PATH}/search`, { params });
  return response.data.data;
}

export async function createStudent(student) {
  const response = await api.post(STUDENTS_PATH, student);
  return response.data.data;
}

export async function updateStudent(id, student) {
  const response = await api.put(`${STUDENTS_PATH}/${id}`, student);
  return response.data.data;
}

export async function deleteStudent(id) {
  const response = await api.delete(`${STUDENTS_PATH}/${id}`);
  return response.data.data;
}
