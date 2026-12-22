import { Alert } from 'react-bootstrap';

const NOTICE_ICONS = {
  success: 'bi-check-circle-fill',
  danger: 'bi-exclamation-octagon-fill',
  warning: 'bi-exclamation-triangle-fill',
  info: 'bi-info-circle-fill',
};

/**
 * Alert banner for success / error / info / warning messages.
 *
 * Props:
 * - notice: { variant, message } (message can be text or JSX); nothing is
 *   rendered when notice is null.
 * - onClose: optional; when provided a dismiss button is shown.
 * - className: optional extra class, for example "page-alert" or "form-notice".
 */
function NoticeAlert({ notice, onClose, className = '' }) {
  if (!notice) return null;

  const variant = notice.variant || 'info';
  const icon = NOTICE_ICONS[variant] || NOTICE_ICONS.info;
  const classes = ['notice-alert', `notice-alert-${variant}`, className].filter(Boolean).join(' ');

  return (
    <Alert
      variant={variant}
      dismissible={Boolean(onClose)}
      onClose={onClose}
      className={classes}
    >
      <i className={`bi ${icon} alert-icon`} aria-hidden="true" />
      <span className="notice-alert-text">{notice.message}</span>
    </Alert>
  );
}

export default NoticeAlert;
