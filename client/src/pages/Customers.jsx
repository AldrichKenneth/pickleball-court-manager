// Customers: search, add, edit and remove (soft delete). Same pattern as Courts.jsx.
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { get, post, put, del } from '@/api/client';
import { Button, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, Pagination, inputClass } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';

const LIMIT = 10;

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter a name.'),
  contactNumber: z.string().trim().min(1, 'Enter a contact number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email.')]),
  notes: z.string().trim(),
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
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: customer
      ? { fullName: customer.fullName, contactNumber: customer.contactNumber, email: customer.email ?? '', notes: customer.notes ?? '' }
      : blank,
  });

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
        <input className={inputClass} autoFocus {...register('fullName')} />
      </Field>
      <Field label="Contact number" error={errors.contactNumber?.message}>
        <input className={inputClass} inputMode="tel" {...register('contactNumber')} />
      </Field>
      <Field label="Email (optional)" error={errors.email?.message}>
        <input className={inputClass} type="email" {...register('email')} />
      </Field>
      <Field label="Notes (optional)">
        <input className={inputClass} placeholder='For example "regular" or "prefers Court 2"' {...register('notes')} />
      </Field>
      {serverError && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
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
      <PageHeader title="Customers" action={<Button onClick={() => setEditing({})}>Add customer</Button>} />

      <input
        className={`${inputClass} mb-4 max-w-sm`}
        placeholder="Search by name or contact number"
        value={searchText}
        onChange={(e) => setSearchText(e.target.value)}
        aria-label="Search customers"
      />

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}

      {!isLoading && !error && items.length === 0 && (
        <EmptyState>
          {search ? `No customers match "${search}".` : 'No customers yet. Add your first customer.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((c) => (
                <tr key={c._id}>
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/customers/${c._id}`} className="hover:underline">
                      {c.fullName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{c.contactNumber}</td>
                  <td className="px-4 py-3 text-slate-600">{c.email || '-'}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-slate-600">{c.notes || '-'}</td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    <Button variant="ghost" onClick={() => setEditing(c)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        window.confirm(`Remove ${c.fullName}? Their booking history is kept.`) && remove.mutate(c._id)
                      }
                    >
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
