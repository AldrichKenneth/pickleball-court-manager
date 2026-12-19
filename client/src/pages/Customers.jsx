// Customers: search, add, edit and remove (soft delete). Same pattern as Courts.jsx.
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { get, post, put, del } from '@/api/client';
import { LIMITS } from '@/lib/limits';
import { Button, DataTable, EmptyState, ErrorState, Field, FilterField, Loading, Modal, PageHeader, Pagination, filterCardClass, inputClass } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';

const LIMIT = 10;
// Same limit as the server. Short notes keep the table readable: they are for a quick reminder, not a story.
export const NOTES_MAX = LIMITS.customerNotes;

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter a name.'),
  contactNumber: z.string().trim().min(1, 'Enter a contact number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email.')]),
  notes: z.string().trim().max(NOTES_MAX, `Notes can be up to ${NOTES_MAX} characters.`),
});

const blank = { fullName: '', contactNumber: '', email: '', notes: '' };

// onDone(saved) receives the saved customer, or nothing when cancelled. The booking drawer reuses this form.
export function CustomerForm({ customer, onDone }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: customer
      ? { fullName: customer.fullName, contactNumber: customer.contactNumber, email: customer.email ?? '', notes: customer.notes ?? '' }
      : blank,
  });

  const notesLength = (watch('notes') ?? '').length;

  const save = useMutation({
    mutationFn: (values) => (customer ? put(`/customers/${customer._id}`, values) : post('/customers', values)),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      toast.success(`${saved?.fullName ?? 'Customer'} saved.`);
      onDone(saved);
    },
    onError: (err) => setServerError(errorText(err)),
  });

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4">
      <Field label="Full name" error={errors.fullName?.message}>
        <input className={inputClass} autoFocus autoComplete="off" maxLength={LIMITS.customerName} {...register('fullName')} />
      </Field>
      <Field label="Contact number" error={errors.contactNumber?.message} hint="You can search for this customer by name or number when booking.">
        <input className={inputClass} inputMode="tel" autoComplete="off" maxLength={LIMITS.customerContact} {...register('contactNumber')} />
      </Field>
      <Field label="Email (optional)" error={errors.email?.message}>
        <input className={inputClass} type="email" autoComplete="off" maxLength={LIMITS.customerEmail} {...register('email')} />
      </Field>
      <Field label="Notes (optional)" error={errors.notes?.message}>
        <textarea
          className={inputClass}
          rows={2}
          maxLength={NOTES_MAX}
          placeholder='For example "regular" or "prefers Court 2"'
          {...register('notes')}
        />
        <span aria-live="polite" className={`num mt-1 block text-right text-xs ${notesLength >= NOTES_MAX ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
          {notesLength} / {NOTES_MAX}
        </span>
      </Field>
      {serverError && (
        <p role="alert" className="rounded-lg bg-[#fde8e6] p-3 text-sm font-medium text-[#8a1f19]">
          {serverError}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={() => onDone()}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save customer'}
        </Button>
      </div>
    </form>
  );
}

export default function Customers() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, customer = edit
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState(''); // debounced copy that actually queries the API
  const [page, setPage] = useState(1);

  // Wait 300 ms after typing stops before asking the server, and go back to page 1.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['customers', { search, page }],
    queryFn: () => get('/customers', { search, page, limit: LIMIT }),
    placeholderData: keepPreviousData, // keeps the old rows on screen while the next page loads
  });

  const remove = useMutation({
    mutationFn: (id) => del(`/customers/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      toast.success('Customer removed. Their past bookings are kept.');
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  // If the last customer on the last page was removed, step back one page.
  useEffect(() => {
    if (data && items.length === 0 && page > 1) setPage(page - 1);
  }, [data, items.length, page]);

  return (
    <div>
      <PageHeader title="Customers" action={<Button size="lg" icon={Plus} onClick={() => setEditing({})}>Add customer</Button>} />

      <div className={filterCardClass}>
        <FilterField label="Search" className="md:max-w-sm">
          <input
            type="search"
            className={inputClass}
            placeholder="Name or contact number"
            value={searchText}
            maxLength={80}
            onChange={(e) => setSearchText(e.target.value)}
            aria-label="Search customers"
          />
        </FilterField>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}

      {!isLoading && !error && items.length === 0 && (
        <EmptyState
          action={
            search ? (
              <Button variant="secondary" onClick={() => setSearchText('')}>
                Clear search
              </Button>
            ) : (
              <Button onClick={() => setEditing({})}>Add customer</Button>
            )
          }
        >
          {search ? `No customers match "${search}".` : 'No customers yet. Add your first customer.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <DataTable
          testId="customers-table"
          rows={items}
          columns={[
            {
              key: 'name',
              header: 'Name',
              card: 'title',
              cell: (c) => (
                <>
                  <Link to={`/customers/${c._id}`} className="inline-flex min-h-11 items-center font-semibold hover:underline md:min-h-0 md:py-1">
                    {c.fullName}
                  </Link>
                  {c.notes && <span className="block break-words text-sm font-normal text-slate-600 md:hidden">{c.notes}</span>}
                </>
              ),
            },
            {
              key: 'contact',
              header: 'Contact',
              width: '11rem',
              cell: (c) => (
                <>
                  <span className="num">{c.contactNumber}</span>
                  {c.email && <span className="block break-all text-slate-600 lg:hidden">{c.email}</span>}
                </>
              ),
            },
            { key: 'email', header: 'Email', card: 'hide', lgOnly: true, cell: (c) => <span className="text-slate-600">{c.email || '–'}</span> },
            { key: 'bookings', header: 'Bookings', align: 'right', width: '7rem', strong: true, cell: (c) => c.bookingCount ?? 0 },
            // Notes fill the room the other columns leave and wrap to as many lines as they need (120 characters at most).
            { key: 'notes', header: 'Notes', card: 'hide', wide: true, cell: (c) => <span className="block whitespace-normal break-words text-slate-600">{c.notes || '–'}</span> },
          ]}
          actions={(c) => (
            <>
              <Button variant="secondary" onClick={() => setEditing(c)}>
                Edit
              </Button>
              <Button variant="dangerOutline" onClick={() => window.confirm(`Remove ${c.fullName}? Their booking history is kept.`) && remove.mutate(c._id)}>
                Remove
              </Button>
            </>
          )}
        />
      )}

      <Pagination page={page} limit={LIMIT} total={total} onChange={setPage} />

      {editing && (
        <Modal title={editing._id ? 'Edit customer' : 'Add customer'} onClose={() => setEditing(null)}>
          <CustomerForm customer={editing._id ? editing : null} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
