import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/Sidebar.jsx';
import Topbar from '../components/Topbar.jsx';

/**
 * Main application shell: sidebar + top navigation + routed page content.
 * Used by every page through React Router's nested routes.
 */
function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={closeSidebar} />

      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop d-lg-none"
          onClick={closeSidebar}
          aria-label="Close navigation"
          tabIndex={-1}
        />
      )}

      <div className="app-main">
        <Topbar sidebarOpen={sidebarOpen} onMenuClick={() => setSidebarOpen(true)} />

        <main className="app-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          Student Record Management System &middot; Web Technology Lab Assignment 2
        </footer>
      </div>
    </div>
  );
}

export default DashboardLayout;
