// A printable acknowledgement receipt for one reservation, on an A4 page, outside the app's shell.
// Opened in a new tab from the reservation ("Print receipt"); the browser's print window prints it or saves it as a
// PDF. Business details come from Settings (placeholders such as "[Venue address]" until an admin fills them in).
// It is not an official (BIR) receipt and says so at the bottom.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { get } from '@/api/client';
import { buttonClass, hourLabel, peso } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';

const METHOD = { cash: 'Cash', gcash: 'GCash', other: 'Other' };
const when = (iso) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const longDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
// "3–5 PM", or "11 AM–1 PM" when the hours cross noon.
const range = (a, b) => `${hourLabel(a)}–${hourLabel(b)}`.replace(/ (AM|PM)–(\d+) \1$/, '–$2 $1');
const hrs = (n) => `${n} ${n === 1 ? 'hr' : 'hrs'}`;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

// Consecutive hours at the same rate become one charge line. A booking that crosses into peak hours holds two rates:
// the higher is named peak and the lower off-peak (the rates saved on the booking, not today's court rates).
function courtLines(slots) {
  const lines = [];
  for (const s of [...slots].sort((x, y) => x.hour - y.hour)) {
    const last = lines[lines.length - 1];
    if (last && last.rate === s.rate && last.end === s.hour) last.end = s.hour + 1;
    else lines.push({ start: s.hour, end: s.hour + 1, rate: s.rate });
  }
  const rates = [...new Set(lines.map((l) => l.rate))];
  return lines.map((l) => ({ ...l, hours: l.end - l.start, kind: rates.length === 2 ? (l.rate === Math.max(...rates) ? 'peak' : 'off-peak') : null }));
}

const th = 'py-2 font-bold';
const td = 'py-[9px]';

