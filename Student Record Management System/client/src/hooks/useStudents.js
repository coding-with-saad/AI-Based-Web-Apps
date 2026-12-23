import { useContext } from 'react';
import { StudentsContext } from '../context/studentsContext.js';

/**
 * Custom hook that gives components access to the shared student state
 * (students, loading, error) and the CRUD actions
 * (refreshStudents, addStudent, updateStudent, deleteStudent, searchStudents).
 */
export function useStudents() {
  const context = useContext(StudentsContext);

  if (!context) {
    throw new Error('useStudents must be used inside a <StudentsProvider>');
  }

  return context;
}
