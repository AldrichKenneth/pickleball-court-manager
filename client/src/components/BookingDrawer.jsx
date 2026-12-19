// The "New reservation" drawer. Opened from the schedule grid (click a free hour), the New reservation
// button, or the Walk-in button. The server stays the judge of double-booking: this form only offers hours
// that /api/availability says are free, and shows the server's message if someone else got there first.
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import SidePanel from '@/components/SidePanel';
import { Button, Field, Modal, hourLabel, inputClass, peso } from '@/components/ui';
import { RESERVATION_KEYS } from '@/components/reservationBits';
import { CustomerForm } from '@/pages/Customers';
import { LIMITS } from '@/lib/limits';

function CustomerPicker({ customer, onChange }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const { data, isFetching } = useQuery({
    queryKey: ['customers', { search, picker: true }],
    queryFn: () => get('/customers', { search, page: 1, limit: 6 }),
    enabled: !customer && search.length > 0,
    placeholderData: keepPreviousData,
  });

  if (customer) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-600/30 bg-brand-50 px-3 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold" data-testid="chosen-customer">{customer.fullName}</div>
          <div className="text-xs text-slate-600">{customer.contactNumber}</div>
        </div>
        <button type="button" className="-mr-1 shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100 pointer-coarse:min-h-11" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  }

  const items = data?.items ?? [];
  return (
    <div>
      <input
        className={inputClass}
        placeholder="Search by name or contact number"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Search customer"
      />
      {search && (
        <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm shadow-card">
          {items.map((c) => (
            <li key={c._id}>
              <button type="button" className="block min-h-11 w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => onChange(c)}>
                <span className="font-semibold">{c.fullName}</span>
                <span className="ml-2 text-xs text-slate-600">{c.contactNumber}</span>
              </button>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-3 py-2.5 text-slate-600">{isFetching ? 'Searching…' : `No customer matches "${search}".`}</li>
          )}
        </ul>
      )}
      <button type="button" className="-ml-2 mt-1 inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-11" onClick={() => setAdding(true)}>
        + Add new customer
      </button>
      {adding && (
        <Modal title="Add customer" onClose={() => setAdding(false)}>
          <CustomerForm
            onDone={(saved) => {
              setAdding(false);
              if (saved) onChange(saved);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

export default function BookingDrawer({ initial, courts, today, onClose, onBooked }) {
  const qc = useQueryClient();
  const activeCourts = courts.filter((c) => c.status === 'active');

  const [customer, setCustomer] = useState(initial.customer ?? null);
  const [courtId, setCourtId] = useState(initial.court ?? activeCourts[0]?._id ?? '');
  const [date, setDate] = useState(initial.date ?? today);
  const [startHour, setStartHour] = useState(initial.startHour ?? null);
  const [endHour, setEndHour] = useState(initial.endHour ?? null);
  const [depositText, setDepositText] = useState('');
  const [method, setMethod] = useState('cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [qty, setQty] = useState({}); // add-on id -> quantity
  const [error, setError] = useState('');

  const { data: avail, isLoading: loadingAvail } = useQuery({
    queryKey: ['availability', date, courtId],
    queryFn: () => get('/availability', { date, court: courtId }),
    enabled: Boolean(courtId && date),
  });

  // The add-ons section only appears when the venue has an add-on catalog.
  const { data: catalog } = useQuery({ queryKey: ['addons', 'active'], queryFn: () => get('/addons', { active: 'true' }) });
  const addonItems = catalog?.items ?? [];
  const setQtyFor = (id, n) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(99, n)) }));
  const addOnLines = addonItems.filter((i) => (qty[i._id] ?? 0) > 0).map((i) => ({ item: i._id, name: i.name, unitPrice: i.unitPrice, qty: qty[i._id] }));
  const addOnsSum = addOnLines.reduce((sum, a) => sum + a.qty * a.unitPrice, 0);

  const rateByHour = useMemo(() => new Map((avail?.freeHours ?? []).map((h) => [h.hour, h.rate])), [avail]);
  const freeStarts = avail?.freeHours.map((h) => h.hour) ?? [];

  // Longest run of free hours that begins at startHour: those are the end hours the drawer offers.
  const maxEnd = useMemo(() => {
    if (startHour == null || !rateByHour.has(startHour)) return null;
    let e = startHour;
    while (rateByHour.has(e)) e += 1;
    return e;
  }, [startHour, rateByHour]);

  // Keep the chosen hours valid when the court or date changes, or the availability reloads.
  useEffect(() => {
    if (!avail) return;
    if (startHour == null || !rateByHour.has(startHour)) {
      setStartHour(freeStarts[0] ?? null);
      setEndHour(freeStarts[0] != null ? freeStarts[0] + 1 : null);
    } else if (endHour == null || endHour <= startHour || endHour > maxEnd) {
      setEndHour(startHour + 1);
    }
  }, [avail]); // eslint-disable-line react-hooks/exhaustive-deps

  const hours = startHour != null && endHour != null ? Array.from({ length: endHour - startHour }, (_, i) => startHour + i) : [];
  const courtTotal = hours.reduce((sum, h) => sum + (rateByHour.get(h) ?? 0), 0);
  const total = courtTotal > 0 ? courtTotal + addOnsSum : 0;
  const deposit = depositText.trim() === '' ? 0 : Number(depositText);
  const depositError =
    depositText.trim() === ''
      ? ''
      : !Number.isInteger(deposit) || deposit < 1
        ? 'Enter a whole number of pesos.'
        : deposit > total
          ? `The deposit cannot be more than ${peso(total)}.`
          : '';

  const court = courts.find((c) => c._id === courtId);
  const canSubmit = customer && hours.length > 0 && total > 0 && !depositError;

  const book = useMutation({
    mutationFn: () =>
      post('/reservations', {
        customer: customer._id,
        court: courtId,
        date,
        startHour,
        endHour,
        ...(addOnLines.length ? { addOns: addOnLines.map((a) => ({ item: a.item, qty: a.qty })) } : {}),
        ...(deposit > 0 ? { payment: { amount: deposit, method, referenceNo: referenceNo.trim() } } : {}),
        notes: notes.trim(),
      }),
    onSuccess: (reservation) => {
      // The same screens ReservationView reloads after an action: the new booking (and any deposit with it) changes the
      // schedule, free hours, lists, Unpaid badge, dashboard numbers and reports.
      RESERVATION_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onBooked(reservation);
    },
    onError: (err) => {
      setError(err.errors?.length ? err.errors.map((e) => e.message).join(' ') : err.message);
      // A 409 means someone booked these hours first: reload what is free so the form shows the truth.
      qc.invalidateQueries({ queryKey: ['availability'] });
      qc.invalidateQueries({ queryKey: ['schedule'] });
    },
  });

  const submit = (e) => {
    // The "Add customer" form is rendered inside this one, and React bubbles its submit event up to here.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    setError('');
    if (!customer) return setError('Choose a customer first.');
    book.mutate();
  };

  const endOptions = maxEnd && startHour != null ? Array.from({ length: maxEnd - startHour }, (_, i) => startHour + 1 + i) : [];

  return (
    <SidePanel
      as="form"
      onSubmit={submit}
      title="New reservation"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={!canSubmit || book.isPending}>
            {book.isPending ? 'Booking…' : `Book court · ${peso(total)}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
          <Field label="Customer">
            <CustomerPicker customer={customer} onChange={setCustomer} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Court">
              <select className={inputClass} value={courtId} onChange={(e) => setCourtId(e.target.value)}>
                {activeCourts.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input className={inputClass} type="date" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </Field>
            <Field label="Start">
              <select
                className={inputClass}
                value={startHour ?? ''}
                disabled={freeStarts.length === 0}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  setStartHour(h);
                  setEndHour(h + 1);
                }}
              >
                {freeStarts.map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="End">
              <select
                className={inputClass}
                value={endHour ?? ''}
                disabled={endOptions.length === 0}
                onChange={(e) => setEndHour(Number(e.target.value))}
              >
                {endOptions.map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {!loadingAvail && avail && freeStarts.length === 0 && (
            <p className="rounded-lg bg-[#fff1cc] p-3 text-sm font-medium text-[#5a3b00]">
              {court?.name} has no free hours on this date. Try another court or date.
            </p>
          )}

          {addonItems.length > 0 && (
            <div>
              <div className="mb-1.5 text-sm font-semibold">Add-ons (optional)</div>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm" data-testid="addon-list">
                {addonItems.map((i) => (
                  <li key={i._id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span>
                      {i.name} <span className="text-slate-600">{peso(i.unitPrice)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <button type="button" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-lg font-semibold hover:bg-slate-50 pointer-coarse:h-11 pointer-coarse:w-11" aria-label={`Fewer ${i.name}`} onClick={() => setQtyFor(i._id, (qty[i._id] ?? 0) - 1)}>
                        −
                      </button>
                      <span className="num w-6 text-center font-semibold">{qty[i._id] ?? 0}</span>
                      <button type="button" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-lg font-semibold hover:bg-slate-50 pointer-coarse:h-11 pointer-coarse:w-11" aria-label={`More ${i.name}`} onClick={() => setQtyFor(i._id, (qty[i._id] ?? 0) + 1)}>
                        +
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="mb-1.5 text-sm font-semibold">Price</div>
            <div className="overflow-hidden rounded-xl border border-slate-200 text-sm" data-testid="price-table">
              {hours.map((h) => (
                <div key={h} className="num flex justify-between border-b border-slate-100 px-3 py-2">
                  <span>
                    {hourLabel(h)} – {hourLabel(h + 1)}
                  </span>
                  <span>{peso(rateByHour.get(h))}</span>
                </div>
              ))}
              {addOnLines.map((a) => (
                <div key={a.item} className="num flex justify-between border-b border-slate-100 px-3 py-2">
                  <span>
                    {a.name} × {a.qty}
                  </span>
                  <span>{peso(a.qty * a.unitPrice)}</span>
                </div>
              ))}
              {hours.length === 0 && <div className="px-3 py-2.5 text-slate-600">Choose a free hour.</div>}
              <div className="flex items-center justify-between bg-brand-50 px-3 py-3 font-bold">
                <span>Total</span>
                <span className="num text-lg" data-testid="total">{peso(total)}</span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-sm font-semibold">Deposit (optional)</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  placeholder="Amount in ₱"
                  aria-label="Deposit amount"
                  value={depositText}
                  onChange={(e) => setDepositText(e.target.value)}
                />
                {depositError && <span className="mt-1 block text-xs font-medium text-red-700">{depositError}</span>}
              </div>
              <select className={inputClass} aria-label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="gcash">GCash</option>
                <option value="other">Other</option>
              </select>
            </div>
            {deposit > 0 && (
              <input
                className={`${inputClass} mt-2`}
                placeholder="Reference no. (optional)"
                aria-label="Reference number"
                value={referenceNo}
                maxLength={LIMITS.referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
              />
            )}
          </div>

          <Field label="Notes (optional)">
            <textarea className={inputClass} rows={2} value={notes} maxLength={LIMITS.bookingNotes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {error && (
            <p className="rounded-lg bg-[#fde8e6] p-3 text-sm font-medium text-[#8a1f19]" role="alert">
              {error}
            </p>
          )}
      </div>
    </SidePanel>
  );
}
