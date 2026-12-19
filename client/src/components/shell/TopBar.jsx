import { Link } from 'react-router';
import { Clock, Search } from 'lucide-react';
import { manilaClock, useSecondTick } from './hooks';

// The date and the time to the second. Fixed-width digits, so the box does not twitch as they change. Not a live
// region: screen readers read it when they reach it, not every second.
function DateChip() {
  const now = useSecondTick();
  return (
    <div className="hidden h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-navy-900 sm:flex" data-testid="clock">
      <Clock size={16} className="text-brand-600" aria-hidden="true" />
      <span className="num whitespace-nowrap">{manilaClock(now).labelSeconds}</span>
    </div>
  );
}

// The strip across the top of every page. Phones show the logo and the page name; tablets and desktops show search and the date.
export default function TopBar({ title, onSearch }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:h-16 md:px-6 xl:px-8">
      <Link to="/" className="shrink-0 md:hidden" aria-label="The Pickle Yard, go to the dashboard">
        <img src="/logo.png" alt="" width="36" height="36" className="h-9 w-9" />
      </Link>
      <span className="min-w-0 truncate text-base font-extrabold md:hidden">The Pickle Yard</span>

      <button
        type="button"
        onClick={onSearch}
        className="hidden h-11 w-full max-w-md items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 text-left text-sm text-slate-500 hover:border-slate-300 md:flex"
      >
        <Search size={18} aria-hidden="true" />
        <span className="truncate">Search customers, bookings…</span>
        <kbd className="ml-auto rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-xs font-semibold text-slate-500 pointer-coarse:hidden">Ctrl K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onSearch} aria-label="Search" className="flex h-11 w-11 items-center justify-center rounded-xl text-navy-900 hover:bg-slate-100 md:hidden">
          <Search size={22} />
        </button>
        <DateChip />
      </div>
    </header>
  );
}
