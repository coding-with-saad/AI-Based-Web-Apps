import { useLocation } from 'react-router-dom';
import { getPageTitle } from '../utils/pageTitles.js';
import { formatFullDate } from '../utils/formatters.js';

// Today's date is formatted once when the app loads, so rendering stays pure.
const TODAY = formatFullDate(new Date());

/**
 * Top navigation bar: application identity, current page title,
 * today's date and the admin profile block.
 */
function Topbar({ sidebarOpen, onMenuClick }) {
  const { pathname } = useLocation();
  const pageTitle = getPageTitle(pathname);

  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn d-lg-none"
          onClick={onMenuClick}
          aria-label="Open navigation"
          aria-controls="app-sidebar"
          aria-expanded={sidebarOpen}
        >
          <i className="bi bi-list" aria-hidden="true" />
        </button>

        <div className="topbar-heading">
          <span className="topbar-app-name">
            <i className="bi bi-mortarboard-fill" aria-hidden="true" />
            <span className="topbar-app-text">Student Record Management System</span>
          </span>
          <h1 className="topbar-title">{pageTitle}</h1>
        </div>
      </div>

      <div className="topbar-right">
        <div className="topbar-date d-none d-md-flex">
          <i className="bi bi-calendar3" aria-hidden="true" />
          <span>{TODAY}</span>
        </div>

        <div className="topbar-profile" aria-label="Signed in as Admin, Administrator">
          <span className="profile-avatar" aria-hidden="true">
            AD
          </span>
          <span className="profile-text d-none d-sm-flex">
            <span className="profile-name">Admin</span>
            <span className="profile-role">Administrator</span>
          </span>
        </div>
      </div>
    </header>
  );
}

export default Topbar;
