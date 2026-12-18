import { Link, useParams } from 'react-router';
import ReservationView from '@/components/ReservationView';
import { PageHeader } from '@/components/ui';

export default function ReservationDetails() {
  const { id } = useParams();
  return (
    <div className="max-w-xl">
      <Link to="/reservations" className="mb-1 inline-block py-3 text-sm text-slate-500 hover:underline">
        ← All reservations
      </Link>
      <PageHeader title="Reservation details" />
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <ReservationView id={id} />
      </div>
    </div>
  );
}
