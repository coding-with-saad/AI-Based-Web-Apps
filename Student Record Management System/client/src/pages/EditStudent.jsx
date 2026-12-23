import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStudents } from '../hooks/useStudents.js';
import { getApiError, isStudentNotFoundError } from '../services/api.js';
import { fetchStudentById } from '../services/studentService.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StudentForm from '../components/StudentForm.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import StudentNotFound from '../components/StudentNotFound.jsx';
import { studentToFormValues } from '../utils/validators.js';

/**
 * Edit form for one student. Kept separate so that a successful save can
 * remount the form with the values returned by the server (for example the
 * upper-cased roll number) while showing the success alert.
 */
function EditStudentForm({ student, onCancel }) {
  const { updateStudent } = useStudents();

  const [record, setRecord] = useState(student);
  const [formVersion, setFormVersion] = useState(0);
  const [notice, setNotice] = useState(null);

  const handleSubmit = async (values) => {
    try {
      const updated = await updateStudent(student._id, values);

      // Show the saved values from the server in the form.
      setRecord(updated);
      setFormVersion((previous) => previous + 1);
      setNotice({
        variant: 'success',
        message: (
          <>
            Student <strong>{updated.studentName}</strong> ({updated.rollNumber}) was updated
            successfully.{' '}
            <Link to={`/students/${updated._id}`} className="alert-link">
              View details
            </Link>
            {' · '}
            <Link to="/students" className="alert-link">
              View students
            </Link>
          </>
        ),
      });
      return undefined;
    } catch (error) {
      const apiError = getApiError(error);
      setNotice({ variant: 'danger', message: apiError.message });
      return apiError.fieldErrors ? { fieldErrors: apiError.fieldErrors } : undefined;
    }
  };

  return (
    <StudentForm
      key={`${record._id}-${formVersion}`}
      mode="edit"
      initialValues={studentToFormValues(record)}
      submitLabel="Update Student"
      onSubmit={handleSubmit}
      onCancel={onCancel}
      notice={notice}
    />
  );
}

/**
 * Update Student page.
 *
 * The student is loaded from the backend with GET /api/students/:id using the
 * id in the URL, so direct links and page refreshes also work. The form is
 * pre-filled with the real record and saving calls PUT /api/students/:id.
 * Invalid ids and missing records show a friendly "Student not found" state;
 * network/server problems show an error with a retry button.
 */
function EditStudent() {
  const { id } = useParams();
  const navigate = useNavigate();

  // `id` is stored with the result so that navigating to a different student
  // shows the loading state until that student's response arrives.
  const [loadState, setLoadState] = useState({
    id: null,
    status: 'loading',
    student: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;

    fetchStudentById(id)
      .then((student) => {
        if (!ignore) setLoadState({ id, status: 'ready', student, error: null });
      })
      .catch((error) => {
        if (ignore) return;
        const apiError = getApiError(error);
        if (isStudentNotFoundError(apiError)) {
          setLoadState({ id, status: 'notfound', student: null, error: null });
        } else {
          setLoadState({ id, status: 'error', student: null, error: apiError.message });
        }
      });

    return () => {
      ignore = true;
    };
  }, [id, attempt]);

  const current =
    loadState.id === id ? loadState : { id, status: 'loading', student: null, error: null };
  const { status, student, error } = current;

  const handleRetry = () => {
    setLoadState({ id: null, status: 'loading', student: null, error: null });
    setAttempt((previous) => previous + 1);
  };

  return (
    <div className="page">
      <PageHeader
        title="Update Student"
        subtitle={
          status === 'ready' && student
            ? `Editing the record of ${student.studentName} (${student.rollNumber}).`
            : "Edit the selected student's information."
        }
        backTo="/students"
        backLabel="Back to View Students"
      />

      {status === 'loading' && <LoadingState label="Loading student information..." />}

      {status === 'error' && (
        <ErrorState title="Unable to load student" message={error} onRetry={handleRetry} />
      )}

      {status === 'notfound' && <StudentNotFound id={id} />}

      {status === 'ready' && student && (
        <div className="row justify-content-center">
          <div className="col-12 col-xl-10">
            <SectionCard
              title="Edit Student Information"
              icon="bi-pencil-square"
              subtitle="Change the fields you want to update, then select Update Student."
            >
              <EditStudentForm
                key={student._id}
                student={student}
                onCancel={() => navigate('/students')}
              />
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}

export default EditStudent;
