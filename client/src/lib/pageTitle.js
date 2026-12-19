// The browser tab's title for each screen: "Schedule · The Pickle Yard". Rendered once inside the router (see App.jsx),
// so every page gets a title without each page setting its own. Names match the sidebar (components/shell/nav.js).
import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router';

export const SITE = 'The Pickle Yard';

const TITLES = [
  ['/', 'Dashboard'],
  ['/login', 'Log in'],
  ['/schedule', 'Schedule'],
  ['/reservations', 'Reservations'],
  ['/reservations/:id', 'Reservation'],
  ['/customers', 'Customers'],
  ['/customers/:id', 'Customer'],
  ['/reports', 'Reports'],
  ['/addons', 'Add-ons'],
  ['/courts', 'Courts'],
  ['/settings', 'Settings'],
  ['/users', 'Users'],
];

// The receipt sets its own title (it becomes the PDF's file name), so this leaves that route alone.
const RECEIPT = '/reservations/:id/receipt';

export const titleFor = (pathname) => {
  const hit = TITLES.find(([pattern]) => matchPath(pattern, pathname));
  return hit ? `${hit[1]} · ${SITE}` : SITE;
};

export function PageTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (matchPath(RECEIPT, pathname)) return;
    document.title = titleFor(pathname);
  }, [pathname]);
  return null;
}
