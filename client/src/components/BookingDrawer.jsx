// The "New reservation" drawer. Opened from the schedule grid (click a free hour), the New reservation
// button, or the Walk-in button. The server stays the judge of double-booking: this form only offers hours
// that /api/availability says are free, and shows the server's message if someone else got there first.
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import { Button, Field, Modal, hourLabel, inputClass, peso } from '@/components/ui';
import { CustomerForm } from '@/pages/Customers';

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
      <div className="flex items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2">
        <div>
          <div className="text-sm font-medium" data-testid="chosen-customer">{customer.fullName}</div>
          <div className="text-xs text-slate-500">{customer.contactNumber}</div>
        </div>
        <button type="button" className="text-xs font-medium text-brand-700 underline" onClick={() => onChange(null)}>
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
        <ul className="mt-1 divide-y divide-slate-100 rounded-md border border-slate-200 bg-white text-sm">
          {items.map((c) => (
            <li key={c._id}>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => onChange(c)}>
                <span className="font-medium">{c.fullName}</span>
                <span className="ml-2 text-xs text-slate-500">{c.contactNumber}</span>
              </button>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-3 py-2 text-slate-500">{isFetching ? 'Searching…' : `No customer matches "${search}".`}</li>
          )}
        </ul>
      )}
      <button type="button" className="mt-2 text-sm font-medium text-brand-700 hover:underline" onClick={() => setAdding(true)}>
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

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('[role=dialog]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      qc.invalidateQueries({ queryKey: ['schedule'] });
      qc.invalidateQueries({ queryKey: ['availability'] });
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
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/25" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        role="complementary"
        aria-label="New reservation"
        className="flex h-dvh w-full max-w-[440px] flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 sm:px-6 sm:py-3">
          <h2 className="text-lg font-semibold">New reservation</h2>
          <button type="button" onClick={onClose} className="-mr-2 flex h-11 w-11 items-center justify-center rounded text-slate-500 hover:bg-slate-100" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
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
            <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">
              {court?.name} has no free hours on this date. Try another court or date.
            </p>
          )}

          {addonItems.length > 0 && (
            <div>
              <div className="mb-1 text-sm font-medium text-slate-700">Add-ons (optional)</div>
              <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm" data-testid="addon-list">
                {addonItems.map((i) => (
                  <li key={i._id} className="flex items-center justify-between px-3 py-2">
                    <span>
                      {i.name} <span className="text-slate-500">{peso(i.unitPrice)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <button type="button" className="h-7 w-7 rounded border border-slate-300" aria-label={`Fewer ${i.name}`} onClick={() => setQtyFor(i._id, (qty[i._id] ?? 0) - 1)}>
                        −
                      </button>
                      <span className="w-5 text-center">{qty[i._id] ?? 0}</span>
                      <button type="button" className="h-7 w-7 rounded border border-slate-300" aria-label={`More ${i.name}`} onClick={() => setQtyFor(i._id, (qty[i._id] ?? 0) + 1)}>
                        +
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="mb-1 text-sm font-medium text-slate-700">Price</div>
            <div className="rounded-md border border-slate-200 text-sm" data-testid="price-table">
              {hours.map((h) => (
                <div key={h} className="flex justify-between border-b border-slate-100 px-3 py-1.5">
                  <span>
                    {hourLabel(h)} – {hourLabel(h + 1)}
                  </span>
                  <span>{peso(rateByHour.get(h))}</span>
                </div>
              ))}
              {addOnLines.map((a) => (
                <div key={a.item} className="flex justify-between border-b border-slate-100 px-3 py-1.5">
                  <span>
                    {a.name} × {a.qty}
                  </span>
                  <span>{peso(a.qty * a.unitPrice)}</span>
                </div>
              ))}
              {hours.length === 0 && <div className="px-3 py-2 text-slate-500">Choose a free hour.</div>}
              <div className="flex justify-between bg-slate-50 px-3 py-2 font-semibold">
                <span>Total</span>
                <span data-testid="total">{peso(total)}</span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-sm font-medium text-slate-700">Deposit (optional)</div>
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
                {depositError && <span className="mt-1 block text-xs text-red-600">{depositError}</span>}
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
                onChange={(e) => setReferenceNo(e.target.value)}
              />
            )}
          </div>

          <Field label="Notes (optional)">
            <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {error && (
            <p className="rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-slate-200 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={!canSubmit || book.isPending}>
            {book.isPending ? 'Booking…' : `Book court · ${peso(total)}`}
          </Button>
        </div>
      </form>
    </div>
  );
}
