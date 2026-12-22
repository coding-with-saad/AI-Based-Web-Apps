import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStudents } from '../hooks/useStudents.js';
import { getApiError } from '../services/api.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StudentForm from '../components/StudentForm.jsx';

/**
 * Add Student page.
 *
 * The form validates the eight fields on the client, then saves the record
 * with POST /api/students (Express + MongoDB). On success the new student is
 * added to the shared list (dashboard and View Students update immediately)
 * and the form is cleared for the next entry. Server-side validation errors
 * (for example a duplicate roll number rejected by MongoDB's unique index) are
 * shown next to the matching field.
 */
function AddStudent() {
  const { addStudent } = useStudents();

  const [notice, setNotice] = useState(null);
  const [formKey, setFormKey] = useState(0);

  const handleSubmit = async (values) => {
    try {
      const created = await addStudent(values);

      setNotice({
        variant: 'success',
        message: (
          <>
            Student <strong>{created.studentName}</strong> ({created.rollNumber}) was added
            successfully and saved to the database.{' '}
            <Link to="/students" className="alert-link">
              View students
            </Link>
          </>
        ),
      });

      // Remount the form with empty values so the next student can be entered.
      setFormKey((previous) => previous + 1);
      return undefined;
    } catch (error) {
      const apiError = getApiError(error);
      setNotice({ variant: 'danger', message: apiError.message });
      return apiError.fieldErrors ? { fieldErrors: apiError.fieldErrors } : undefined;
    }
  };

  const handleReset = () => setNotice(null);

  return (
    <div className="page">
      <PageHeader
        title="Add Student"
        subtitle="Register a new student by filling in the details below."
        backTo="/students"
        backLabel="Back to View Students"
      />

      <div className="row justify-content-center">
        <div className="col-12 col-xl-10">
          <SectionCard
            title="Student Registration"
            icon="bi-person-plus"
            subtitle="Enter the student's personal and academic information."
          >
            <StudentForm
              key={formKey}
              mode="add"
              submitLabel="Add Student"
              onSubmit={handleSubmit}
              onReset={handleReset}
              notice={notice}
            />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

export default AddStudent;
