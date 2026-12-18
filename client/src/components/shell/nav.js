// The app's destinations, in one place. The sidebar, the tablet rail, the phone tab bar and the phone
// "More" sheet all read from this list, so a link can never be missing from one of them.
import { CalendarDays, ChartColumn, ClipboardList, LayoutDashboard, Rows2, Package, Settings, UserCog, Users } from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'Daily',
    items: [
      { to: '/', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
      { to: '/schedule', label: 'Schedule', short: 'Schedule', icon: CalendarDays, badge: 'today' },
      { to: '/reservations', label: 'Reservations', short: 'Bookings', icon: ClipboardList },
    ],
  },
  {
    label: 'Business',
    items: [
      { to: '/customers', label: 'Customers', short: 'Customers', icon: Users },
      { to: '/reports', label: 'Reports', short: 'Reports', icon: ChartColumn, badge: 'attention' },
      { to: '/addons', label: 'Add-ons', short: 'Add-ons', icon: Package, admin: true },
    ],
  },
  {
    label: 'Setup',
    items: [
      { to: '/courts', label: 'Courts', short: 'Courts', icon: Rows2, admin: true },
      { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings, admin: true },
      { to: '/users', label: 'Users', short: 'Users', icon: UserCog, admin: true },
    ],
  },
];

// The groups this person may see (staff do not get the admin-only pages).
export function visibleGroups(user) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.admin || user?.role === 'admin') })).filter((g) => g.items.length > 0);
}

export const isActivePath = (item, pathname) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));
