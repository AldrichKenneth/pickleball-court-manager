// Opened by clicking a booked block on the schedule. The content and actions live in ReservationView;
// SidePanel decides whether it is a bottom sheet, a slide-over or docked beside the grid.
import { Link } from 'react-router';
import ReservationView from '@/components/ReservationView';
import SidePanel from '@/components/SidePanel';

export default function ReservationPanel({ id, onClose }) {
  return (
    <SidePanel
      title="Reservation"
      onClose={onClose}
      footer={
        <Link to={`/reservations/${id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">
          Open full details
        </Link>
      }
    >
      <ReservationView id={id} onDeleted={onClose} />
    </SidePanel>
  );
}
