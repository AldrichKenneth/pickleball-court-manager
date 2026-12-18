import { Link, NavLink } from 'react-router';
import { Plus } from 'lucide-react';
import { visibleGroups } from './nav';
import { badgeText, useAttentionCount, useTodayCount, useVenueStatus } from './hooks';
import UserMenu from './UserMenu';
import { hourLabel } from '@/components/ui';

const iconProps = { size: 20, strokeWidth: 1.75 };

function OpenNow() {
  const v = useVenueStatus();
  if (!v) return <div className="h-[74px]" aria-hidden="true" />;
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3" data-testid="open-now">
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${v.open ? 'bg-lime-400 shadow-[0_0_0_3px_rgb(122_207_39/0.25)]' : 'bg-[#8f9bc0]'}`} />
        {v.open ? 'Open now' : 'Closed now'}
      </div>
      <div className="mt-1 text-xs leading-5 text-[#a9b3d1]">
        {hourLabel(v.openHour)} – {hourLabel(v.closeHour)}
        <br />
        Peak {hourLabel(v.peakStartHour)} – {hourLabel(v.peakEndHour)}
      </div>
    </div>
  );
}

// Desktop (1280px and up): the full sidebar, with the three groups and their names.
export function Sidebar({ user, onChangePassword, onLogout }) {
  const groups = visibleGroups(user);
  const todayCount = useTodayCount();
  const attention = useAttentionCount();
  return (
    <aside className="on-navy hidden bg-navy-900 text-white xl:sticky xl:top-0 xl:flex xl:h-dvh xl:w-64 xl:shrink-0 xl:flex-col">
      <Link to="/" className="mx-3 mt-5 mb-4 flex items-center gap-3 rounded-xl px-2 py-1">
        <img src="/logo.png" alt="" width="44" height="44" className="h-11 w-11" />
        <span>
          <span className="block text-[17px] font-extrabold leading-tight">The Pickle Yard</span>
          <span className="block text-[13px] text-[#a9b3d1]">Court Management</span>
          <span className="sr-only">, go to the dashboard</span>
        </span>
      </Link>
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g.label} className="mt-5 first:mt-1">
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#8f9bc0]">{g.label}</p>
            <ul className="space-y-1">
              {g.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition-colors ${
                        isActive ? 'bg-navy-700 text-white' : 'text-[#c7cfe6] hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span aria-hidden="true" className="absolute -left-3 top-2 bottom-2 w-1 rounded-r bg-lime-400" />}
                        <item.icon {...iconProps} className={isActive ? 'text-lime-400' : 'text-[#8f9bc0] group-hover:text-white'} />
                        <span>{item.label}</span>
                        {item.badge === 'today' && todayCount > 0 && (
                          <span className="num ml-auto rounded-full bg-lime-400/15 px-2 py-0.5 text-xs font-bold text-lime-400">
                            {todayCount}
                            <span className="sr-only"> bookings today</span>
                          </span>
                        )}
                        {item.badge === 'attention' && attention > 0 && (
                          <span className="num ml-auto rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-bold text-amber-300" data-testid="reports-badge">
                            {badgeText(attention)}
                            <span className="sr-only"> unpaid bookings and refunds waiting</span>
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="space-y-3 border-t border-white/10 p-3">
        <OpenNow />
        <UserMenu user={user} onChangePassword={onChangePassword} onLogout={onLogout} />
      </div>
    </aside>
  );
}

// Tablets (768 to 1279px): a narrow rail. Every item keeps its text label, because icons alone are guesswork.
export function Rail({ user, onChangePassword, onLogout }) {
  const groups = visibleGroups(user);
  const todayCount = useTodayCount();
  const attention = useAttentionCount();
  return (
    <aside className="on-navy hidden w-[88px] shrink-0 flex-col items-center bg-navy-900 text-white md:sticky md:top-0 md:flex md:h-dvh xl:hidden">
      <Link to="/" className="mt-4 mb-2 rounded-xl p-1 [@media(max-height:32rem)]:hidden" aria-label="The Pickle Yard, go to the dashboard">
        <img src="/logo.png" alt="" width="48" height="48" className="h-12 w-12" />
      </Link>
      <Link
        to="/schedule?book=1"
        className="mb-1 mt-2 flex w-[72px] flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold text-lime-400 hover:bg-white/5"
        aria-label="New reservation"
      >
        <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-lime-400 text-navy-900">
          <Plus size={22} strokeWidth={2.25} />
        </span>
        <span className="[@media(max-height:32rem)]:sr-only">New</span>
      </Link>
      <nav aria-label="Main" className="min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden px-2.5">
        {groups.map((g, gi) => (
          <ul key={g.label} className={`space-y-0.5 ${gi > 0 ? 'mt-2 border-t border-white/10 pt-2' : ''}`} aria-label={g.label}>
            {g.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `relative flex min-h-[3.75rem] flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-[11px] font-semibold leading-none tracking-normal [@media(max-height:46rem)]:min-h-14 [@media(max-height:46rem)]:py-1.5 ${
                      isActive ? 'bg-navy-700 text-white' : 'text-[#c7cfe6] hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span aria-hidden="true" className="absolute -left-2.5 top-3 bottom-3 w-1 rounded-r bg-lime-400" />}
                      <span className="relative">
                        <item.icon {...iconProps} className={isActive ? 'text-lime-400' : 'text-[#8f9bc0]'} />
                        {item.badge === 'today' && todayCount > 0 && (
                          <span className="num absolute -right-3 -top-2 min-w-[18px] rounded-full bg-lime-400 px-1 text-center text-[11px] font-bold leading-[18px] text-navy-900">
                            {todayCount}
                            <span className="sr-only"> bookings today</span>
                          </span>
                        )}
                        {item.badge === 'attention' && attention > 0 && (
                          <span className="num absolute -right-3.5 -top-2 min-w-[18px] rounded-full bg-amber-400 px-1 text-center text-[11px] font-bold leading-[18px] text-navy-900" data-testid="reports-badge">
                            {badgeText(attention)}
                            <span className="sr-only"> unpaid bookings and refunds waiting</span>
                          </span>
                        )}
                      </span>
                      <span className="max-w-full whitespace-nowrap">{item.short}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        ))}
      </nav>
      <div className="w-full border-t border-white/10 p-2 pb-3">
        <UserMenu user={user} onChangePassword={onChangePassword} onLogout={onLogout} variant="compact" />
      </div>
    </aside>
  );
}
