// Courts: list, add/edit/delete, and (admin) drag to choose the order courts appear in everywhere.
//   TanStack Query  -> loads the list and refreshes it after changes
//   React Hook Form + Zod -> the form and its validation messages
//   dnd-kit -> drag and drop with mouse, touch and keyboard; the arrow buttons do the same without dragging
import { useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { useAuth } from '@/context/AuthContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, post, put, del } from '@/api/client';
import { Badge, Button, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass, peso } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';
import { Plus } from 'lucide-react';
import Intro from '@/components/Intro';
import { LIMITS } from '@/lib/limits';

const pesos = z.coerce.number({ error: 'Enter an amount.' }).int('Use whole pesos.').min(0, 'Cannot be negative.');
const schema = z.object({
  name: z.string().trim().min(1, 'Enter a court name.').max(LIMITS.courtName, `Keep the court name to ${LIMITS.courtName} characters or fewer.`),
  type: z.enum(['indoor', 'outdoor']),
  status: z.enum(['active', 'maintenance']),
  offPeakRate: pesos,
  peakRate: pesos,
});

const blank = { name: '', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 400 };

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
        <input className={inputClass} autoComplete="off" maxLength={LIMITS.courtName} {...register('name')} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type">
          <select className={inputClass} {...register('type')}>
            <option value="outdoor">Outdoor</option>
            <option value="indoor">Indoor</option>
          </select>
        </Field>
        <Field label="Status" hint="Courts under maintenance cannot be booked.">
          <select className={inputClass} {...register('status')}>
            <option value="active">Active</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </Field>
        <Field label="Off-peak rate (₱/hr)" error={errors.offPeakRate?.message}>
          <input className={inputClass} inputMode="numeric" {...register('offPeakRate')} />
        </Field>
        <Field label="Peak rate (₱/hr)" error={errors.peakRate?.message} hint="Peak hours are set in Settings.">
          <input className={inputClass} inputMode="numeric" {...register('peakRate')} />
        </Field>
      </div>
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
      className="flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-xl text-slate-500 hover:bg-slate-100 hover:text-navy-900 active:cursor-grabbing pointer-coarse:w-11"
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
      className="flex h-11 w-9 items-center justify-center text-slate-600 last:rounded-r-xl hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent pointer-coarse:w-11"
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={dir === 'up' ? 'M5 12l5-5 5 5' : 'M5 8l5 5 5-5'} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

// A rate as a small label over the amount, so the two rates line up in columns from one court to the next.
const Rate = ({ label, value }) => (
  <div className="min-w-0">
    <div className="text-xs font-medium text-slate-500">{label}</div>
    <div className="whitespace-nowrap text-base">
      <span className="num font-bold text-navy-900">{peso(value)}</span>
      <span className="text-sm text-slate-500"> /hr</span>
    </div>
  </div>
);

// Phones and tablets: a card in three rows (order, name and status; the two rates side by side; the buttons).
// From 1024px: one row that lines up down the list. The court name takes the free room; status, the two rates and the
// buttons are fixed widths kept together on the right, so nothing floats in the middle of the row.
function CourtRow({ court, index, count, canOrder, onMove, onEdit, onDelete }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: court._id,
    disabled: !canOrder,
  });
  const active = court.status === 'active';
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`grid items-center gap-x-4 gap-y-4 rounded-2xl border bg-white p-4 shadow-card lg:grid-cols-[auto_minmax(0,1fr)_8.5rem_8.5rem_8.5rem_auto] lg:gap-x-8 lg:px-5 lg:py-4 ${
        canOrder ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'
      } ${
        isDragging ? 'relative z-10 border-brand-600 shadow-lift' : 'border-slate-200'
      }`}
      data-testid="court-row"
    >
      {canOrder ? (
        <div className="flex shrink-0 items-center rounded-xl bg-slate-50 ring-1 ring-slate-200">
          <Grip aria-label={`Drag to move ${court.name}`} {...attributes} {...listeners} />
          <div className="flex">
            <Arrow dir="up" label={`Move ${court.name} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)} />
            <Arrow dir="down" label={`Move ${court.name} down`} disabled={index === count - 1} onClick={() => onMove(index, index + 1)} />
          </div>
        </div>
      ) : (
        <span className="hidden lg:block" />
      )}
      <div className="min-w-0">
        <div className="truncate text-base font-bold text-navy-900">{court.name}</div>
        <div className="text-sm capitalize text-slate-600">{court.type}</div>
      </div>
      <div className="shrink-0">
        <Badge tone={active ? 'green' : 'amber'}>{active ? 'Active' : 'Maintenance'}</Badge>
      </div>
      <div className="col-span-full grid grid-cols-2 gap-4 lg:contents">
        <Rate label="Off-peak" value={court.offPeakRate} />
        <Rate label="Peak" value={court.peakRate} />
      </div>
      <div className="col-span-full flex justify-end gap-2 border-t border-slate-100 pt-4 lg:col-span-1 lg:border-0 lg:pt-0">
        <Button variant="secondary" onClick={() => onEdit(court)}>
          Edit
        </Button>
        <Button variant="dangerOutline" onClick={() => onDelete(court)}>
          Delete
        </Button>
      </div>
    </li>
  );
}

// Up and down only, never past the first or last row; the page scrolls only up and down while dragging.
const DRAG_LIMITS = [restrictToVerticalAxis, restrictToParentElement];
const AUTO_SCROLL = { threshold: { x: 0, y: 0.2 } };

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
      <PageHeader
        title="Courts"
        sub={courts.length > 0 ? `${courts.length} ${courts.length === 1 ? 'court' : 'courts'}` : undefined}
        action={<Button size="lg" icon={Plus} onClick={() => setEditing({})}>Add court</Button>}
      />
      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && courts.length === 0 && (
        <EmptyState action={<Button size="lg" icon={Plus} onClick={() => setEditing({})}>Add court</Button>}>No courts yet. Add your first court.</EmptyState>
      )}
      {courts.length > 0 && (
        <>
          {canOrder && courts.length > 1 && (
            <Intro>Drag a court by its handle, or use the arrows, to set its order on the schedule and in reports.</Intro>
          )}
          {/* The dragged row stays inside the list, so holding it at the screen edge scrolls only to the end
              of the page instead of pushing the page longer and longer. */}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={DRAG_LIMITS}
            autoScroll={AUTO_SCROLL}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ul className="space-y-3">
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
