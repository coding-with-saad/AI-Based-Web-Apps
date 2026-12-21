const STATIC_TITLES = {
  '/dashboard': 'Dashboard',
  '/students': 'View Students',
  '/students/add': 'Add Student',
};

/**
 * Map the current URL path to the page title shown in the top navigation bar.
 */
export function getPageTitle(pathname = '/') {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (STATIC_TITLES[path]) return STATIC_TITLES[path];
  if (/^\/students\/[^/]+\/edit$/.test(path)) return 'Update Student';
  if (/^\/students\/[^/]+$/.test(path)) return 'Student Details';

  return 'Page Not Found';
}
