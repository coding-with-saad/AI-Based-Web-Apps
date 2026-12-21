import api from './api.js';

/**
 * Axios helpers for the backend endpoints defined in
 * server/routes/studentRoutes.js. Field names match the Mongoose Student schema.
 *
 * Part 2 scope: these functions are ready for Part 3, where the shared student
 * state and pages will call them. They are intentionally not called yet, so the
 * UI never shows fake data or fake success messages.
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
