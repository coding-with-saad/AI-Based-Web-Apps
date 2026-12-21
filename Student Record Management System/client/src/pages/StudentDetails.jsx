import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import EmptyState from '../components/EmptyState.jsx';

function StudentDetails() {
  return (
    <div className="page">
      <PageHeader
        title="Student Details"
        subtitle="Full information for a single student record."
        backTo="/students"
        backLabel="Back to View Students"
      />
      <SectionCard title="Student Information" icon="bi-person-badge">
        <EmptyState
          icon="bi-person-badge"
          title="Details view coming next"
          description="The complete student details view with all eight student fields will be added in the next checkpoint."
        />
      </SectionCard>
    </div>
  );
}

export default StudentDetails;
