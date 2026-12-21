import { useState } from 'react';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StudentForm from '../components/StudentForm.jsx';

/**
 * Add Student page.
 *
 * Part 2 scope: the complete controlled form with client-side validation is
 * implemented. Saving the record through POST /api/students is intentionally
 * deferred to Part 3, so a valid submit shows an honest informational notice
 * instead of a fake success message.
 */
function AddStudent() {
  const [notice, setNotice] = useState(null);

  const handleSubmit = () => {
    setNotice({
      variant: 'info',
      message:
        'All fields are valid. Saving to the database is not connected yet — the POST /api/students request will be wired up in Part 3. No student record was saved.',
    });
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
