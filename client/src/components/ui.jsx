import { useId, useRef, useSyncExternalStore } from 'react';
// Tiny shared building blocks styled with Tailwind. You can swap these for shadcn/ui components later
// (run `npx shadcn@latest init` in this folder) without touching the pages much.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router';

// Primary and secondary buttons carry a soft shadow so they read as pressable; ghost buttons stay flat.
const buttonStyles = {
  primary:
    'bg-brand-600 text-white shadow-[0_1px_2px_rgb(14_26_61/0.16),0_4px_10px_rgb(27_128_69/0.25)] hover:bg-brand-700 hover:shadow-[0_1px_2px_rgb(14_26_61/0.16),0_6px_14px_rgb(27_128_69/0.32)] active:bg-brand-800 active:shadow-sm',
  secondary:
    'bg-white text-navy-900 ring-1 ring-inset ring-slate-300 shadow-[0_1px_2px_rgb(14_26_61/0.08),0_3px_8px_rgb(14_26_61/0.08)] hover:bg-slate-50 hover:shadow-[0_1px_2px_rgb(14_26_61/0.1),0_5px_12px_rgb(14_26_61/0.12)] active:bg-slate-100 active:shadow-sm',
  danger:
    'bg-red-700 text-white shadow-[0_1px_2px_rgb(14_26_61/0.16),0_4px_10px_rgb(185_28_28/0.25)] hover:bg-red-800 active:shadow-sm',
  ghost: 'text-navy-700 hover:bg-slate-100 active:bg-slate-200',
};
const buttonBase =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-[background-color,box-shadow] pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none';

// The classes of a button, for links that should look like one.
// size 'lg' is for the main action of a screen ("Add court", "New reservation"): the first thing the eye should find.
const sizes = { md: '', lg: 'min-h-12 px-6 text-base pointer-coarse:min-h-12' };
export const buttonClass = (variant = 'primary', extra = '', size = 'md') => `${buttonBase} ${buttonStyles[variant]} ${sizes[size]} ${extra}`;

export function Button({ variant = 'primary', size = 'md', className = '', ...props }) {
  return <button className={buttonClass(variant, className, size)} {...props} />;
}

export function Field({ label, error, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-navy-900">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-medium text-red-700">{error}</span>}
    </label>
  );
}

export const inputClass =
  'min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none placeholder:text-slate-400 pointer-coarse:min-h-11 pointer-coarse:text-base focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 disabled:bg-slate-50 disabled:text-slate-500';

// A small status pill. The words carry the meaning; the colour only backs them up.
export function Badge({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-brand-100 text-brand-800',
    amber: 'bg-[#fff1cc] text-[#5a3b00]',
    red: 'bg-[#fde8e6] text-[#8a1f19]',
    navy: 'bg-navy-900 text-white',
  };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone] ?? tones.slate}`}>{children}</span>;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children }) {
  const box = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // callers pass a fresh function every render: keep the latest without re-running the effect below

  // Keep keyboard focus inside the window while it is open, and hand it back to whatever opened it.
  useEffect(() => {
    const opener = document.activeElement;
    const first = box.current?.querySelector('input:not([type=hidden]),select,textarea') ?? box.current?.querySelector(FOCUSABLE);
    (first ?? box.current)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeRef.current();
      } else if (e.key === 'Tab' && box.current) {
        const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (items.length === 0) return;
        const [head, tail] = [items[0], items[items.length - 1]];
        if (e.shiftKey && (document.activeElement === head || document.activeElement === box.current)) {
          e.preventDefault();
          tail.focus();
        } else if (!e.shiftKey && document.activeElement === tail) {
          e.preventDefault();
          head.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, []);
  // Rendered into <body> so it can be opened from inside another form or label without nesting them.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/50 sm:items-center sm:p-4" onMouseDown={() => closeRef.current()}>
      {/* A sheet that rises from the bottom on phones (easier to reach, never taller than the screen); a centred card from tablets up. */}
      <div
        ref={box}
        tabIndex={-1}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift outline-none sm:rounded-2xl sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="mb-4 text-lg font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// The page title (large on every screen size, phones included) and its main action.
export function PageHeader({ title, action, sub }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 md:mb-7">
      <div className="min-w-0">
        <h1 className="truncate text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 md:text-[34px]">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-600">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

// Placeholder lines while a page loads. Looks like content is on its way, and is announced to screen readers.
export function Loading({ rows = 3, label = 'Loading…' }) {
  return (
    <div role="status" aria-label={label} className="space-y-3" data-testid="loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-md bg-slate-200/70" style={{ opacity: 1 - i * 0.15 }} />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

// A failed load. Network and server errors get a "Try again" button that re-runs every query that failed;
// a 400 (the person's own input, such as a date range that is too long) just shows the message.
export function ErrorState({ error }) {
  const qc = useQueryClient();
  const retryable = !error?.status || error.status >= 500;
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" data-testid="error-state">
      {retryable && <p className="font-medium">We could not load this.</p>}
      <p className={retryable ? 'mt-1' : ''}>{error?.message || 'Please check your connection and try again.'}</p>
      {retryable && (
        <button
          type="button"
          onClick={() => qc.refetchQueries({ predicate: (q) => q.state.status === 'error' })}
          className="mt-3 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
        >
          Try again
        </button>
      )}
    </div>
  );
}

// Nothing here yet. Say what is missing in one sentence and, when there is one, offer the next step.
export function EmptyState({ children, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-600">
      <div className="mx-auto max-w-md">{children}</div>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH')}`;

