// The window that holds a reservation's details or the new-reservation form. One element, three looks:
//   phones (under 768px)        a sheet that rises from the bottom, with a handle you can drag down to close
//   tablets and small laptops   a panel sliding in from the right, with the page dimmed behind it
//   wide screens (1440px up)    docked beside the schedule, so the grid stays in view and clickable
// It is the same element in all three, so turning a tablet sideways does not wipe a half-filled form.
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useMediaQuery } from '@/components/ui';

export const DOCK_QUERY = '(min-width: 1440px)';
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export default function SidePanel({ title, onClose, footer, as: Tag = 'div', children, ...rest }) {
  const docked = useMediaQuery(DOCK_QUERY);
  const tablet = useMediaQuery('(min-width: 768px)');
  const panel = useRef(null);
  const heading = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // callers pass a fresh function every render
  const dockedRef = useRef(docked);
  dockedRef.current = docked;

  // Move focus to the title when it opens (so a screen reader starts at the top) and hand it back when it closes.
  const [opener] = useState(() => document.activeElement); // whatever had focus when this opened
  useEffect(() => {
    heading.current?.focus();
    return () => {
      // Only hand focus back when nobody has moved it on (clicking another block, say, already did).
      const idle = !document.activeElement || document.activeElement === document.body;
      if (idle && opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (e) => {
      const el = panel.current;
      if (!el) return;
      // A smaller window on top (Add payment, Add customer) handles its own keys.
      const dialogs = document.querySelectorAll('[role=dialog][aria-modal=true]');
      const top = dialogs[dialogs.length - 1];
      if (top && top !== el) return;
      if (e.key === 'Escape') {
        if (dockedRef.current && !el.contains(document.activeElement)) return; // docked: only while you are working in it
        closeRef.current();
      } else if (e.key === 'Tab' && !dockedRef.current) {
        const items = [...el.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        if (items.length === 0) return;
        const [head, tail] = [items[0], items[items.length - 1]];
        if (e.shiftKey && (document.activeElement === head || document.activeElement === heading.current || document.activeElement === el)) {
          e.preventDefault();
          tail.focus();
        } else if (!e.shiftKey && document.activeElement === tail) {
          e.preventDefault();
          head.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Drag the handle down to close the sheet on a phone.
  const [drag, setDrag] = useState(0);
  const startY = useRef(null);
  const down = (e) => {
    if (tablet) return;
    startY.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => startY.current != null && setDrag(Math.max(0, e.clientY - startY.current));
  const up = () => {
    if (startY.current == null) return;
    startY.current = null;
    if (drag > 90) closeRef.current();
    else setDrag(0);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-navy-950/50 md:items-stretch md:justify-end min-[1440px]:contents"
      onMouseDown={() => !dockedRef.current && closeRef.current()}
    >
      <Tag
        ref={panel}
        role={docked ? 'complementary' : 'dialog'}
        aria-modal={docked ? undefined : true}
        aria-labelledby={titleId}
        data-testid="side-panel"
        onMouseDown={(e) => e.stopPropagation()}
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
        className="panel-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-lift md:h-dvh md:max-h-none md:max-w-[440px] md:rounded-none md:rounded-l-2xl min-[1440px]:h-auto! min-[1440px]:min-h-0 min-[1440px]:w-[400px] min-[1440px]:max-w-none min-[1440px]:shrink-0 min-[1440px]:rounded-2xl min-[1440px]:border min-[1440px]:border-slate-200 min-[1440px]:shadow-card"
        {...rest}
      >
        <div className="shrink-0 border-b border-slate-100">
          <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true" className="flex h-8 touch-none items-center justify-center md:hidden">
            <span className="h-1 w-10 rounded-full bg-slate-300" />
          </div>
          <div className="flex items-center justify-between gap-3 px-5 pb-2 md:py-3">
            <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-bold outline-none">
              {title}
            </h2>
            <button type="button" onClick={() => closeRef.current()} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
              <X size={22} strokeWidth={1.75} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-slate-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </Tag>
    </div>
  );
}
