// "All courts" or just one. Picking one court gives that court the whole width: the easy way to read a busy day on a phone.
export default function CourtChips({ courts, value, onChange }) {
  const chip = (id, label) => {
    const on = (value ?? '') === id;
    return (
      <button
        key={id || 'all'}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={on}
        className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors pointer-coarse:h-11 ${
          on ? 'bg-navy-900 text-white' : 'bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50'
        }`}
      >
        {label}
      </button>
    );
  };
  return (
    <div role="group" aria-label="Show courts" data-testid="court-chips" className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:px-0">
      {chip('', 'All courts')}
      {courts.map((c) => chip(c._id, c.name))}
    </div>
  );
}