// Compact money for chart labels and axes: 950 -> ₱950, 2400 -> ₱2.4k, 27550 -> ₱27.6k
export const pesoCompact = (n) => (Math.abs(n) >= 1000 ? `₱${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : peso(n));

// 0..24 -> "12 AM", "6 AM", "12 PM", "10 PM", "12 AM" (24 means midnight at the end of the day)
export const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'AM' : 'PM'}`;

// Page controls for any list that returns { total, page, limit }.
export function Pagination({ page, limit, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (total === 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
      <span>
        Showing {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <span className="hidden sm:inline">
          Page {page} of {pages}
        </span>
        <Button variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

// True while the screen matches a media query, and updates when it changes (phone turned sideways, window resized).
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (notify) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', notify);
      return () => m.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// A list that is a table on tablets and up, and a stack of cards on phones (a table of 6+ columns cannot be read
// on 360px without sliding sideways, and the actions end up off-screen).
//   columns: [{ key, header, cell: (row) => node, align?: 'right', nowrap?, card?: 'title' | 'meta' | 'hide' }]
//            card 'title': shown in the top line of the card (the first at the left, others at the right);
//            card 'meta' (default): a small "label / value" pair; 'hide': table only.
//   onRowClick(row): the whole row opens something.   actions(row): buttons for each row.
// One table for the whole app. The rules every table follows:
//   - numbers (align: 'right') are right-aligned, packed against the right edge in tabular figures, header included;
//   - text and badges are left-aligned and take the room that is left;
//   - a table whose rows open something gets `rowHref`: the whole row is clickable and the first cell (or the column marked `link`) is a real link,
//     so keyboards, screen readers and "open in new tab" work too. Columns can also set `strong` (bold) or `cls`.
export function DataTable({ columns, rows, rowKey = (r) => r._id, onRowClick, rowHref, actions, rowClass, bordered = true, pad = 'px-4 py-3', testId }) {
  const wide = useMediaQuery('(min-width: 768px)');
  const navigate = useNavigate();
  const frame = bordered ? 'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card' : '';
  const hasActions = Boolean(actions);
  const numeric = (c) => (c.align === 'right' ? 'w-px whitespace-nowrap text-right num' : '');
  const clickable = Boolean(onRowClick || rowHref);
  const linkAt = Math.max(0, columns.findIndex((c) => c.link)); // the cell holding the real link (default: the first)
  const open = (r) => (rowHref ? navigate(rowHref(r)) : onRowClick(r));

  if (wide) {
    return (
      <div className={`${frame} overflow-x-auto`} data-testid={testId}>
        <table className="w-full text-left text-sm">
          <thead className={`${bordered ? 'bg-slate-50' : ''} border-b border-slate-200 text-xs font-semibold text-slate-500`}>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`${pad} font-semibold ${numeric(c)} ${c.cls ?? ''}`}>
                  {c.header}
                </th>
              ))}
              {hasActions && <th className={pad} />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr
                key={rowKey(r)}
                className={`${clickable ? 'cursor-pointer hover:bg-slate-50 focus-visible:bg-slate-50' : ''} ${rowClass?.(r) ?? ''}`}
                onClick={clickable ? () => open(r) : undefined}
                tabIndex={onRowClick && !rowHref ? 0 : undefined}
                onKeyDown={onRowClick && !rowHref ? (e) => e.target === e.currentTarget && e.key === 'Enter' && onRowClick(r) : undefined}
              >
                {columns.map((c, i) => (
                  <td key={c.key} className={`${pad} ${numeric(c)} ${c.nowrap ? 'whitespace-nowrap' : ''} ${c.strong ? 'font-bold text-navy-900' : ''} ${c.cls ?? ''}`}>
                    {rowHref && i === linkAt ? (
                      <Link to={rowHref(r)} onClick={(e) => e.stopPropagation()} className="-m-1 block rounded p-1 hover:underline">
                        {c.cell(r)}
                      </Link>
                    ) : (
                      c.cell(r)
                    )}
                  </td>
                ))}
                {hasActions && <td className={`${pad} space-x-2 whitespace-nowrap text-right`}>{actions(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const titles = columns.filter((c) => c.card === 'title');
  const metas = columns.filter((c) => !c.card || c.card === 'meta');
  return (
    <ul className={`${frame} divide-y divide-slate-100`} data-testid={testId}>
      {rows.map((r) => {
        const body = (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              {titles.map((c, i) => {
                const node = c.cell(r);
                return node ? (
                  <div key={c.key} className={`min-w-0 ${i === 0 ? 'text-base font-medium' : ''}`}>
                    {node}
                  </div>
                ) : null;
              })}
            </div>
            {metas.length > 0 && (
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {metas.map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-xs text-slate-500">{c.header}</dt>
                    <dd className="break-words">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        );
        return (
          <li key={rowKey(r)} className={`${rowClass?.(r) ?? ''}`}>
            {rowHref ? (
              <Link to={rowHref(r)} className="block w-full px-4 py-3.5 text-left active:bg-slate-50">
                {body}
              </Link>
            ) : onRowClick ? (
              <button type="button" onClick={() => onRowClick(r)} className="block w-full px-4 py-3.5 text-left active:bg-slate-50">
                {body}
              </button>
            ) : (
              <div className="px-4 py-3">{body}</div>
            )}
            {hasActions && <div className="flex flex-wrap justify-end gap-1 px-2 pb-2">{actions(r)}</div>}
          </li>
        );
      })}
    </ul>
  );
}
