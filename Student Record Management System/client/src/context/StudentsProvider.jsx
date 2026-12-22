import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StudentsContext } from './studentsContext.js';
import { getApiError } from '../services/api.js';
import {
  createStudent as createStudentRequest,
  fetchStudents,
  searchStudents as searchStudentsRequest,
} from '../services/studentService.js';

/** Newest records first, matching GET /api/students (createdAt descending). */
function sortByNewest(students) {
  return [...students].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeB - timeA;
  });
}

/**
 * Loads the student records from the Express API (MongoDB) and shares them with
 * every page.
 *
 * Shared state: { students, loading, error }
 * Shared actions:
 * - refreshStudents(): reload the list from GET /api/students
 * - addStudent(values): create a record with POST /api/students
 * - searchStudents(term): search by name or roll number on the backend
 *
 * There are no fake or hardcoded records: `students` only ever contains
 * documents returned by the API.
 */
export function StudentsProvider({ children }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Incremented for each list request so a slower, older response can never
  // overwrite newer data (for example after clicking "Try again").
  const requestIdRef = useRef(0);

  const loadStudents = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setLoading(true);
    setError(null);

    try {
      const data = await fetchStudents();
      if (requestId !== requestIdRef.current) return;
      setStudents(Array.isArray(data) ? sortByNewest(data) : []);
      setError(null);
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return;
      setError(getApiError(requestError).message);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  // Initial load when the app starts. `loading` already starts as true, so no
  // state is set synchronously inside the effect.
  useEffect(() => {
    let ignore = false;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    fetchStudents()
      .then((data) => {
        if (ignore || requestId !== requestIdRef.current) return;
        setStudents(Array.isArray(data) ? sortByNewest(data) : []);
        setError(null);
      })
      .catch((requestError) => {
        if (ignore || requestId !== requestIdRef.current) return;
        setError(getApiError(requestError).message);
      })
      .finally(() => {
        if (!ignore && requestId === requestIdRef.current) setLoading(false);
      });

    return () => {
      // Ignore any response that arrives after this effect is cleaned up.
      ignore = true;
      requestIdRef.current += 1;
    };
  }, []);

  const refreshStudents = useCallback(() => loadStudents(), [loadStudents]);

  /**
   * POST /api/students - saves the student in MongoDB and adds the record
   * returned by the server to the top of the list. Errors are re-thrown so the
   * form can show field-level messages (for example a duplicate roll number).
   */
  const addStudent = useCallback(async (payload) => {
    const created = await createStudentRequest(payload);

    // Ignore any list request that started before this record existed.
    requestIdRef.current += 1;
    setStudents((previous) =>
      sortByNewest([created, ...previous.filter((item) => item._id !== created._id)])
    );
    setError(null);
    setLoading(false);

    return created;
  }, []);

  /**
   * Search students in MongoDB through GET /api/students/search. The endpoint
   * matches either a name or a roll number, so both queries run in parallel and
   * their results are merged and de-duplicated (case-insensitive partial match).
   */
  const searchStudents = useCallback(async (term) => {
    const query = String(term ?? '').trim();
    if (!query) return [];

    const [byName, byRollNumber] = await Promise.all([
      searchStudentsRequest({ name: query }),
      searchStudentsRequest({ rollNumber: query }),
    ]);

    const merged = new Map();
    for (const student of [...byName, ...byRollNumber]) {
      if (student && student._id) merged.set(student._id, student);
    }

    return [...merged.values()].sort(
      (a, b) =>
        String(a.studentName).localeCompare(String(b.studentName)) ||
        String(a.rollNumber).localeCompare(String(b.rollNumber))
    );
  }, []);

  const value = useMemo(
    () => ({ students, loading, error, refreshStudents, addStudent, searchStudents }),
    [students, loading, error, refreshStudents, addStudent, searchStudents]
  );

  return <StudentsContext.Provider value={value}>{children}</StudentsContext.Provider>;
}
