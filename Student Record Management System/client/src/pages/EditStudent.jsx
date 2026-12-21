import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import EmptyState from '../components/EmptyState.jsx';

function EditStudent() {
  return (
    <div className="page">
      <PageHeader
        title="Update Student"
        subtitle="Edit the selected student's information."
        backTo="/students"
        backLabel="Back to View Students"
      />
      <SectionCard title="Edit Student" icon="bi-pencil-square">
        <EmptyState
          icon="bi-pencil-square"
          title="Update form coming next"
          description="The update form with pre-filled student information will be added in the next checkpoint."
        />
      </SectionCard>
    </div>
  );
}

export default EditStudent;