export default function Receipt() {
  const { id } = useParams();
  const { user } = useAuth();
  const res = useQuery({ queryKey: ['reservation', id], queryFn: () => get(`/reservations/${id}`) });
  const set = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings'), staleTime: 5 * 60_000 });
  const r = res.data;
  const s = set.data;

  // On a screen narrower than the sheet (a phone), the whole A4 page is shrunk to fit, so it looks exactly as it prints.
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const measure = () => setFit(Math.min(1, (window.innerWidth - 16) / 794));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // The tab's title becomes the PDF's file name when it is saved. The page's usual title comes back when the receipt closes.
  useEffect(() => {
    if (!r) return undefined;
    const before = document.title;
    document.title = `Receipt AR-${r.reservationCode}`;
    return () => {
      document.title = before;
    };
  }, [r]);

  if (res.isLoading || set.isLoading) return <p className="p-8 text-sm text-slate-600">Loading the receipt…</p>;
  if (res.error || !r) return <p className="p-8 text-sm font-medium text-[#8a1f19]">{res.error?.message ?? 'This reservation could not be found.'}</p>;

  const venue = s?.venueName || 'The Pickle Yard';
  const live = r.status !== 'cancelled';
  const court = r.court?.name ?? 'Court';
  const payments = r.payments.filter((p) => !p.voidedAt);

  return (
    <div className="min-h-dvh bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="receipt-toolbar mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center justify-between gap-2 px-2">
        <Link to={`/reservations/${r._id}`} className={buttonClass('secondary')}>
          <ArrowLeft size={17} strokeWidth={2.25} aria-hidden="true" />
          Back to reservation
        </Link>
        <button type="button" onClick={() => window.print()} className={buttonClass('primary')}>
          <Printer size={17} strokeWidth={2.25} aria-hidden="true" />
          Print or save as PDF
        </button>
      </div>

      <main
        className="receipt-page mx-auto box-border flex min-h-[297mm] w-[210mm] flex-col bg-white px-[72px] py-[64px] text-[13px] leading-normal text-navy-900 shadow-lift"
        data-testid="receipt-page"
        style={fit < 1 ? { zoom: fit } : undefined}
      >
        {/* Business (from Settings) and the receipt's own details */}
        <header className="flex items-start justify-between gap-6 border-b-2 border-navy-900 pb-5">
          <div className="flex items-center gap-3.5">
            <img src="/logo.png" alt={`${venue} logo`} className="h-16 w-16 object-contain" />
            <div>
              <div className="text-[22px] font-extrabold leading-tight tracking-tight">{venue}</div>
              <div className="text-slate-600">{s?.venueAddress || '[Venue address]'}</div>
              <div className="text-slate-600">
                {s?.contactNumber || '[Contact number]'} · {s?.facebookPage || '[Facebook page]'}
              </div>
            </div>
          </div>
          <div className="text-right">
            <h1 className="text-[22px] font-extrabold leading-tight">Acknowledgement receipt</h1>
            <div className="mt-1 text-slate-600">
              No. <b className="num text-navy-900">AR-{r.reservationCode}</b>
            </div>
            <div className="text-slate-600">Issued {when(new Date().toISOString())}</div>
          </div>
        </header>

        {/* Who paid, and for what */}
        <section className="grid grid-cols-2 gap-6 py-[22px]">
          <div>
            <div className="text-xs font-bold text-slate-600">Received from</div>
            <div className="mt-1 text-base font-bold">{r.customer?.fullName}</div>
            {r.customer?.contactNumber && <div className="num text-slate-700">{r.customer.contactNumber}</div>}
          </div>
          <div>
            <div className="text-xs font-bold text-slate-600">Booking</div>
            <div className="num mt-1 text-base font-bold">{r.reservationCode}</div>
            <div className="text-slate-700">
              {court}
              {r.court?.type ? ` (${cap(r.court.type)})` : ''} · {longDay(r.date)} · {range(r.startHour, r.endHour)}
            </div>
            {!live && <div className="mt-1 font-bold">Cancelled{r.cancelReason ? `: ${r.cancelReason}` : ''}</div>}
          </div>
        </section>

        {/* Charges */}
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-navy-900">
              <th scope="col" className={th}>Description</th>
              <th scope="col" className={`${th} w-[90px] text-right`}>Qty</th>
              <th scope="col" className={`${th} w-[100px] text-right`}>Rate</th>
              <th scope="col" className={`${th} w-[110px] text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody className="num">
            {courtLines(r.slots).map((l) => (
              <tr key={l.start} className="border-b border-slate-200">
                <td className={td}>
                  {court}, {range(l.start, l.end)}
                  {l.kind ? ` (${l.kind})` : ''}
                </td>
                <td className="text-right">{hrs(l.hours)}</td>
                <td className="text-right">{peso(l.rate)}</td>
                <td className="text-right">{peso(l.hours * l.rate)}</td>
              </tr>
            ))}
            {r.addOns.map((a) => (
              <tr key={a._id} className="border-b border-slate-200">
                <td className={td}>{a.name}</td>
                <td className="text-right">{a.qty}</td>
                <td className="text-right">{peso(a.unitPrice)}</td>
                <td className="text-right">{peso(a.qty * a.unitPrice)}</td>
              </tr>
            ))}
            <tr className="border-t border-navy-900">
              <td colSpan={3} className="py-2.5 text-right font-bold">
                Total
              </td>
              <td className="text-right text-base font-extrabold">{peso(r.totalAmount)}</td>
            </tr>
          </tbody>
        </table>

        {/* Payments received (voided ones are left out) */}
        <h2 className="mt-[26px] text-[15px] font-extrabold">Payments received</h2>
        <table className="mt-1.5 w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-navy-900">
              <th scope="col" className={th}>Date</th>
              <th scope="col" className={th}>Method</th>
              <th scope="col" className={th}>Received by</th>
              <th scope="col" className={`${th} w-[110px] text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody className="num">
            {payments.length === 0 && (
              <tr className="border-b border-navy-900">
                <td colSpan={4} className={`${td} text-slate-600`}>
                  No payments yet.
                </td>
              </tr>
            )}
            {payments.map((p, i) => (
              <tr key={p._id} className={`border-b ${i === payments.length - 1 ? 'border-navy-900' : 'border-slate-200'}`}>
                <td className={td}>{when(p.paidAt)}</td>
                <td>
                  {METHOD[p.method] ?? p.method}
                  {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                </td>
                <td>{p.receivedBy?.name ?? '–'}</td>
                <td className="text-right">{peso(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* What is left */}
        <section className="num ml-auto mt-[18px] w-[280px]">
          <div className="flex justify-between py-1">
            <span className="text-slate-700">Total</span>
            <span className="font-semibold">{peso(r.totalAmount)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-slate-700">Amount paid</span>
            <span className="font-semibold">{peso(r.amountPaid)}</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between rounded-[10px] border-2 border-navy-900 px-3.5 py-2.5" data-testid="receipt-due">
            <span className="font-extrabold">{live ? 'Balance due' : 'Refund due'}</span>
            <span className="text-xl font-extrabold">{peso(live ? r.balance : r.refundDue)}</span>
          </div>
        </section>

        <footer className="mt-auto flex justify-between gap-6 border-t border-slate-300 pt-[18px] text-xs text-slate-600">
          <div>
            <div>
              Issued by <b className="text-navy-900">{user?.name ?? '–'}</b>
            </div>
            <div className="font-bold text-navy-900">This is not an official receipt.</div>
          </div>
          <div className="text-right">
            <div className="font-bold text-navy-900">Thank you for playing at {venue}!</div>
            <div>Book again: {s?.bookingLink || '[Booking link]'}</div>
          </div>
        </footer>
      </main>
    </div>
  );
}
