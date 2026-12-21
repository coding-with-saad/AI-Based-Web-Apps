import { Link } from 'react-router-dom';

/**
 * Consistent page heading with an optional back link, subtitle and action buttons.
 */
function PageHeader({ title, subtitle, backTo, backLabel = 'Back', actions }) {
  return (
    <div className="page-header">
      {backTo && (
        <Link to={backTo} className="page-back-link">
          <i className="bi bi-arrow-left" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      )}

      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3">
        <div>
          <h2 className="page-title">{title}</h2>
          {subtitle && <p className="page-subtitle mb-0">{subtitle}</p>}
        </div>

        {actions && <div className="page-actions d-flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export default PageHeader;
