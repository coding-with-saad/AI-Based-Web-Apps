import { useMemo, useState } from 'react';
import { StudentsContext } from './studentsContext.js';

/**
 * Holds the student records used by every page (dashboard, table, details, forms).
 *
 * Part 2 scope: the UI is complete, but the backend API is intentionally not
 * connected yet. The store therefore starts EMPTY - no fake records are used.
 * In Part 3 this provider will load real records from the Express API
 * (GET /api/students) and expose the CRUD actions.
 */
export function StudentsProvider({ children }) {
  const [students] = useState([]);

  // Loading and error states are already part of the shared state shape so the
  // pages handle all three states today. They stay neutral until Part 3 wires
  // the API requests.
  const loading = false;
  const error = null;

  const value = useMemo(
    () => ({ students, loading, error }),
    [students, loading, error]
  );

  return <StudentsContext.Provider value={value}>{children}</StudentsContext.Provider>;
}
