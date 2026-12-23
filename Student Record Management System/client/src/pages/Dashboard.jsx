import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button, Col, ProgressBar, Row } from 'react-bootstrap';
import { useStudents } from '../hooks/useStudents.js';
import PageHeader from '../components/PageHeader.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StatCard from '../components/StatCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { SEMESTERS } from '../utils/constants.js';
import { getInitials } from '../utils/formatters.js';

/**
 * Dashboard page.
 *
 * Every number on this page is calculated from the shared student state
 * (useStudents), which is loaded from MongoDB through the backend API. Nothing
 * is hardcoded: when the store is empty the empty states are shown, and after
 * every add, update or delete the same calculations produce the updated
 * statistics.
 */
function Dashboard() {
  const { students, loading, error, refreshStudents } = useStudents();

  const summary = useMemo(() => {
    const departmentCounts = new Map();
    const semesterCounts = new Map();

    for (const student of students) {
      departmentCounts.set(student.department, (departmentCounts.get(student.department) || 0) + 1);
      semesterCounts.set(student.semester, (semesterCounts.get(student.semester) || 0) + 1);
    }

    const total = students.length;

    const departments = [...departmentCounts.entries()]
      .map(([name, count]) => ({
        name,
        count,
        percentage: total ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const semesters = [...semesterCounts.entries()]
      .map(([semester, count]) => ({ semester: Number(semester), count }))
      .sort((a, b) => a.semester - b.semester);

    const recentStudents = [...students]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 5);

    return { total, departments, semesters, recentStudents };
  }, [students]);

  const headerActions = (
    <>
      <Button as={Link} to="/students/add" variant="primary" className="btn-icon-text">
        <i className="bi bi-person-plus-fill" aria-hidden="true" />
        Add Student
      </Button>
      <Button as={Link} to="/students" variant="outline-primary" className="btn-icon-text">
        <i className="bi bi-people" aria-hidden="true" />
        View Students
      </Button>
    </>
  );

  return (
    <div className="page">
      <PageHeader
        title="Dashboard"
        subtitle="Overview of student records, departments and semesters."
        actions={headerActions}
      />

      {loading && <LoadingState label="Loading dashboard..." />}

      {!loading && error && (
        <ErrorState title="Dashboard unavailable" message={error} onRetry={refreshStudents} />
      )}

      {!loading && !error && (
        <>
          <Row className="g-3 g-xl-4 mb-4">
            <Col sm={6} xl={4}>
              <StatCard
                icon="bi-people-fill"
                tone="primary"
                label="Total Students"
                value={summary.total}
                hint={summary.total > 0 ? 'Registered student records' : 'No records yet'}
              />
            </Col>
            <Col sm={6} xl={4}>
              <StatCard
                icon="bi-building"
                tone="info"
                label="Departments"
                value={summary.departments.length}
                hint={summary.departments.length > 0 ? 'Departments with students' : 'No department data yet'}
              />
            </Col>
            <Col sm={6} xl={4}>
              <StatCard
                icon="bi-mortarboard"
                tone="accent"
                label="Semesters"
                value={summary.semesters.length}
                hint={summary.semesters.length > 0 ? 'Semesters with students' : 'No semester data yet'}
              />
            </Col>
          </Row>

          <Row className="g-3 g-xl-4 mb-4">
            <Col xl={7}>
              <SectionCard
                title="Recent Student Records"
                icon="bi-clock-history"
                subtitle="The five most recently registered students."
                bodyClassName="p-0"
                actions={
                  summary.recentStudents.length > 0 ? (
                    <Link to="/students" className="section-link">
                      View all
                      <i className="bi bi-arrow-right" aria-hidden="true" />
                    </Link>
                  ) : null
                }
              >
                {summary.recentStudents.length === 0 ? (
                  <EmptyState
                    icon="bi-people"
                    title="No student records yet"
                    description="Recently added students will appear here. Add your first student to get started."
                    action={
                      <Button as={Link} to="/students/add" variant="primary" size="sm" className="btn-icon-text">
                        <i className="bi bi-person-plus-fill" aria-hidden="true" />
                        Add Student
                      </Button>
                    }
                  />
                ) : (
                  <div className="table-wrap">
                    <table className="table app-table align-middle">
                      <thead>
                        <tr>
                          <th scope="col">Student</th>
                          <th scope="col">Roll Number</th>
                          <th scope="col">Department</th>
                          <th scope="col">Semester</th>
                          <th scope="col" className="text-end">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.recentStudents.map((student) => (
                          <tr key={student._id}>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <span className="avatar avatar-sm" aria-hidden="true">
                                  {getInitials(student.studentName)}
                                </span>
                                <span className="fw-semibold">{student.studentName}</span>
                              </div>
                            </td>
                            <td>
                              <span className="roll-chip">{student.rollNumber}</span>
                            </td>
                            <td>{student.department}</td>
                            <td>Semester {student.semester}</td>
                            <td className="text-end">
                              <Link
                                to={`/students/${student._id}`}
                                className="btn btn-sm btn-outline-primary"
                                aria-label={`View details of ${student.studentName}`}
                              >
                                View
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </Col>

            <Col xl={5}>
              <SectionCard
                title="Department Overview"
                icon="bi-building"
                subtitle="Student distribution across departments."
              >
                {summary.departments.length === 0 ? (
                  <EmptyState
                    compact
                    icon="bi-building"
                    title="No department data yet"
                    description="Department-wise student counts will appear here once records are available."
                  />
                ) : (
                  <ul className="list-unstyled overview-list mb-0">
                    {summary.departments.map((item) => (
                      <li key={item.name} className="overview-item">
                        <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                          <span className="overview-label text-truncate">{item.name}</span>
                          <span className="overview-count">
                            {item.count} {item.count === 1 ? 'student' : 'students'}
                            <span className="overview-percent ms-2">{item.percentage}%</span>
                          </span>
                        </div>
                        <ProgressBar
                          now={item.percentage}
                          className="overview-progress"
                          aria-label={`${item.name}: ${item.count} students (${item.percentage}%)`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>
            </Col>
          </Row>

          <SectionCard
            title="Semester Overview"
            icon="bi-mortarboard"
            subtitle="Number of students in each semester."
          >
            {summary.semesters.length === 0 ? (
              <EmptyState
                compact
                icon="bi-bar-chart"
                title="No semester data yet"
                description="Semester-wise student counts will appear here once records are available."
              />
            ) : (
              <div className="semester-grid">
                {SEMESTERS.map((semester) => {
                  const count = summary.semesters.find((item) => item.semester === semester)?.count ?? 0;

                  return (
                    <div
                      key={semester}
                      className={`semester-tile ${count > 0 ? 'has-students' : ''}`}
                    >
                      <span className="semester-tile-label">Semester {semester}</span>
                      <span className="semester-tile-value">{count}</span>
                      <span className="semester-tile-caption">
                        {count === 1 ? 'student' : 'students'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}

export default Dashboard;
