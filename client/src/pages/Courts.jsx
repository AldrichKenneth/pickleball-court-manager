// Reference page: the pattern every CRUD screen follows.
//   TanStack Query  -> loads the list and refreshes it after changes
//   React Hook Form + Zod -> the form and its validation messages
//   api/client.js   -> talks to the Express API
// Copy this file as the starting point for Customers, Add-ons and Users.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, post, put, del } from '@/api/client';
import { Badge, Button, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass, peso } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';

const pesos = z.coerce.number({ error: 'Enter an amount.' }).int('Use whole pesos.').min(0, 'Cannot be negative.');
const schema = z.object({
  name: z.string().trim().min(1, 'Enter a court name.'),
  type: z.enum(['indoor', 'outdoor']),
  status: z.enum(['active', 'maintenance']),
  offPeakRate: pesos,
  peakRate: pesos,
  notes: z.string().trim(),
});

const blank = { name: '', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 400, notes: '' };

function CourtForm({ court, onDone }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: court ?? blank });

  const save = useMutation({
    mutationFn: (values) => (court ? put(`/courts/${court._id}`, values) : post('/courts', values)),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['courts'] });
      toast.success(`${saved?.name ?? 'Court'} saved.`);
      onDone();
    },
    onError: (err) => setServerError(errorText(err)),
  });

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4">
      <Field label="Name" error={errors.name?.message}>
        <input className={inputClass} {...register('name')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select className={inputClass} {...register('type')}>
            <option value="outdoor">Outdoor</option>
            <option value="indoor">Indoor</option>
          </select>
        </Field>
        <Field label="Status">
          <select className={inputClass} {...register('status')}>
            <option value="active">Active</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </Field>
        <Field label="Off-peak rate (₱/hr)" error={errors.offPeakRate?.message}>
          <input className={inputClass} inputMode="numeric" {...register('offPeakRate')} />
        </Field>
        <Field label="Peak rate (₱/hr)" error={errors.peakRate?.message}>
          <input className={inputClass} inputMode="numeric" {...register('peakRate')} />
        </Field>
      </div>
      <Field label="Notes">
        <input className={inputClass} {...register('notes')} />
      </Field>
      {serverError && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save court'}
        </Button>
      </div>
    </form>
  );
}

export default function Courts() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, court = edit
  const { data, isLoading, error } = useQuery({ queryKey: ['courts'], queryFn: () => get('/courts') });

  const remove = useMutation({
    mutationFn: (id) => del(`/courts/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courts'] });
      toast.success('Court removed.');
    },
    onError: (err) => toast.error(errorText(err)), // e.g. 409: court has reservations
  });

  const courts = data?.items ?? [];

  return (
    <div>
      <PageHeader title="Courts" action={<Button onClick={() => setEditing({})}>Add court</Button>} />
      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && courts.length === 0 && <EmptyState>No courts yet. Add your first court.</EmptyState>}
      {courts.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Court</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Off-peak</th>
                <th className="px-4 py-3">Peak</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {courts.map((c) => (
                <tr key={c._id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 capitalize">{c.type}</td>
                  <td className="px-4 py-3">
                    <Badge tone={c.status === 'active' ? 'green' : 'amber'}>{c.status}</Badge>
                  </td>
                  <td className="px-4 py-3">{peso(c.offPeakRate)}</td>
                  <td className="px-4 py-3">{peso(c.peakRate)}</td>
                  <td className="space-x-2 px-4 py-3 text-right">
                    <Button variant="ghost" onClick={() => setEditing(c)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => window.confirm(`Delete ${c.name}?`) && remove.mutate(c._id)}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <Modal title={editing._id ? 'Edit court' : 'Add court'} onClose={() => setEditing(null)}>
          <CourtForm court={editing._id ? editing : null} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
