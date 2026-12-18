import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router';
import { KeyRound, LogOut, X } from 'lucide-react';
import { visibleGroups } from './nav';
import { badgeText, useAttentionCount } from './hooks';
import { Avatar, roleLabel } from './UserMenu';

const TAB_PATHS = ['/', '/schedule', '/reservations'];

// Phone "More": the pages that do not fit in the tab bar, plus your own account. A native dialog gives us
// Esc to close, a dimmed and locked page behind it, and focus kept inside while it is open.
export default function MoreSheet({ user, onClose, onChangePassword, onLogout, returnFocusRef }) {
  const attention = useAttentionCount();
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const groups = visibleGroups(user)
    .map((g) => ({ ...g, items: g.items.filter((i) => !TAB_PATHS.includes(i.to)) }))
    .filter((g) => g.items.length > 0);

  return (
    <dialog
      ref={ref}
      aria-labelledby="more-title"
      onClose={() => {
        onClose();
        returnFocusRef?.current?.focus();
      }}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-0 text-navy-900 shadow-lift backdrop:bg-navy-950/50 md:hidden"
    >
      <div className="flex items-center justify-between px-5 pb-1 pt-4">
        <h2 id="more-title" className="text-lg font-bold">
          More
        </h2>
        <button type="button" autoFocus onClick={() => ref.current.close()} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
          <X size={22} />
        </button>
      </div>
      <div className="px-3 pb-2">
        {groups.map((g) => (
          <section key={g.label} className="mt-2" aria-label={g.label}>
            <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{g.label}</p>
            <ul>
              {g.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) => `flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-semibold ${isActive ? 'bg-brand-50 text-brand-700' : 'text-navy-900 active:bg-slate-100'}`}
                  >
                    <item.icon size={20} strokeWidth={1.75} className="text-slate-500" />
                    {item.label}
                    {item.badge === 'attention' && attention > 0 && (
                      <span className="num ml-auto rounded-full bg-[#fff1cc] px-2.5 py-0.5 text-sm font-bold text-[#5a3b00]" data-testid="reports-badge">
                        {badgeText(attention)}
                        <span className="sr-only"> unpaid bookings and refunds waiting</span>
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-1 border-t border-slate-200 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="flex items-center gap-3">
          <Avatar name={user.name} className="h-11 w-11 text-sm" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{user.name}</div>
            <div className="text-xs text-slate-500">{roleLabel(user.role)}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onChangePassword} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-semibold text-navy-900 active:bg-slate-100">
            <KeyRound size={16} aria-hidden="true" /> Change password
          </button>
          <button type="button" onClick={onLogout} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-semibold text-navy-900 active:bg-slate-100">
            <LogOut size={16} aria-hidden="true" /> Log out
          </button>
        </div>
      </div>
    </dialog>
  );
}
