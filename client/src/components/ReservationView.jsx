// A reservation's details and everything you can do to it: take payments, complete, no-show, cancel,
// reopen, edit notes and add-ons, void a payment (admin). Used by the schedule panel and the details page.
import { useEffect, useState } from 'react';
import { Printer, Trash2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { del, get, patch, post, put } from '@/api/client';
import { PaymentBadge, RESERVATION_KEYS, StatusBadge } from '@/components/reservationBits';
import { Button, ErrorState, Field, Loading, Modal, buttonClass, hourLabel, inputClass, peso } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/context/AuthContext';
import { formatDate } from '@/lib/dates';
import { LIMITS } from '@/lib/limits';

const Row = ({ label, children, strong }) => (
  <div className="flex justify-between gap-4 py-2.5 text-sm">
    <span className="text-slate-600">{label}</span>
    <span className={`num text-right ${strong ? 'font-bold' : 'font-semibold'}`}>{children}</span>
  </div>
);
// Every section of a reservation opens the same way: its name and, at the right, one compact button, centred on one
// line (the line keeps the button's height even when there is none, so every section starts the same), then 12px of
// space before what it holds. Sections sit 28px apart.
const Section = ({ title, action, description, className = '', children }) => (
  <section className={`mt-7 ${className}`}>
    <div className="flex min-h-9 items-center justify-between gap-3 pointer-coarse:min-h-11">
      <h3 className="text-[15px] font-bold leading-6 text-navy-900">{title}</h3>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
    {description && <p className="mt-0.5 text-xs text-slate-600">{description}</p>}
    <div className="mt-3">{children}</div>
  </section>
);
const Card = ({ children, className = '' }) => <div className={`divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4 ${className}`}>{children}</div>;
// Consecutive hours at the same rate become one line: "8 AM – 4 PM · 8 hrs × ₱400", so the price reads like a
// receipt, not a column of identical numbers. When a booking crosses into peak hours it holds two rates: the higher is
// named Peak and the lower Off-peak (the rates saved on the booking, not today's court rates, which may have changed).
function rateLines(slots) {
  const lines = [];
  for (const s of slots) {
    const last = lines[lines.length - 1];
    if (last && last.rate === s.rate && last.end === s.hour) last.end = s.hour + 1;
    else lines.push({ start: s.hour, end: s.hour + 1, rate: s.rate });
  }
  const rates = [...new Set(lines.map((l) => l.rate))];
  const two = rates.length === 2;
  return lines.map((l) => ({
    ...l,
    hours: l.end - l.start,
    kind: two ? (l.rate === Math.max(...rates) ? 'Peak' : 'Off-peak') : null,
  }));
}

function Receipt({ r, courtTotal }) {
  const live = r.status !== 'cancelled';
  const addOnTotal = r.totalAmount - courtTotal;
  const addOnCount = r.addOns.reduce((n, a) => n + a.qty, 0);
  const balanceTone = !live ? (r.refundDue > 0 ? 'text-[#8a5a00]' : 'text-navy-900') : r.balance > 0 ? 'text-red-700' : 'text-brand-700';
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-sm" data-testid="receipt">
      <div className="space-y-3 px-4 py-3.5">
        {rateLines(r.slots).map((l) => (
          <div key={l.start} className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="font-semibold text-navy-900">
                {hourLabel(l.start)} – {hourLabel(l.end)}
              </div>
              <div className="num text-xs text-slate-500">
                {l.kind ? `${l.kind} · ` : ''}
                {l.hours} {l.hours === 1 ? 'hr' : 'hrs'} × {peso(l.rate)}
              </div>
            </div>
            <span className="num font-semibold text-navy-900">{peso(l.hours * l.rate)}</span>
          </div>
        ))}
        {addOnTotal > 0 && (
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="font-semibold text-navy-900">Add-ons</div>
              <div className="text-xs text-slate-500">
                {addOnCount} {addOnCount === 1 ? 'item' : 'items'}
              </div>
            </div>
            <span className="num font-semibold text-navy-900">{peso(addOnTotal)}</span>
          </div>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 bg-slate-50 px-4 py-3.5">
        <span className="text-base font-bold text-navy-900">Total</span>
        <span className="num text-xl font-extrabold text-navy-900" data-testid="receipt-total">{peso(r.totalAmount)}</span>
      </div>
      <div className="space-y-2 border-t border-slate-200 px-4 py-3.5">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">Paid</span>
          <span className="num font-semibold text-navy-900">{peso(r.amountPaid)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-bold text-navy-900">{live ? 'Balance' : 'Refund due'}</span>
          <span className={`num text-base font-extrabold ${balanceTone}`} data-testid="receipt-balance">
            {peso(live ? r.balance : r.refundDue)}
            {live && r.balance === 0 && r.totalAmount > 0 && <span className="ml-1.5 text-xs font-bold">Paid in full</span>}
          </span>
        </div>
      </div>
    </div>
  );
}

const errorBox = 'rounded-lg bg-[#fde8e6] p-3 text-sm font-medium text-[#8a1f19]';
const METHOD = { cash: 'Cash', gcash: 'GCash', other: 'Other' };
const stepBtn = 'flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-lg font-semibold text-navy-900 hover:bg-slate-50 pointer-coarse:h-11 pointer-coarse:w-11';

// Asks for an optional reason, then confirms. Used for cancel and void.
function ReasonModal({ title, text, confirmLabel, danger, pending, error, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">{text}</p>
      <Field label="Reason (optional)">
        <input className={inputClass} value={reason} maxLength={LIMITS.reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      {error && <p className={`mt-3 ${errorBox}`} role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep it
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} disabled={pending} onClick={() => onConfirm(reason.trim())}>
          {pending ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

// Admin only: removes the whole record, its slots and its payments, and the numbers on every screen follow.
function DeleteModal({ r, pending, error, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title="Delete this reservation for good?" onClose={onClose}>
      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-sm">
        <div className="flex justify-between gap-3 py-2">
          <dt className="text-slate-600">Reservation</dt>
          <dd className="num font-semibold">{r.reservationCode}</dd>
        </div>
        <div className="flex justify-between gap-3 py-2">
          <dt className="text-slate-600">Customer</dt>
          <dd className="font-semibold">{r.customer?.fullName}</dd>
        </div>
        <div className="flex justify-between gap-3 py-2">
          <dt className="text-slate-600">{formatDate(r.date)}</dt>
          <dd className="num font-semibold">
            {hourLabel(r.startHour)} – {hourLabel(r.endHour)}
          </dd>
        </div>
        <div className="flex justify-between gap-3 py-2">
          <dt className="text-slate-600">Collected on this booking</dt>
          <dd className="num font-bold" data-testid="delete-amount">{peso(r.amountPaid)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-slate-700">
        {r.amountPaid > 0
          ? `The ${peso(r.amountPaid)} collected will disappear from the dashboard, reports and the customer's history. `
          : 'It will disappear from the schedule, reports and the customer\'s history. '}
        This cannot be undone. A short log (who, when and why) stays in Deleted records.
      </p>
      <p className="mt-2 text-sm text-slate-600">To keep the money on record and just free the hours, cancel the reservation instead.</p>
      <div className="mt-3">
        <Field label="Reason (optional)">
          <input className={inputClass} value={reason} maxLength={LIMITS.reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: test booking" autoFocus />
        </Field>
      </div>
      {error && <p className={`mt-3 ${errorBox}`} role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep it
        </Button>
        <Button variant="danger" disabled={pending} onClick={() => onConfirm(reason.trim())}>
          {pending ? 'Deleting…' : 'Delete for good'}
        </Button>
      </div>
    </Modal>
  );
}

function PaymentModal({ balance, pending, error, onSubmit, onClose }) {
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState('cash');
  const [referenceNo, setReferenceNo] = useState('');
  const n = Number(amount);
  const problem =
    amount.trim() === '' || !Number.isInteger(n) || n < 1 ? 'Enter a whole number of pesos.' : n > balance ? `The balance is only ${peso(balance)}.` : '';
  return (
    <Modal title="Add payment" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (e.target === e.currentTarget && !problem) onSubmit({ amount: n, method, referenceNo: referenceNo.trim() });
        }}
      >
        <p className="text-sm text-slate-600">Balance: {peso(balance)}</p>
        <Field label="Amount (₱)" error={amount !== '' && problem}>
          <input className={inputClass} inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Payment amount" />
        </Field>
        <Field label="Method">
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
            <option value="cash">Cash</option>
            <option value="gcash">GCash</option>
            <option value="other">Other</option>
          </select>
        </Field>
        {method !== 'cash' && (
          <Field label="Reference no. (optional)">
            <input className={inputClass} value={referenceNo} maxLength={LIMITS.referenceNo} onChange={(e) => setReferenceNo(e.target.value)} aria-label="Reference number" />
          </Field>
        )}
        {error && <p className={errorBox} role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={Boolean(problem) || pending}>
            {pending ? 'Saving…' : 'Save payment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// Quantity steppers for the add-on catalog. `lines` is { [itemId]: qty }.
function AddOnModal({ reservation, catalog, pending, error, onSave, onClose }) {
  const existing = reservation.addOns ?? [];
  const [qty, setQty] = useState(() => Object.fromEntries(existing.map((a) => [String(a.item), a.qty])));
  // Items already on the booking stay editable even if they were removed from the catalog since.
  const items = [
    ...existing.map((a) => ({ _id: String(a.item), name: a.name, unitPrice: a.unitPrice })),
    ...catalog.filter((c) => !existing.some((a) => String(a.item) === c._id)),
  ];
  const set = (id, n) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(99, n)) }));
  const lines = items.filter((i) => (qty[i._id] ?? 0) > 0);
  return (
    <Modal title="Edit add-ons" onClose={onClose}>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {items.map((i) => (
          <li key={i._id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span>
              {i.name} <span className="text-slate-500">{peso(i.unitPrice)}</span>
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className={stepBtn} aria-label={`Fewer ${i.name}`} onClick={() => set(i._id, (qty[i._id] ?? 0) - 1)}>
                −
              </button>
              <span className="num w-6 text-center font-semibold" data-testid={`qty-${i.name}`}>{qty[i._id] ?? 0}</span>
              <button type="button" className={stepBtn} aria-label={`More ${i.name}`} onClick={() => set(i._id, (qty[i._id] ?? 0) + 1)}>
                +
              </button>
            </span>
          </li>
        ))}
      </ul>
      {error && <p className={`mt-3 ${errorBox}`} role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={pending} onClick={() => onSave(lines.map((i) => ({ item: i._id, qty: qty[i._id] })))}>
          {pending ? 'Saving…' : 'Save add-ons'}
        </Button>
      </div>
    </Modal>
  );
}

export default function ReservationView({ id, onDeleted }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [modal, setModal] = useState(null); // 'pay' | 'cancel' | 'addons' | { void: payment }
  const [notes, setNotes] = useState(null); // null = untouched
  const toast = useToast();
  const [actionError, setActionError] = useState('');
  const [gone, setGone] = useState(false); // deleted: stop asking the server for it

  const { data: r, isLoading, error } = useQuery({ queryKey: ['reservation', id], queryFn: () => get(`/reservations/${id}`), enabled: !gone });
  const { data: catalog } = useQuery({ queryKey: ['addons', 'active'], queryFn: () => get('/addons', { active: 'true' }) });

  useEffect(() => {
    setNotes(null);
    setGone(false);
  }, [id]);

  const act = useMutation({
    mutationFn: ({ fn }) => fn(),
    onSuccess: (data, { done }) => {
      if (done) toast.success(done);
      setActionError('');
      setModal(null);
      setNotes(null);
      qc.setQueryData(['reservation', id], data);
      RESERVATION_KEYS.filter((k) => k !== 'reservation').forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (err) => setActionError(err.errors?.length ? err.errors.map((e) => e.message).join(' ') : err.message),
  });
  const remove = useMutation({
    mutationFn: (reason) => del(`/reservations/${id}`, { reason }),
    onSuccess: () => {
      setGone(true);
      setModal(null);
      setActionError('');
      qc.removeQueries({ queryKey: ['reservation', id] });
      // Every screen that shows bookings, money or counts reloads, so the numbers drop at once.
      [...RESERVATION_KEYS, 'customers', 'customer', 'deletions', 'search-reservations', 'search-customers'].forEach((k) => {
        if (k !== 'reservation') qc.invalidateQueries({ queryKey: [k] });
      });
      toast.success('Reservation deleted.');
      onDeleted?.();
    },
    onError: (err) => setActionError(err.errors?.length ? err.errors.map((e) => e.message).join(' ') : err.message),
  });
  const run = (fn, done) => {
    setActionError('');
    act.mutate({ fn, done });
  };
  const closeModal = () => {
    setModal(null);
    setActionError('');
  };

  if (gone) return null;
  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!r) return null;

  const base = `/reservations/${id}`;
  const live = r.status !== 'cancelled';
  const activeCatalog = catalog?.items ?? [];
  const canEditAddOns = r.status === 'reserved' && (activeCatalog.length > 0 || r.addOns.length > 0);
  const notesDirty = notes !== null && notes !== (r.notes ?? '');
  const courtTotal = r.slots.reduce((sum, s) => sum + s.rate, 0);

  const owed = live && r.balance > 0;
  const settled = live && r.balance === 0 && r.totalAmount > 0;

  return (
    <div>
      {/* Who and when */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <Link to={`/customers/${r.customer?._id}`} className="inline-block py-1 text-xl font-bold hover:underline">
            {r.customer?.fullName}
          </Link>
          <div className="text-sm">
            {r.customer?.contactNumber && (
              <a href={`tel:${r.customer.contactNumber}`} className="inline-flex min-h-8 items-center text-slate-600 hover:underline pointer-coarse:min-h-11">
                {r.customer.contactNumber}
              </a>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={r.status} />
          {r.status !== 'cancelled' && <PaymentBadge r={r} />}
        </div>
      </div>

      {r.status === 'cancelled' && (
        <div className="mb-4 rounded-2xl border border-[#f2bdb8] bg-[#fde8e6] p-4 text-sm text-[#8a1f19]" data-testid="cancelled-banner">
          Cancelled{r.cancelReason ? `: ${r.cancelReason}` : ''}. The hours were freed.
          {r.refundDue > 0 && (
            <div className="mt-1 font-bold">
              Refund due: {peso(r.refundDue)}
              <span className="ml-1 font-normal">An admin can void the payment once it has been refunded.</span>
            </div>
          )}
        </div>
      )}

      <Card>
        <Row label="Reservation">{r.reservationCode}</Row>
        <Row label="Court">{r.court?.name}</Row>
        <Row label="Date">{formatDate(r.date)}</Row>
        <Row label="Time">
          {hourLabel(r.startHour)} – {hourLabel(r.endHour)} ({r.hours} {r.hours === 1 ? 'hour' : 'hours'})
        </Row>
      </Card>

      {/* Money: the balance first, with the action that clears it */}
      <Section
        title="Payment"
        action={
          <a href={`${base}/receipt`} target="_blank" rel="noopener" className={buttonClass('secondary', '', 'sm')} data-testid="print-receipt">
            <Printer size={15} strokeWidth={2.25} aria-hidden="true" />
            Print receipt
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        }
      >
        {(owed || settled) && (
          <div
            className={`mb-3 flex items-center justify-between gap-3 rounded-2xl p-4 ${owed ? 'bg-navy-900 text-white' : 'bg-brand-100 text-brand-800'}`}
            data-testid="balance-banner"
          >
            <div>
              <div className={`text-sm ${owed ? 'text-white/80' : 'text-brand-800'}`}>{owed ? 'Balance to collect' : 'Paid in full'}</div>
              <div className="num text-2xl font-extrabold">{owed ? peso(r.balance) : peso(r.totalAmount)}</div>
            </div>
            {owed && (
              <button
                type="button"
                className="min-h-11 shrink-0 rounded-lg bg-lime-400 px-4 text-sm font-bold text-navy-900 hover:bg-lime-300 focus-visible:outline-white"
                onClick={() => setModal('pay')}
              >
                Add payment
              </button>
            )}
          </div>
        )}
        <Receipt r={r} courtTotal={courtTotal} />
      </Section>

      {r.payments.length > 0 && (
        <Section title="Payments">
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4 text-sm" data-testid="payment-list">
            {r.payments.map((p) => (
              <li key={p._id} className={`flex items-start justify-between gap-3 py-3 ${p.voidedAt ? 'text-slate-500' : 'text-navy-900'}`}>
                <span>
                  <span className={`num font-semibold ${p.voidedAt ? 'line-through' : ''}`}>
                    {peso(p.amount)} · {METHOD[p.method] ?? p.method}
                    {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {new Date(p.paidAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}
                    {p.receivedBy?.name ? ` · ${p.receivedBy.name}` : ''}
                    {p.voidedAt ? ` · Voided${p.voidReason ? `: ${p.voidReason}` : ''}` : ''}
                  </span>
                </span>
                {!p.voidedAt && user.role === 'admin' && (
                  <Button variant="dangerOutline" className="shrink-0 self-center" aria-label={`Void payment of ${peso(p.amount)}`} onClick={() => setModal({ void: p })}>
                    Void
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(r.addOns.length > 0 || canEditAddOns) && (
        <Section
          title="Add-ons"
          action={
            canEditAddOns && (
              <Button variant="secondary" size="sm" onClick={() => setModal('addons')}>
                Edit add-ons
              </Button>
            )
          }
        >
          {r.addOns.length > 0 ? (
            <Card>
              {r.addOns.map((a) => (
                <Row key={a._id} label={`${a.name} × ${a.qty}`}>
                  {peso(a.qty * a.unitPrice)}
                </Row>
              ))}
            </Card>
          ) : (
            <p className="text-sm text-slate-600">None.</p>
          )}
        </Section>
      )}

      <Section title="Notes">
        <textarea
          className={inputClass}
          rows={2}
          aria-label="Reservation notes"
          placeholder="Anything the next person should know"
          value={notes ?? r.notes ?? ''}
          maxLength={LIMITS.bookingNotes}
          onChange={(e) => setNotes(e.target.value)}
        />
        {notesDirty && (
          <div className="mt-2 flex justify-end">
            <Button disabled={act.isPending} onClick={() => run(() => put(base, { notes: notes.trim() }), 'Notes saved.')}>
              Save notes
            </Button>
          </div>
        )}
      </Section>

      {!modal && actionError && <p className={`mt-4 ${errorBox}`} role="alert">{actionError}</p>}

      {/* What you can do with it: one row of equal buttons, Cancel last and in red. */}
      {(r.status === 'reserved' || r.status === 'completed' || r.status === 'no_show') && (
        <Section title="Status">
          <div className="flex flex-wrap gap-2" data-testid="status-actions">
            {r.status === 'reserved' && (
              <>
                <Button variant="secondary" className="flex-1 basis-[9.5rem]" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'completed' }), 'Marked completed.')}>
                  Mark completed
                </Button>
                <Button variant="secondary" className="flex-1 basis-[9.5rem]" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'no_show' }), 'Marked no-show.')}>
                  Mark no-show
                </Button>
                <Button variant="dangerOutline" className="flex-1 basis-[9.5rem]" onClick={() => setModal('cancel')}>
                  Cancel reservation
                </Button>
              </>
            )}
            {(r.status === 'completed' || r.status === 'no_show') && (
              <Button variant="secondary" className="basis-[9.5rem]" disabled={act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'reserved' }), 'Reopened as reserved.')}>
                Reopen
              </Button>
            )}
          </div>
          {r.status === 'reserved' && !r.started && <p className="mt-2 text-xs text-slate-600">Completed and no-show are available once the booking starts.</p>}
          {r.status === 'completed' && r.balance > 0 && <p className="mt-2 text-xs font-medium text-[#5a3b00]">Completed with {peso(r.balance)} still unpaid.</p>}
        </Section>
      )}

      {user.role === 'admin' && (
        <Section
          title="Delete record"
          description="Admin only. For test bookings or mistakes: removes the record and its payments everywhere."
          className="mt-8! border-t border-slate-200 pt-6"
        >
          <Button variant="dangerOutline" icon={Trash2} onClick={() => setModal('delete')}>
            Delete reservation…
          </Button>
        </Section>
      )}

      {modal === 'delete' && (
        <DeleteModal r={r} pending={remove.isPending} error={actionError} onClose={closeModal} onConfirm={(reason) => remove.mutate(reason)} />
      )}
      {modal === 'pay' && (
        <PaymentModal
          balance={r.balance}
          pending={act.isPending}
          error={actionError}
          onClose={closeModal}
          onSubmit={(body) => run(() => post(`${base}/payments`, body), `Payment of ${peso(body.amount)} added.`)}
        />
      )}
      {modal === 'cancel' && (
        <ReasonModal
          title="Cancel this reservation?"
          text={`The hours will be freed straight away.${r.amountPaid > 0 ? ` ${peso(r.amountPaid)} has been paid; it stays on record and shows as refund due.` : ''}`}
          confirmLabel="Cancel reservation"
          danger
          pending={act.isPending}
          error={actionError}
          onClose={closeModal}
          onConfirm={(reason) => run(() => patch(`${base}/cancel`, { reason }), 'Reservation cancelled. The hours are free again.')}
        />
      )}
      {modal?.void && (
        <ReasonModal
          title="Void this payment?"
          text={`${peso(modal.void.amount)} (${modal.void.method}) will stop counting towards the total. It stays in the list, struck through. Use this for a mistake, or after refunding a cancelled booking.`}
          confirmLabel="Void payment"
          danger
          pending={act.isPending}
          error={actionError}
          onClose={closeModal}
          onConfirm={(reason) => run(() => del(`${base}/payments/${modal.void._id}`, { reason }), 'Payment voided.')}
        />
      )}
      {modal === 'addons' && (
        <AddOnModal
          reservation={r}
          catalog={activeCatalog}
          pending={act.isPending}
          error={actionError}
          onClose={closeModal}
          onSave={(addOns) => run(() => put(base, { addOns }), 'Add-ons updated.')}
        />
      )}
    </div>
  );
}
