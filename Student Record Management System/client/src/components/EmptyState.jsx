/**
 * Friendly placeholder shown when there are no records to display.
 * "action" can be any React node, typically a button or link.
 */
function EmptyState({ icon = 'bi-inbox', title, description, action, compact = false }) {
  return (
    <div className={`empty-state ${compact ? 'empty-state-compact' : ''}`}>
      <span className="empty-state-icon" aria-hidden="true">
        <i className={`bi ${icon}`} />
      </span>
      <h3 className="empty-state-title">{title}</h3>
      {description && <p className="empty-state-text">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export default EmptyState;
