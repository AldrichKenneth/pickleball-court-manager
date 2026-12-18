import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/context/AuthContext';
import { patch } from '@/api/client';
import { Button, Field, Loading, Modal, inputClass } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';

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
  if (loading) return <div className="p-10"><Loading rows={2} /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

// Change your own password (any role). Admins reset other people's on the Users page.
export function ChangePasswordModal({ onClose }) {
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, getValues, formState: { errors } } = useForm({ defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });

  const submit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setBusy(true);
    setServerError('');
    try {
      await patch('/auth/password', { currentPassword, newPassword });
      toast.success('Password changed.');
      onClose();
    } catch (err) {
      setServerError(errorText(err));
    } finally {
      setBusy(false);
    }
  });

  return (
    <Modal title="Change my password" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Current password" error={errors.currentPassword?.message}>
          <input type="password" autoComplete="current-password" className={inputClass} {...register('currentPassword', { required: 'Enter your current password.' })} />
        </Field>
        <Field label="New password" error={errors.newPassword?.message}>
          <input type="password" autoComplete="new-password" className={inputClass} {...register('newPassword', { required: 'Enter a new password.', minLength: { value: 8, message: 'Use at least 8 characters.' } })} />
        </Field>
        <Field label="Type the new password again" error={errors.confirm?.message}>
          <input type="password" autoComplete="new-password" className={inputClass} {...register('confirm', { validate: (v) => v === getValues('newPassword') || 'The two passwords do not match.' })} />
        </Field>
        {serverError && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false); // phone and tablet: the sidebar slides over the page
  const [changingPassword, setChangingPassword] = useState(false);
  const visible = links.filter((l) => !l.admin || user.role === 'admin');
  const current = visible.find((l) => (l.end ? location.pathname === l.to : location.pathname.startsWith(l.to)));

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-dvh xl:flex">
      {/* Top bar, shown below the lg breakpoint */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 xl:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="-ml-2 flex h-11 w-11 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="sidebar"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <span className="text-base font-bold text-brand-700">Pickleball Manager</span>
        {current && <span className="ml-auto truncate text-sm text-slate-500">{current.label}</span>}
      </header>

      {menuOpen && <div className="fixed inset-0 z-40 bg-slate-900/40 xl:hidden" onClick={() => setMenuOpen(false)} data-testid="menu-backdrop" />}

      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-[transform,visibility] duration-200 xl:sticky xl:top-0 xl:z-auto xl:h-dvh xl:w-56 xl:translate-x-0 xl:self-start ${
          menuOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full max-xl:invisible'
        }`}
        aria-label="Main menu"
      >
        <div className="flex items-center justify-between px-5 py-5">
          <span className="text-lg font-bold text-brand-700">Pickleball Manager</span>
          <button type="button" onClick={() => setMenuOpen(false)} className="flex h-11 w-11 items-center justify-center rounded text-slate-500 hover:bg-slate-100 xl:hidden" aria-label="Close menu">
            ✕
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {visible.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) => `block rounded-md px-3 py-2.5 text-sm font-medium xl:py-2 ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{user.name}</div>
          <div className="mb-2 text-xs capitalize text-slate-500">{user.role}</div>
          <div className="flex gap-2">
            <button onClick={() => setChangingPassword(true)} className="-ml-2 rounded px-2 py-2.5 text-xs font-medium text-slate-600 underline hover:text-slate-900">
              Change password
            </button>
            <button onClick={logout} className="rounded px-2 py-2.5 text-xs font-medium text-slate-600 underline hover:text-slate-900">
              Log out
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:p-8">
        <Outlet />
      </main>
      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </div>
  );
}
