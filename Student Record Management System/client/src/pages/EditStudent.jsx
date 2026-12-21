import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStudents } from '../hooks/useStudents.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StudentForm from '../components/StudentForm.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import StudentNotFound from '../components/StudentNotFound.jsx';
import { studentToFormValues } from '../utils/validators.js';

/**
 * Update Student page.
 *
 * The selected student is looked up in the shared student state by the id in
 * the URL. When found, the form is pre-filled with the existing values. When
 * the id is invalid or the record is missing, a friendly "Student not found"
 * state is shown. Saving changes (PUT /api/students/:id) is wired up in Part 3.
 */
function EditStudent() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { students, loading, error } = useStudents();

  const [notice, setNotice] = useState(null);

  const student = useMemo(
    () => students.find((item) => item._id === id),
    [students, id]
  );

  const handleUpdate = () => {
    setNotice({
      variant: 'info',
      message:
        'All fields are valid. Updating the record is not connected yet — the PUT /api/students/:id request will be wired up in Part 3. No changes were saved.',
    });
  };

  return (
    <div className="page">
      <PageHeader
        title="Update Student"
        subtitle={
          student
            ? `Editing the record of ${student.studentName} (${student.rollNumber}).`
            : "Edit the selected student's information."
        }
        backTo="/students"
        backLabel="Back to View Students"
      />

      {loading && <LoadingState label="Loading student information..." />}

      {!loading && error && <ErrorState title="Unable to load student" message={error} />}

      {!loading && !error && !student && <StudentNotFound id={id} />}

      {!loading && !error && student && (
        <div className="row justify-content-center">
          <div className="col-12 col-xl-10">
            <SectionCard
              title="Edit Student Information"
              icon="bi-pencil-square"
              subtitle="Change the fields you want to update, then select Update Student."
            >
              <StudentForm
                key={student._id}
                mode="edit"
                initialValues={studentToFormValues(student)}
                submitLabel="Update Student"
                onSubmit={handleUpdate}
                onCancel={() => navigate('/students')}
                notice={notice}
              />
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}

export default EditStudent;
