import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import EmptyState from '../components/EmptyState.jsx';

function ViewStudents() {
  return (
    <div className="page">
      <PageHeader
        title="View Students"
        subtitle="Search, filter and manage all student records."
      />
      <SectionCard title="All Students" icon="bi-people">
        <EmptyState
          icon="bi-table"
          title="Student table coming next"
          description="The searchable, filterable and paginated student table with actions will be added in the next checkpoint."
        />
      </SectionCard>
    </div>
  );
}

export default ViewStudents;
