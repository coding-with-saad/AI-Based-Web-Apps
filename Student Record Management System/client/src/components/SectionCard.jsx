import { Card } from 'react-bootstrap';

/**
 * White rounded card with a consistent header. Used for dashboard panels and
 * page sections so spacing and typography stay uniform.
 */
function SectionCard({ title, subtitle, icon, actions, className = '', bodyClassName = '', children }) {
  const hasHeader = Boolean(title || actions);

  return (
    <Card className={`section-card border-0 h-100 ${className}`}>
      {hasHeader && (
        <Card.Header className="section-card-header">
          <div className="d-flex justify-content-between align-items-start gap-3">
            <div>
              <h3 className="section-card-title">
                {icon && <i className={`bi ${icon} section-card-icon`} aria-hidden="true" />}
                {title}
              </h3>
              {subtitle && <p className="section-card-subtitle mb-0">{subtitle}</p>}
            </div>
            {actions && <div className="section-card-actions">{actions}</div>}
          </div>
        </Card.Header>
      )}

      <Card.Body className={bodyClassName}>{children}</Card.Body>
    </Card>
  );
}

export default SectionCard;
