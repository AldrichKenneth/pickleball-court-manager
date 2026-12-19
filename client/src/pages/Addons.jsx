// Add-on catalog (paddle rental, ball rental...). An empty catalog hides add-ons everywhere else.
// Changing a price never changes old bookings: each reservation keeps its own snapshot.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, post, put, del } from '@/api/client';
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass, peso } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';
import { Plus } from 'lucide-react';
import Intro from '@/components/Intro';
import { LIMITS } from '@/lib/limits';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(LIMITS.addonName, `Keep the name to ${LIMITS.addonName} characters or fewer.`),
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
        <input className={inputClass} autoFocus placeholder="Paddle rental" maxLength={LIMITS.addonName} {...register('name')} />
      </Field>
      <Field label="Price each (₱)" error={errors.unitPrice?.message} hint="Changing a price never changes old bookings.">
        <input className={inputClass} inputMode="numeric" {...register('unitPrice')} />
      </Field>
      {serverError && (
        <p role="alert" className="rounded-lg bg-[#fde8e6] p-3 text-sm font-medium text-[#8a1f19]">
          {serverError}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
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
      <PageHeader
        title="Add-ons"
        action={<Button size="lg" icon={Plus} onClick={() => setEditing({})}>Add add-on</Button>}
      />

      <Intro className="-mt-2 mb-4 md:-mt-4">Optional extras such as paddle or ball rental. With none set up, add-ons stay hidden when booking.</Intro>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyState action={<Button icon={Plus} onClick={() => setEditing({})}>Add add-on</Button>}>No add-ons yet. Add paddle or ball rental if you offer them.</EmptyState>
      )}

      {items.length > 0 && (
        <div className="max-w-3xl">
          <DataTable
            testId="addons-table"
            rows={items}
            rowClass={(i) => (i.isActive ? '' : 'bg-slate-50 text-slate-500')}
            columns={[
              { key: 'name', header: 'Name', card: 'title', cell: (i) => <span className="font-semibold">{i.name}</span> },
              { key: 'price', header: 'Price each', align: 'right', width: '8rem', strong: true, cell: (i) => peso(i.unitPrice) },
              { key: 'status', header: 'Status', width: '9rem', card: 'title', cell: (i) => <Badge tone={i.isActive ? 'green' : 'slate'}>{i.isActive ? 'Offered' : 'Removed'}</Badge> },
            ]}
            actions={(i) => (
              <>
                <Button variant="secondary" onClick={() => setEditing(i)}>
                  Edit
                </Button>
                {i.isActive ? (
                  <Button variant="dangerOutline" className="min-w-[6.5rem]" onClick={() => window.confirm(`Stop offering ${i.name}? Old bookings keep it.`) && remove.mutate(i._id)}>
                    Remove
                  </Button>
                ) : (
                  <Button variant="secondary" className="min-w-[6.5rem]" onClick={() => restore.mutate(i)}>
                    Restore
                  </Button>
                )}
              </>
            )}
          />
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
