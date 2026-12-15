// Add-on catalog (paddle rental, ball rental...). An empty catalog hides add-ons everywhere else.
// Changing a price never changes old bookings: each reservation keeps its own snapshot.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, post, put, del } from '@/api/client';
import { Badge, Button, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass, peso } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name.'),
  unitPrice: z.coerce.number({ error: 'Enter a price.' }).int('Use whole pesos.').min(0, 'Cannot be negative.'),
});

function AddonForm({ item, onDone }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: item ? { name: item.name, unitPrice: item.unitPrice } : { name: '', unitPrice: 100 },
  });

  const save = useMutation({
    mutationFn: (v) => (item ? put(`/addons/${item._id}`, { ...v, isActive: item.isActive }) : post('/addons', { ...v, isActive: true })),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['addons'] });
      toast.success(`${saved?.name ?? 'Add-on'} saved.`);
      onDone();
    },
    onError: (err) => setServerError(err.status === 409 ? 'An add-on with that name already exists.' : errorText(err)),
  });

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4">
      <Field label="Name" error={errors.name?.message}>
        <input className={inputClass} autoFocus placeholder="Paddle rental" {...register('name')} />
      </Field>
      <Field label="Price each (₱)" error={errors.unitPrice?.message}>
        <input className={inputClass} inputMode="numeric" {...register('unitPrice')} />
      </Field>
      {serverError && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save add-on'}
        </Button>
      </div>
    </form>
  );
}

export default function Addons() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(null); // {} = new
  const { data, isLoading, error } = useQuery({ queryKey: ['addons', 'all'], queryFn: () => get('/addons') });

  const refresh = () => qc.invalidateQueries({ queryKey: ['addons'] });
  const remove = useMutation({
    mutationFn: (id) => del(`/addons/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Add-on turned off. Old bookings keep it.');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const restore = useMutation({
    mutationFn: (i) => put(`/addons/${i._id}`, { name: i.name, unitPrice: i.unitPrice, isActive: true }),
    onSuccess: () => {
      refresh();
      toast.success('Add-on turned back on.');
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const items = data?.items ?? [];
  return (
    <div>
      <PageHeader title="Add-ons" action={<Button onClick={() => setEditing({})}>Add add-on</Button>} />
      <p className="-mt-3 mb-5 max-w-xl text-sm text-slate-500">
        Optional extras such as paddle or ball rental. If your venue has none, leave this empty and add-ons stay hidden when booking.
      </p>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && <EmptyState>No add-ons yet. Add paddle or ball rental if you offer them.</EmptyState>}

      {items.length > 0 && (
        <div className="max-w-2xl overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3 text-right">Price each</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i._id} className={i.isActive ? '' : 'text-slate-400'}>
                  <td className="px-4 py-3 font-medium">{i.name}</td>
                  <td className="px-4 py-3 text-right">{peso(i.unitPrice)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={i.isActive ? 'green' : 'slate'}>{i.isActive ? 'Offered' : 'Removed'}</Badge>
                  </td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    <Button variant="ghost" onClick={() => setEditing(i)}>
                      Edit
                    </Button>
                    {i.isActive ? (
                      <Button variant="ghost" onClick={() => window.confirm(`Stop offering ${i.name}? Old bookings keep it.`) && remove.mutate(i._id)}>
                        Remove
                      </Button>
                    ) : (
                      <Button variant="ghost" onClick={() => restore.mutate(i)}>
                        Restore
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <Modal title={editing._id ? 'Edit add-on' : 'Add add-on'} onClose={() => setEditing(null)}>
          <AddonForm item={editing._id ? editing : null} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
