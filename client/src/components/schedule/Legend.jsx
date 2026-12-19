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
      <Sw cls="border border-l-4 border-brand-200 border-l-brand-600 bg-brand-50" label="Paid" />
      <Sw cls="border border-l-4 border-[#f3d98c] border-l-[#c98a00] bg-[#fff8e6]" label="Partly paid" />
      <Sw cls="border border-l-4 border-[#f5c2bf] border-l-[#c2362f] bg-[#fdf0ef]" label="Unpaid" />
      <Sw cls="border border-l-4 border-slate-200 border-l-slate-400 bg-slate-50" label="Completed or no-show" />
      <Sw cls="bg-navy-900" label="Playing now" />
      <Sw cls="" style={{ background: 'repeating-linear-gradient(135deg,#e6e9ef 0 3px,#f2f4f8 3px 6px)' }} label="Maintenance" />
    </div>
  );
}
