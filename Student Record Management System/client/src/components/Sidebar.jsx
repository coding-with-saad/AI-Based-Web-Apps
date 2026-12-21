import { Link, useLocation } from 'react-router-dom';

const NAV_ITEMS = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: 'bi-grid-1x2-fill',
    isActive: (pathname) => pathname === '/dashboard',
  },
  {
    to: '/students/add',
    label: 'Add Student',
    icon: 'bi-person-plus-fill',
    isActive: (pathname) => pathname === '/students/add',
  },
  {
    to: '/students',
    label: 'View Students',
    icon: 'bi-people-fill',
    isActive: (pathname) => pathname !== '/students/add' && pathname.startsWith('/students'),
  },
];

/**
 * Application sidebar navigation.
 * On large screens it is always visible; on smaller screens it slides in as
 * an off-canvas panel controlled by the parent layout.
 */
function Sidebar({ open, onClose }) {
  const { pathname } = useLocation();
  const currentPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  return (
    <aside
      id="app-sidebar"
      className={`app-sidebar ${open ? 'is-open' : ''}`}
      aria-label="Main navigation"
    >
      <div className="sidebar-brand-row">
        <Link to="/dashboard" className="sidebar-brand" onClick={onClose}>
          <span className="sidebar-brand-mark" aria-hidden="true">
            <i className="bi bi-mortarboard-fill" />
          </span>
          <span className="sidebar-brand-text">
            <span className="sidebar-brand-title">Student Records</span>
            <span className="sidebar-brand-subtitle">Admin Portal</span>
          </span>
        </Link>

        <button
          type="button"
          className="sidebar-close-btn d-lg-none"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <p className="sidebar-section-label">Menu</p>

      <nav className="sidebar-nav">
        <ul className="nav flex-column gap-1">
          {NAV_ITEMS.map((item) => {
            const active = item.isActive(currentPath);

            return (
              <li className="nav-item" key={item.to}>
                <Link
                  to={item.to}
                  className={`sidebar-link ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={onClose}
                >
                  <i className={`bi ${item.icon} sidebar-link-icon`} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="sidebar-footer">
        <p className="mb-1 fw-semibold text-white">Web Technology Lab</p>
        <p className="mb-0">Assignment 2 &middot; Part 2</p>
      </div>
    </aside>
  );
}

export default Sidebar;
