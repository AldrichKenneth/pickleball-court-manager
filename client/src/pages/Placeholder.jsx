import { PageHeader, EmptyState } from '@/components/ui';

// Stand-in for screens that are built on later days. Replace the route's element with the real page.
export default function Placeholder({ title, day, note }) {
  return (
    <div>
      <PageHeader title={title} />
      <EmptyState>
        Not built yet. Planned for <strong>Day {day}</strong>.{note ? ` ${note}` : ''}
      </EmptyState>
    </div>
  );
}
