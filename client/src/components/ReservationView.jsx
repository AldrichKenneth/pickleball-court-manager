// A reservation's details and everything you can do to it: take payments, complete, no-show, cancel,
// reopen, edit notes and add-ons, void a payment (admin). Used by the schedule panel and the details page.
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { del, get, patch, post, put } from '@/api/client';
import { PaymentBadge, RESERVATION_KEYS, StatusBadge } from '@/components/reservationBits';
import { Button, ErrorState, Field, Loading, Modal, hourLabel, inputClass, peso } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/context/AuthContext';
import { formatDate } from '@/lib/dates';

const Row = ({ label, children, strong }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm">
    <span className="text-slate-500">{label}</span>
    <span className={`text-right ${strong ? 'font-semibold' : 'font-medium'}`}>{children}</span>
  </div>
);
const Section = ({ title, action, children }) => (
  <section className="mt-6">
    <div className="mb-1 flex items-center justify-between">
      <h3 className="text-sm font-semibold">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);
const Card = ({ children }) => <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-4">{children}</div>;

// Asks for an optional reason, then confirms. Used for cancel and void.
function ReasonModal({ title, text, confirmLabel, danger, pending, error, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">{text}</p>
      <Field label="Reason (optional)">
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      {error && <p className="mt-3 rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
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
        {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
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
      <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
        {items.map((i) => (
          <li key={i._id} className="flex items-center justify-between px-3 py-2 text-sm">
            <span>
              {i.name} <span className="text-slate-500">{peso(i.unitPrice)}</span>
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className="h-7 w-7 rounded border border-slate-300" aria-label={`Fewer ${i.name}`} onClick={() => set(i._id, (qty[i._id] ?? 0) - 1)}>
                −
              </button>
              <span className="w-5 text-center" data-testid={`qty-${i.name}`}>{qty[i._id] ?? 0}</span>
              <button type="button" className="h-7 w-7 rounded border border-slate-300" aria-label={`More ${i.name}`} onClick={() => set(i._id, (qty[i._id] ?? 0) + 1)}>
                +
              </button>
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="mt-3 rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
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

export default function ReservationView({ id }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [modal, setModal] = useState(null); // 'pay' | 'cancel' | 'addons' | { void: payment }
  const [notes, setNotes] = useState(null); // null = untouched
  const toast = useToast();
  const [actionError, setActionError] = useState('');

  const { data: r, isLoading, error } = useQuery({ queryKey: ['reservation', id], queryFn: () => get(`/reservations/${id}`) });
  const { data: catalog } = useQuery({ queryKey: ['addons', 'active'], queryFn: () => get('/addons', { active: 'true' }) });

  useEffect(() => setNotes(null), [id]);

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
  const run = (fn, done) => {
    setActionError('');
    act.mutate({ fn, done });
  };
  const closeModal = () => {
    setModal(null);
    setActionError('');
  };

  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!r) return null;

  const base = `/reservations/${id}`;
  const live = r.status !== 'cancelled';
  const activeCatalog = catalog?.items ?? [];
  const canEditAddOns = r.status === 'reserved' && (activeCatalog.length > 0 || r.addOns.length > 0);
  const notesDirty = notes !== null && notes !== (r.notes ?? '');
  const courtTotal = r.slots.reduce((sum, s) => sum + s.rate, 0);

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <Link to={`/customers/${r.customer?._id}`} className="inline-block py-1 text-xl font-semibold hover:underline">
            {r.customer?.fullName}
          </Link>
          <div className="text-sm text-slate-500">{r.customer?.contactNumber}</div>
        </div>
        <div className="flex gap-2">
          <StatusBadge status={r.status} />
          <PaymentBadge r={r} />
        </div>
      </div>

      {r.status === 'cancelled' && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="cancelled-banner">
          Cancelled{r.cancelReason ? `: ${r.cancelReason}` : ''}. The hours were freed.
          {r.refundDue > 0 && (
            <div className="mt-1 font-semibold">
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

      <Section title="Court hours">
        <Card>
          {r.slots.map((s) => (
            <Row key={s._id} label={`${hourLabel(s.hour)} – ${hourLabel(s.hour + 1)}`}>
              {peso(s.rate)}
            </Row>
          ))}
        </Card>
      </Section>

      {(r.addOns.length > 0 || canEditAddOns) && (
        <Section
          title="Add-ons"
          action={
            canEditAddOns && (
              <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setModal('addons')}>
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
            <p className="text-sm text-slate-500">None.</p>
          )}
        </Section>
      )}

      <Section title="Payment">
        <Card>
          <Row label="Court hours">{peso(courtTotal)}</Row>
          {r.addOns.length > 0 && <Row label="Add-ons">{peso(r.totalAmount - courtTotal)}</Row>}
          <Row label="Total" strong>
            {peso(r.totalAmount)}
          </Row>
          <Row label="Paid">{peso(r.amountPaid)}</Row>
          {live ? <Row label="Balance" strong>{peso(r.balance)}</Row> : <Row label="Refund due" strong>{peso(r.refundDue)}</Row>}
        </Card>

        {r.payments.length > 0 && (
          <ul className="mt-3 space-y-2 text-sm" data-testid="payment-list">
            {r.payments.map((p) => (
              <li key={p._id} className={`flex items-start justify-between gap-3 ${p.voidedAt ? 'text-slate-400' : 'text-slate-700'}`}>
                <span>
                  <span className={p.voidedAt ? 'line-through' : ''}>
                    {peso(p.amount)} · {p.method}
                    {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {new Date(p.paidAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}
                    {p.receivedBy?.name ? ` · ${p.receivedBy.name}` : ''}
                    {p.voidedAt ? ` · Voided${p.voidReason ? `: ${p.voidReason}` : ''}` : ''}
                  </span>
                </span>
                {!p.voidedAt && user.role === 'admin' && (
                  <button type="button" className="shrink-0 text-xs font-medium text-red-700 hover:underline" onClick={() => setModal({ void: p })}>
                    Void
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Notes">
        <textarea
          className={inputClass}
          rows={2}
          aria-label="Reservation notes"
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

      {!modal && actionError && <p className="mt-4 rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">{actionError}</p>}

      <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {live && r.balance > 0 && <Button onClick={() => setModal('pay')}>Add payment</Button>}
        {r.status === 'reserved' && (
          <>
            <Button variant="secondary" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'completed' }), 'Marked completed.')}>
              Mark completed
            </Button>
            <Button variant="secondary" disabled={!r.started || act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'no_show' }), 'Marked no-show.')}>
              Mark no-show
            </Button>
            <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setModal('cancel')}>
              Cancel reservation
            </Button>
          </>
        )}
        {(r.status === 'completed' || r.status === 'no_show') && (
          <Button variant="secondary" disabled={act.isPending} onClick={() => run(() => patch(`${base}/status`, { status: 'reserved' }), 'Reopened as reserved.')}>
            Reopen
          </Button>
        )}
      </div>
      {r.status === 'reserved' && !r.started && (
        <p className="mt-2 text-xs text-slate-400">Completed and no-show are available once the booking starts.</p>
      )}
      {r.status === 'completed' && r.balance > 0 && (
        <p className="mt-2 text-xs text-amber-700">Completed with {peso(r.balance)} still unpaid.</p>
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
