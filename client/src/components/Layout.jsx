import { NavLink, Outlet, Navigate } from 'react-router';
import { useAuth } from '@/context/AuthContext';

const links = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/schedule', label: 'Schedule' },
  { to: '/reservations', label: 'Reservations' },
  { to: '/customers', label: 'Customers' },
  { to: '/reports', label: 'Reports' },
  { to: '/courts', label: 'Courts', admin: true },
  { to: '/addons', label: 'Add-ons', admin: true },
  { to: '/settings', label: 'Settings', admin: true },
  { to: '/users', label: 'Users', admin: true },
];

// Wraps every page that needs a login. Pass adminOnly on the route to restrict it further.
export function ProtectedRoute({ adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10 text-sm text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function Layout() {
  const { user, logout } = useAuth();
  const visible = links.filter((l) => !l.admin || user.role === 'admin');
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="px-5 py-5 text-lg font-bold text-brand-700">Pickleball Manager</div>
        <nav className="flex-1 space-y-1 px-3">
          {visible.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm font-medium ${
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{user.name}</div>
          <div className="mb-2 text-xs capitalize text-slate-500">{user.role}</div>
          <button onClick={logout} className="text-xs font-medium text-slate-600 underline hover:text-slate-900">
            Log out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
