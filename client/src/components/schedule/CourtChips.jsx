// "All courts" or just one. Picking one court gives that court the whole width: the easy way to read a busy day on a phone.
// Styled like the day tiles above them (same corners, border and fill; the chosen one navy). Always one row: when the
// courts do not fit, the row slides sideways, with a soft fade at the cut edge and, for a mouse, round arrow buttons.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const edgeBtn =
  'absolute top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-navy-900 shadow-[0_1px_3px_rgb(14_26_61/0.18)] ring-1 ring-slate-200 transition-colors hover:bg-slate-50 pointer-coarse:hidden';

export default function CourtChips({ courts, value, onChange }) {
  const box = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = () => {
    const el = box.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  };
  useLayoutEffect(measure, [courts.length]);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Keep the chosen court in view (a link can open the page on Court 12).
  useLayoutEffect(() => {
    box.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    measure();
  }, [value]);

  const slide = (dir) => box.current?.scrollBy({ left: dir * box.current.clientWidth * 0.7, behavior: 'smooth' });

  const chip = (id, label) => {
    const on = (value ?? '') === id;
    return (
      <button
        key={id || 'all'}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={on}
        className={`h-11 min-w-[9rem] shrink-0 rounded-xl px-5 text-sm md:min-w-[10rem] lg:min-w-[15rem] font-semibold transition-colors ${
          on ? 'bg-navy-900 text-white shadow-[0_3px_8px_rgb(14_26_61/0.28)]' : 'bg-slate-50 text-navy-900 ring-1 ring-inset ring-slate-200 hover:bg-slate-100'
        }`}
      >
        {label}
      </button>
    );
  };

  const fade = (side) =>
    `pointer-events-none absolute inset-y-0 ${side === 'left' ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l'} w-12 from-white to-transparent`;

  return (
    <div className="relative">
      <div
        ref={box}
        onScroll={measure}
        role="group"
        aria-label="Show courts"
        data-testid="court-chips"
        className="-mx-2 -my-1 flex justify-center-safe gap-2 overflow-x-auto px-2 py-1 [scrollbar-width:none] lg:-mx-3 lg:px-3 [&::-webkit-scrollbar]:hidden"
      >
        {chip('', 'All courts')}
        {courts.map((c) => chip(c._id, c.name))}
      </div>
      {edges.left && (
        <>
          <span aria-hidden="true" className={fade('left')} />
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => slide(-1)} className={`${edgeBtn} -left-1`}>
            <ChevronLeft size={18} strokeWidth={2.25} />
          </button>
        </>
      )}
      {edges.right && (
        <>
          <span aria-hidden="true" className={fade('right')} />
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => slide(1)} className={`${edgeBtn} -right-1`}>
            <ChevronRight size={18} strokeWidth={2.25} />
          </button>
        </>
      )}
    </div>
  );
}
