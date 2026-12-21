import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import EmptyState from '../components/EmptyState.jsx';

function AddStudent() {
  return (
    <div className="page">
      <PageHeader
        title="Add Student"
        subtitle="Register a new student record."
        backTo="/students"
        backLabel="Back to View Students"
      />
      <SectionCard title="Student Registration" icon="bi-person-plus">
        <EmptyState
          icon="bi-ui-checks"
          title="Registration form coming next"
          description="The complete student registration form with validation will be added in the next checkpoint."
        />
      </SectionCard>
    </div>
  );
}

export default AddStudent;
