import { Card } from 'react-bootstrap';

/**
 * Compact summary card used on the dashboard (total students, departments...).
 */
function StatCard({ label, value, icon, hint, tone = 'primary' }) {
  return (
    <Card className="stat-card border-0 h-100">
      <Card.Body className="d-flex align-items-center gap-3">
        <span className={`stat-icon stat-icon-${tone}`} aria-hidden="true">
          <i className={`bi ${icon}`} />
        </span>

        <div className="min-w-0">
          <p className="stat-label mb-1">{label}</p>
          <p className="stat-value mb-0">{value}</p>
          {hint && <p className="stat-hint mb-0">{hint}</p>}
        </div>
      </Card.Body>
    </Card>
  );
}

export default StatCard;
