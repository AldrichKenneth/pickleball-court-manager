// Side panel opened by clicking a booked block on the schedule. The content and actions live in ReservationView.
import { useEffect } from 'react';
import { Link } from 'react-router';
import ReservationView from '@/components/ReservationView';

export default function ReservationPanel({ id, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('[role=dialog]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/25" onMouseDown={onClose}>
      <aside
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Reservation details"
        className="flex h-dvh w-full max-w-[440px] flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 sm:px-6 sm:py-3">
          <h2 className="text-lg font-semibold">Reservation</h2>
          <button type="button" onClick={onClose} className="-mr-2 flex h-11 w-11 items-center justify-center rounded text-slate-500 hover:bg-slate-100" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <ReservationView id={id} />
        </div>
        <div className="border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <Link to={`/reservations/${id}`} className="inline-block py-2 text-sm font-medium text-brand-700 hover:underline">
            Open full details
          </Link>
        </div>
      </aside>
    </div>
  );
}
