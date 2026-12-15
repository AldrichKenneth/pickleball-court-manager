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
        className="flex h-full w-full max-w-[440px] flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold">Reservation</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <ReservationView id={id} />
        </div>
        <div className="border-t border-slate-200 px-6 py-3">
          <Link to={`/reservations/${id}`} className="text-sm font-medium text-brand-700 hover:underline">
            Open full details
          </Link>
        </div>
      </aside>
    </div>
  );
}
