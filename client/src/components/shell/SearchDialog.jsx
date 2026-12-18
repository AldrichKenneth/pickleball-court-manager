import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { get } from '@/api/client';
import { formatShort } from '@/lib/dates';
import { hourLabel } from '@/components/ui';

// Find a customer (name or number) or a reservation (code or customer name) from anywhere. Opens with Ctrl+K
// (Cmd+K on a Mac) or the search button. Follows the standard "combobox with a list of results" keyboard pattern.
export default function SearchDialog({ onClose }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  const customers = useQuery({ queryKey: ['search-customers', q], queryFn: () => get('/customers', { search: q, page: 1, limit: 5 }), enabled: q.length > 0 });
  const reservations = useQuery({ queryKey: ['search-reservations', q], queryFn: () => get('/reservations', { search: q, page: 1, limit: 5 }), enabled: q.length > 0 });

  const options = q
    ? [
        ...(customers.data?.items ?? []).map((c) => ({ id: `c-${c._id}`, group: 'Customers', title: c.fullName, note: c.contactNumber, to: `/customers/${c._id}` })),
        ...(reservations.data?.items ?? []).map((r) => ({
          id: `r-${r._id}`,
          group: 'Reservations',
          title: `${r.reservationCode} · ${r.customer?.fullName ?? ''}`,
          note: `${formatShort(r.date)}, ${hourLabel(r.startHour)}–${hourLabel(r.endHour)}${r.court?.name ? ` · ${r.court.name}` : ''}`,
          to: `/reservations/${r._id}`,
        })),
      ]
    : [];
  const loading = q && (customers.isFetching || reservations.isFetching);
  const safeActive = Math.min(active, Math.max(options.length - 1, 0));

  const go = (o) => {
    ref.current?.close();
    navigate(o.to);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setActive((safeActive + 1) % options.length);
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setActive((safeActive - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' && options[safeActive]) {
      e.preventDefault();
      go(options[safeActive]);
    }
  };

  let lastGroup = '';
  return (
    <dialog
      ref={ref}
      aria-label="Search"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className="sheet fixed inset-x-0 top-0 bottom-auto mx-auto mt-[max(0.5rem,env(safe-area-inset-top))] w-[calc(100%-1rem)] max-w-xl overflow-hidden rounded-2xl bg-white p-0 text-navy-900 shadow-lift backdrop:bg-navy-950/50 sm:mt-[10vh]"
    >
      <div className="flex items-center gap-3 border-b border-slate-200 px-4">
        <Search size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls="search-results"
          aria-autocomplete="list"
          aria-activedescendant={options[safeActive] ? `opt-${options[safeActive].id}` : undefined}
          aria-label="Search customers and reservations"
          placeholder="Search customers, bookings…"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-500"
        />
        <button type="button" onClick={() => ref.current.close()} className="flex h-9 shrink-0 items-center rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
          Esc
        </button>
      </div>
      <div className="max-h-[60dvh] overflow-y-auto overscroll-contain">
        <ul id="search-results" role="listbox" aria-label="Results" className="py-1">
          {options.map((o, i) => {
            const heading = o.group !== lastGroup ? o.group : null;
            lastGroup = o.group;
            return (
              <li key={o.id} role="presentation">
                {heading && <div className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{heading}</div>}
                <div
                  id={`opt-${o.id}`}
                  role="option"
                  aria-selected={i === safeActive}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(o)}
                  className={`mx-1.5 flex min-h-12 cursor-pointer flex-col justify-center rounded-xl px-3 py-1.5 ${i === safeActive ? 'bg-brand-50' : ''}`}
                >
                  <span className="truncate text-sm font-semibold">{o.title}</span>
                  <span className="truncate text-xs text-slate-500">{o.note}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <p role="status" className="px-4 py-4 text-sm text-slate-500">
          {!q ? 'Type a customer’s name or number, or a reservation code.' : loading && options.length === 0 ? 'Searching…' : options.length === 0 ? `No customers or reservations match “${q}”.` : ''}
        </p>
      </div>
    </dialog>
  );
}
