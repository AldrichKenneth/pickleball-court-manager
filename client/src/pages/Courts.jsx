// Courts: list, add/edit/delete, and (admin) drag to choose the order courts appear in everywhere.
//   TanStack Query  -> loads the list and refreshes it after changes
//   React Hook Form + Zod -> the form and its validation messages
//   dnd-kit -> drag and drop with mouse, touch and keyboard; the arrow buttons do the same without dragging
import { useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { useAuth } from '@/context/AuthContext';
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

const moveTo = (list, from, to) => (to < 0 || to >= list.length ? list : arrayMove(list, from, to));

function Grip(props) {
  return (
    <button
      type="button"
      className="flex h-11 w-9 shrink-0 cursor-grab pointer-coarse:h-11 pointer-coarse:w-11 touch-none items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 active:cursor-grabbing sm:h-9 pointer-coarse:h-11 pointer-coarse:h-11"
      {...props}
    >
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true">
        <circle cx="7" cy="5" r="1.5" /><circle cx="13" cy="5" r="1.5" />
        <circle cx="7" cy="10" r="1.5" /><circle cx="13" cy="10" r="1.5" />
        <circle cx="7" cy="15" r="1.5" /><circle cx="13" cy="15" r="1.5" />
      </svg>
    </button>
  );
}

function Arrow({ dir, disabled, onClick, label }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-9 items-center justify-center rounded pointer-coarse:w-11 text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent sm:h-9 sm:w-8"
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={dir === 'up' ? 'M5 12l5-5 5 5' : 'M5 8l5 5 5-5'} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function CourtRow({ court, index, count, canOrder, onMove, onEdit, onDelete }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: court._id,
    disabled: !canOrder,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 bg-white px-2 py-2 sm:px-3 ${isDragging ? 'relative z-10 shadow-lg ring-1 ring-brand-500' : ''}`}
      data-testid="court-row"
    >
      {canOrder && <Grip aria-label={`Drag to move ${court.name}`} {...attributes} {...listeners} />}
      <div className="min-w-0 flex-1 basis-40">
        <div className="truncate font-medium">{court.name}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          <span className="capitalize">{court.type}</span>
          <Badge tone={court.status === 'active' ? 'green' : 'amber'}>{court.status}</Badge>
        </div>
      </div>
      <div className="text-xs text-slate-600 sm:w-44 sm:text-sm">
        <span className="text-slate-400">Off-peak</span> {peso(court.offPeakRate)}
        <span className="mx-1 text-slate-300">·</span>
        <span className="text-slate-400">Peak</span> {peso(court.peakRate)}
      </div>
      <div className="ml-auto flex items-center">
        {canOrder && (
          <>
            <Arrow dir="up" label={`Move ${court.name} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)} />
            <Arrow dir="down" label={`Move ${court.name} down`} disabled={index === count - 1} onClick={() => onMove(index, index + 1)} />
          </>
        )}
        <Button variant="ghost" onClick={() => onEdit(court)}>
          Edit
        </Button>
        <Button variant="ghost" onClick={() => onDelete(court)}>
          Delete
        </Button>
      </div>
    </li>
  );
}

export default function Courts() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canOrder = user?.role === 'admin';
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

  // The new order shows at once; if the server refuses, the old list comes back and a message says why.
  const reorder = useMutation({
    mutationFn: (ids) => put('/courts/order', { ids }),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ['courts'] });
      const previous = qc.getQueryData(['courts']);
      const byId = new Map(previous.items.map((c) => [c._id, c]));
      qc.setQueryData(['courts'], { ...previous, items: ids.map((id) => byId.get(id)) });
      return { previous };
    },
    onError: (err, _ids, ctx) => {
      qc.setQueryData(['courts'], ctx.previous);
      toast.error(errorText(err));
    },
    onSettled: () => {
      // Everything that shows courts (schedule columns, report rows, drop-downs) follows the saved order.
      qc.invalidateQueries();
    },
  });

  const courts = data?.items ?? [];
  const ids = courts.map((c) => c._id);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const saveOrder = (next) => reorder.mutate(next.map((c) => c._id));
  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    saveOrder(arrayMove(courts, ids.indexOf(active.id), ids.indexOf(over.id)));
  };
  const onMove = (from, to) => saveOrder(moveTo(courts, from, to));
  const onDelete = (c) => window.confirm(`Delete ${c.name}?`) && remove.mutate(c._id);

  return (
    <div>
      <PageHeader title="Courts" action={<Button onClick={() => setEditing({})}>Add court</Button>} />
      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && courts.length === 0 && <EmptyState>No courts yet. Add your first court.</EmptyState>}
      {courts.length > 0 && (
        <>
          {canOrder && courts.length > 1 && (
            <p className="mb-2 text-sm text-slate-500">
              Drag a court by its handle, or use the arrows, to set the order shown on the schedule and in reports.
            </p>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
                {courts.map((c, i) => (
                  <CourtRow
                    key={c._id}
                    court={c}
                    index={i}
                    count={courts.length}
                    canOrder={canOrder}
                    onMove={onMove}
                    onEdit={setEditing}
                    onDelete={onDelete}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </>
      )}
      {editing && (
        <Modal title={editing._id ? 'Edit court' : 'Add court'} onClose={() => setEditing(null)}>
          <CourtForm court={editing._id ? editing : null} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
