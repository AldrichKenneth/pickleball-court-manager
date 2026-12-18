import { Link, useNavigate, useParams } from 'react-router';
import ReservationView from '@/components/ReservationView';
import { PageHeader } from '@/components/ui';

export default function ReservationDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl">
      <Link to="/reservations" className="-ml-2 mb-1 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-brand-700 hover:underline">
        ← All reservations
      </Link>
      <PageHeader title="Reservation details" />
      <ReservationView id={id} onDeleted={() => navigate('/reservations', { replace: true })} />
    </div>
  );
}
