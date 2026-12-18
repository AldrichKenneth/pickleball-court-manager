// The key. Only tablets and up show it: on a phone the words inside each block already say what it is.
import { hourLabel } from '@/components/ui';

const Sw = ({ cls, style, label }) => (
  <span className="inline-flex items-center gap-2 text-xs text-slate-600">
    <span className={`h-3.5 w-3.5 rounded-[4px] ${cls}`} style={style} />
    {label}
  </span>
);

export default function Legend({ settings }) {
  return (
    <div className="mt-3 hidden flex-wrap items-center gap-x-5 gap-y-2 md:flex [@media(max-height:32rem)]:hidden" data-testid="legend">
      <Sw cls="border border-slate-300 bg-white" label="Free: click to book" />
      <Sw cls="border border-[#e8e4b8] bg-peak" label={`Peak ${hourLabel(settings.peakStartHour)}–${hourLabel(settings.peakEndHour)}`} />
      <Sw cls="bg-navy-900" label="Playing now" />
      <Sw cls="border-l-[5px] border-brand-600 bg-brand-100" label="Paid" />
      <Sw cls="border-l-[5px] border-[#b45309] bg-[#fff1cc]" label="Partial" />
      <Sw cls="border-l-[5px] border-[#c2413b] bg-[#fde8e6]" label="Unpaid" />
      <Sw cls="border-l-[5px] border-slate-400 bg-slate-100" label="Completed or no-show" />
      <Sw cls="" style={{ background: 'repeating-linear-gradient(135deg,#e6e9ef 0 3px,#f2f4f8 3px 6px)' }} label="Maintenance" />
    </div>
  );
}
