// The two buttons for starting a booking, the same on the Dashboard and the Schedule: Walk-in (the next free court,
// right now) and New reservation. Both carry an icon, which is how you tell them apart at a glance.
import { Plus, Zap } from 'lucide-react';
import { Button } from '@/components/ui';

export function WalkInButton({ pending, className = '', ...props }) {
  return (
    <Button variant="secondary" size="lg" disabled={pending} className={className} {...props}>
      <Zap size={19} strokeWidth={2} aria-hidden="true" className="text-brand-700" />
      {pending ? 'Finding a court…' : 'Walk-in'}
    </Button>
  );
}

export function NewReservationButton({ className = '', ...props }) {
  return (
    <Button size="lg" className={className} {...props}>
      <Plus size={20} strokeWidth={2.25} aria-hidden="true" />
      New reservation
    </Button>
  );
}
