import { Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/context/AuthContext';
import { patch } from '@/api/client';
import { Button, Field, Loading, Modal, inputClass } from '@/components/ui';
import { LIMITS } from '@/lib/limits';
import { PASSWORD_TOO_LONG, isPasswordTooLong } from '@/lib/password';
import { errorText, useToast } from '@/components/Toast';
import { NAV_GROUPS, isActivePath } from '@/components/shell/nav';
import { Rail, Sidebar } from '@/components/shell/Sidebar';
import TabBar from '@/components/shell/TabBar';
import TopBar from '@/components/shell/TopBar';
import MoreSheet from '@/components/shell/MoreSheet';
import SearchDialog from '@/components/shell/SearchDialog';

// Wraps every page that needs a login. Pass adminOnly on the route to restrict it further.
// A logged-out visitor is sent to the login page, which remembers where they were going (a link they opened, or the page
// they were on when the session ended) and brings them back there. After an explicit Log out nothing is remembered.
export function ProtectedRoute({ adminOnly = false }) {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();
  if (loading) return <div className="p-10"><Loading rows={2} /></div>;
  if (!user) return <Navigate to="/login" replace state={signedOut ? undefined : { from: `${location.pathname}${location.search}${location.hash}` }} />;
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
          <input type="password" autoComplete="current-password" maxLength={LIMITS.loginPassword} className={inputClass} {...register('currentPassword', { required: 'Enter your current password.' })} />
        </Field>
        <Field label="New password" error={errors.newPassword?.message}>
          <input type="password" autoComplete="new-password" className={inputClass} {...register('newPassword', { required: 'Enter a new password.', minLength: { value: 8, message: 'Use at least 8 characters.' }, validate: (v) => !isPasswordTooLong(v) || PASSWORD_TOO_LONG })} />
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

const allItems = NAV_GROUPS.flatMap((g) => g.items);

// True when a keystroke is going into a text box, where a shortcut like Ctrl+K should be left alone.
const typingInField = (el) => el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false); // phone: the "More" sheet
  const [searching, setSearching] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const moreRef = useRef(null);
  const title = allItems.find((i) => isActivePath(i, location.pathname))?.label ?? 'The Pickle Yard';

  useEffect(() => setMoreOpen(false), [location.pathname]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !typingInField(document.activeElement)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const menu = { user, onChangePassword: () => { setMoreOpen(false); setChangingPassword(true); }, onLogout: logout };

  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-900 focus:shadow-lift"
      >
        Skip to main content
      </a>
      <Sidebar {...menu} />
      <Rail {...menu} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={title} onSearch={() => setSearching(true)} />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] outline-none md:p-6 xl:p-8">
          {/* The sidebar and tab bar stay put while the next page's file loads. */}
          <Suspense fallback={<Loading rows={4} />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <TabBar onOpenMore={() => setMoreOpen(true)} moreRef={moreRef} moreOpen={moreOpen} />
      {moreOpen && <MoreSheet {...menu} onClose={() => setMoreOpen(false)} returnFocusRef={moreRef} />}
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </div>
  );
}
