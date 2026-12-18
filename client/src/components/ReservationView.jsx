// A reservation's details and everything you can do to it: take payments, complete, no-show, cancel,
// reopen, edit notes and add-ons, void a payment (admin). Used by the schedule panel and the details page.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { del, get, patch, post, put } from '@/api/client';
import { PaymentBadge, RESERVATION_KEYS, StatusBadge } from '@/components/reservationBits';
import { Button, ErrorState, Field, Loading, Modal, hourLabel, inputClass, peso } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/context/AuthContext';
import { formatDate } from '@/lib/dates';

const Row = ({ label, children, strong }) => (
  <div className="flex justify-between gap-4 py-2.5 text-sm">
    <span className="text-slate-600">{label}</span>
    <span className={`num text-right ${strong ? 'font-bold' : 'font-semibold'}`}>{children}</span>
  </div>
);
const Section = ({ title, action, children }) => (
  <section className="mt-6">
    <div className="mb-2 flex items-center justify-between gap-3">
      <h3 className="text-sm font-bold">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);
const Card = ({ children, className = '' }) => <div className={`divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4 ${className}`}>{children}</div>;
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
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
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
          <input className={inputClass} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="For example: test booking" autoFocus />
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
            <input className={inputClass} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} aria-label="Reference number" />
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
          <PaymentBadge r={r} />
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
      <Section title="Payment">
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
        <Card>
          {r.slots.length > 1
            ? r.slots.map((s) => (
                <Row key={s._id} label={`${hourLabel(s.hour)} – ${hourLabel(s.hour + 1)}`}>
                  {peso(s.rate)}
                </Row>
              ))
            : null}
          <Row label="Court hours">{peso(courtTotal)}</Row>
          {r.addOns.length > 0 && <Row label="Add-ons">{peso(r.totalAmount - courtTotal)}</Row>}
          <Row label="Total" strong>
            {peso(r.totalAmount)}
          </Row>
          <Row label="Paid">{peso(r.amountPaid)}</Row>
          {live ? <Row label="Balance" strong>{peso(r.balance)}</Row> : <Row label="Refund due" strong>{peso(r.refundDue)}</Row>}
        </Card>

        {r.payments.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4 text-sm" data-testid="payment-list">
            {r.payments.map((p) => (
              <li key={p._id} className={`flex items-start justify-between gap-3 py-2.5 ${p.voidedAt ? 'text-slate-500' : 'text-navy-900'}`}>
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
                  <button
                    type="button"
                    aria-label={`Void payment of ${peso(p.amount)}`}
                    className="min-h-10 shrink-0 self-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 shadow-[0_1px_2px_rgb(14_26_61/0.08)] transition-colors hover:bg-red-50 active:bg-red-100 pointer-coarse:min-h-11"
                    onClick={() => setModal({ void: p })}
                  >
                    Void
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {(r.addOns.length > 0 || canEditAddOns) && (
        <Section
          title="Add-ons"
          action={
            canEditAddOns && (
              <button type="button" className="-my-2 rounded-lg px-2 py-2 text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-11" onClick={() => setModal('addons')}>
                Edit add-ons
              </button>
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

      {/* What you can do with it. Cancel is set apart and quiet on purpose. */}
      {(r.status === 'reserved' || r.status === 'completed' || r.status === 'no_show') && (
        <Section title="Status">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {r.status === 'reserved' && (
              <>
                <Button variant="secondary" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'completed' }), 'Marked completed.')}>
                  Mark completed
                </Button>
                <Button variant="secondary" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'no_show' }), 'Marked no-show.')}>
                  Mark no-show
                </Button>
              </>
            )}
            {(r.status === 'completed' || r.status === 'no_show') && (
              <Button variant="secondary" disabled={act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'reserved' }), 'Reopened as reserved.')}>
                Reopen
              </Button>
            )}
          </div>
          {r.status === 'reserved' && !r.started && <p className="mt-2 text-xs text-slate-600">Completed and no-show are available once the booking starts.</p>}
          {r.status === 'completed' && r.balance > 0 && <p className="mt-2 text-xs font-medium text-[#5a3b00]">Completed with {peso(r.balance)} still unpaid.</p>}
        </Section>
      )}
      {r.status === 'reserved' && (
        <div className="mt-6 border-t border-slate-200 pt-3">
          <Button variant="ghost" className="-ml-2 text-red-700 hover:bg-red-50" onClick={() => setModal('cancel')}>
            Cancel reservation
          </Button>
        </div>
      )}

      {user.role === 'admin' && (
        <div className="mt-6 border-t border-slate-200 pt-3">
          <p className="mb-2 text-xs text-slate-600">Admin only. For test bookings or mistakes: removes the record and its payments everywhere.</p>
          <Button variant="secondary" className="text-red-800 hover:bg-red-50" onClick={() => setModal('delete')}>
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            Delete reservation…
          </Button>
        </div>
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
