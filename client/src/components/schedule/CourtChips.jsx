// "All courts" or just one. Picking one court gives that court the whole width: the easy way to read a busy day on a phone.
// Round buttons after a small "Courts" label: the chosen one green with a tick, the rest white with just the name
// (each court's type and bookings are in its column header). Always one row: when the courts do not fit, the row
// slides sideways and the cut edge fades out (a mask on the row itself, so no button border is painted over).
// For a mouse, round arrow buttons sit in their own space either side of the row, never on top of a button; each
// one is live only while there is more to that side (otherwise it stays as a faint, disabled button, so nothing
// shifts as the row scrolls), and a click brings the next set of whole buttons into view.
// Touch screens just swipe (no arrows), and keyboard users tab through the buttons, which scroll into view.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';

const FADE = 24; // px of fade at a cut edge; also the scroll padding, so a snapped or focused button is never under it

const arrowBtn =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-navy-900 shadow-[0_1px_3px_rgb(14_26_61/0.18)] ring-1 ring-slate-200 transition-[background-color,color,box-shadow] hover:bg-slate-50 pointer-coarse:hidden';

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function CourtChips({ courts, value, onChange }) {
  const box = useRef(null);
  // over: the buttons do not all fit (arrow space is reserved only then); left/right: more to that side.
  const [edges, setEdges] = useState({ over: false, left: false, right: false });

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const next = { over: max > 1, left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 };
    setEdges((e) => (e.over === next.over && e.left === next.left && e.right === next.right ? e : next));
  }, []);

  useLayoutEffect(measure, [courts.length, measure]);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // The buttons' own width can change too (web font arriving, breakpoints).
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [courts.length, measure]);
  // Keep the chosen court in view (a link can open the page on Court 12).
  useLayoutEffect(() => {
    box.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    measure();
  }, [value, measure]);

  // Bring the next set of whole buttons into view: going right, the first button cut off on the right moves to the
  // left edge; going left, the first button cut off on the left moves to the right edge.
  const slide = (dir) => {
    const el = box.current;
    if (!el) return;
    const view = el.getBoundingClientRect();
    const lo = view.left + FADE;
    const hi = view.right - FADE;
    const chips = Array.from(el.children);
    let target;
    if (dir > 0) {
      const c = chips.find((ch) => ch.getBoundingClientRect().right > hi + 1);
      target = c ? el.scrollLeft + (c.getBoundingClientRect().left - lo) : el.scrollWidth;
    } else {
      const c = [...chips].reverse().find((ch) => ch.getBoundingClientRect().left < lo - 1);
      target = c ? el.scrollLeft - (hi - c.getBoundingClientRect().right) : 0;
    }
    el.scrollTo({ left: Math.max(0, target), behavior: reduceMotion() ? 'auto' : 'smooth' });
  };

  const chip = (id, label) => {
    const on = (value ?? '') === id;
    return (
      <button
        key={id || 'all'}
        type="button"
        onClick={() => onChange(id)}
        onFocus={(e) => e.currentTarget.scrollIntoView?.({ inline: 'nearest', block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' })}
        aria-pressed={on}
        className={`inline-flex h-10 min-w-[6.5rem] shrink-0 snap-start items-center justify-center gap-1.5 rounded-full px-5 text-sm font-bold transition-colors pointer-coarse:h-11 md:min-w-[8.5rem] lg:min-w-[9.75rem] ${
          on ? 'bg-brand-50 text-brand-800 ring-[1.5px] ring-inset ring-brand-500' : 'bg-white text-navy-900 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
        }`}
      >
        {on && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
        {label}
      </button>
    );
  };

  // Fade only the side(s) with more to see.
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? `transparent, #000 ${FADE}px` : '#000'}, ${edges.right ? `#000 calc(100% - ${FADE}px), transparent` : '#000'})`
      : undefined;

  const arrow = (dir) => {
    const more = dir < 0 ? edges.left : edges.right;
    const Icon = dir < 0 ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={!more}
        data-testid={dir < 0 ? 'court-chips-prev' : 'court-chips-next'}
        // A mouse convenience only: keep focus where it was.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => slide(dir)}
        className={`${arrowBtn} ${more ? '' : 'pointer-events-none text-slate-300 shadow-none'}`}
      >
        <Icon size={18} strokeWidth={2.25} />
      </button>
    );
  };

  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="hidden shrink-0 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 md:block">
        Courts
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {edges.over && arrow(-1)}
        <div
          ref={box}
          onScroll={measure}
          role="group"
          aria-label="Show courts"
          data-testid="court-chips"
          style={{ maskImage: mask, WebkitMaskImage: mask, scrollPaddingInline: edges.over ? FADE : undefined }}
          className="-mx-1 -my-1 flex min-w-0 flex-1 snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {chip('', 'All courts')}
          {courts.map((c) => chip(c._id, c.name))}
        </div>
        {edges.over && arrow(1)}
      </div>
    </div>
  );
}
