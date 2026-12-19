import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Ellipsis, Plus } from 'lucide-react';
import { NAV_GROUPS, isActivePath } from './nav';
import { useAttentionCount } from './hooks';

const TAB_PATHS = ['/', '/schedule', '/reservations'];
const tabs = NAV_GROUPS.flatMap((g) => g.items).filter((i) => TAB_PATHS.includes(i.to));

// True while a text box has focus. The phone keyboard covers the bottom of the screen, so the tab bar steps aside
// instead of riding above the keyboard.
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isField = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'file'].includes(el.type)));
    const onIn = (e) => isField(e.target) && setTyping(true);
    const onOut = () => setTyping(false);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  return typing;
}

const tabClass = 'relative flex min-h-16 flex-col items-center justify-center gap-1 text-[12px] font-semibold leading-none';

// One of the three plain tabs. Defined out here, not inside TabBar, so React keeps the same component between renders
// instead of remounting every tab each time the bar re-renders.
function Tab({ item }) {
  return (
    <NavLink to={item.to} end={item.end} className={({ isActive }) => `${tabClass} ${isActive ? 'text-brand-700' : 'text-slate-500'}`}>
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden="true" className="absolute left-1/2 top-0 h-1 w-8 -translate-x-1/2 rounded-b bg-brand-600" />}
          <item.icon size={22} strokeWidth={isActive ? 2.25 : 1.75} />
          {item.short}
        </>
      )}
    </NavLink>
  );
}

// Phones: five fixed spots. Home, Schedule, a raised "New" button, Bookings, and More for everything else.
export default function TabBar({ onOpenMore, moreRef, moreOpen }) {
  const typing = useTyping();
  const { pathname } = useLocation();
  const inMore = !tabs.some((t) => isActivePath(t, pathname));
  const attention = useAttentionCount();
  const [home, schedule, bookings] = tabs;

  return (
    <nav
      aria-label="Main"
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(14_26_61/0.06)] md:hidden ${typing ? 'hidden' : ''}`}
    >
      <ul className="grid grid-cols-5 items-end">
        <li><Tab item={home} /></li>
        <li><Tab item={schedule} /></li>
        <li>
          <Link to="/schedule?book=1" aria-label="New reservation" className="flex min-h-16 flex-col items-center justify-end gap-1 pb-2 text-[12px] font-semibold leading-none text-navy-900">
            <span aria-hidden="true" className="-mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-900 text-lime-400 shadow-lift ring-4 ring-white">
              <Plus size={28} strokeWidth={2.25} />
            </span>
            New
          </Link>
        </li>
        <li><Tab item={bookings} /></li>
        <li>
          <button
            ref={moreRef}
            type="button"
            onClick={onOpenMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={`${tabClass} w-full ${inMore ? 'text-brand-700' : 'text-slate-500'}`}
          >
            {inMore && <span aria-hidden="true" className="absolute left-1/2 top-0 h-1 w-8 -translate-x-1/2 rounded-b bg-brand-600" />}
            <span className="relative">
              <Ellipsis size={22} strokeWidth={inMore ? 2.25 : 1.75} />
              {attention > 0 && <span aria-hidden="true" className="absolute -right-2 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" />}
            </span>
            More
            {attention > 0 && <span className="sr-only">, {attention} unpaid bookings and refunds waiting in Reports</span>}
          </button>
        </li>
      </ul>
    </nav>
  );
}
