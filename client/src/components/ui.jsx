import { useSyncExternalStore } from 'react';
// Tiny shared building blocks styled with Tailwind. You can swap these for shadcn/ui components later
// (run `npx shadcn@latest init` in this folder) without touching the pages much.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';

const buttonStyles = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  ghost: 'text-slate-600 hover:bg-slate-100',
};

export function Button({ variant = 'primary', className = '', ...props }) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-md px-3.5 py-2 text-sm font-medium transition pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none pointer-coarse:min-h-11 pointer-coarse:text-base focus:border-brand-500 focus:ring-2 focus:ring-brand-100';

export function Badge({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Rendered into <body> so it can be opened from inside another form or label without nesting them.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onMouseDown={onClose}>
      {/* A sheet that rises from the bottom on phones (easier to reach, never taller than the screen); a centred card from tablets up. */}
      <div
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-xl sm:p-6"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PageHeader({ title, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{title}</h1>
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

export function EmptyState({ children }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">{children}</div>;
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
    <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
      <span>
        Showing {from}-{to} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <span>
          Page {page} of {pages}
        </span>
        <Button variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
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
export function DataTable({ columns, rows, rowKey = (r) => r._id, onRowClick, actions, rowClass, bordered = true, pad = 'px-4 py-3', testId }) {
  const wide = useMediaQuery('(min-width: 768px)');
  const frame = bordered ? 'overflow-hidden rounded-lg border border-slate-200 bg-white' : '';
  const hasActions = Boolean(actions);

  if (wide) {
    return (
      <div className={`${frame} overflow-x-auto`} data-testid={testId}>
        <table className="w-full text-left text-sm">
          <thead className={`${bordered ? 'bg-slate-50' : ''} text-xs uppercase text-slate-500`}>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`${pad} ${c.align === 'right' ? 'text-right' : ''}`}>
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
                className={`${onRowClick ? 'cursor-pointer hover:bg-slate-50' : ''} ${rowClass?.(r) ?? ''}`}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`${pad} ${c.align === 'right' ? 'text-right' : ''} ${c.nowrap ? 'whitespace-nowrap' : ''}`}>
                    {c.cell(r)}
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
                    <dt className="text-[11px] uppercase tracking-wide text-slate-400">{c.header}</dt>
                    <dd className="break-words">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        );
        return (
          <li key={rowKey(r)} className={`${rowClass?.(r) ?? ''}`}>
            {onRowClick ? (
              <button type="button" onClick={() => onRowClick(r)} className="block w-full px-4 py-3 text-left active:bg-slate-50">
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
