// Settings (admin only): venue name, opening hours and peak hours.
// Changing these affects new bookings only; existing slots keep the price they were booked at.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, put } from '@/api/client';
import { Button, Field, PageHeader, hourLabel, inputClass } from '@/components/ui';

const hour = (max) =>
  z.coerce.number({ error: 'Enter an hour.' }).int('Use a whole number.').min(0, 'Use 0 to ' + max).max(max, 'Use 0 to ' + max);

const schema = z
  .object({
    venueName: z.string().trim().min(1, 'Enter a venue name.'),
    openHour: hour(23),
    closeHour: hour(24),
    peakStartHour: hour(23),
    peakEndHour: hour(24),
  })
  .refine((s) => s.openHour < s.closeHour, { path: ['closeHour'], message: 'Closing must be after opening.' })
  .refine((s) => s.peakStartHour < s.peakEndHour, { path: ['peakEndHour'], message: 'Peak end must be after peak start.' });

export default function Settings() {
  const qc = useQueryClient();
  const [serverError, setServerError] = useState('');
  const [saved, setSaved] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings') });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(schema),
    values: data && {
      venueName: data.venueName,
      openHour: data.openHour,
      closeHour: data.closeHour,
      peakStartHour: data.peakStartHour,
      peakEndHour: data.peakEndHour,
    },
  });

  const save = useMutation({
    mutationFn: (values) => put('/settings', values),
    onSuccess: (updated) => {
      qc.setQueryData(['settings'], updated);
      setServerError('');
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
    onError: (err) => {
      setSaved(false);
      setServerError(err.message);
    },
  });

  // Live summary under the form, so the numbers are easy to sanity-check.
  const [open, close, pStart, pEnd] = watch(['openHour', 'closeHour', 'peakStartHour', 'peakEndHour']).map(Number);
  const valid = [open, close, pStart, pEnd].every(Number.isInteger) && open < close && pStart < pEnd;

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;

  return (
    <div className="max-w-xl">
      <PageHeader title="Settings" />
      <form
        onSubmit={handleSubmit((v) => {
          setSaved(false);
          setServerError('');
          save.mutate(v);
        })}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
      >
        <Field label="Venue name" error={errors.venueName?.message}>
          <input className={inputClass} {...register('venueName')} />
        </Field>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-slate-800">Operating hours</legend>
          <p className="text-xs text-slate-500">24-hour clock. For example 6 = 6 AM, 22 = 10 PM. Use 24 for midnight closing.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opens at (hour)" error={errors.openHour?.message}>
              <input className={inputClass} inputMode="numeric" {...register('openHour')} />
            </Field>
            <Field label="Closes at (hour)" error={errors.closeHour?.message}>
              <input className={inputClass} inputMode="numeric" {...register('closeHour')} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-slate-800">Peak hours</legend>
          <p className="text-xs text-slate-500">Hours inside this range use each court&apos;s peak rate.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Peak starts at (hour)" error={errors.peakStartHour?.message}>
              <input className={inputClass} inputMode="numeric" {...register('peakStartHour')} />
            </Field>
            <Field label="Peak ends at (hour)" error={errors.peakEndHour?.message}>
              <input className={inputClass} inputMode="numeric" {...register('peakEndHour')} />
            </Field>
          </div>
        </fieldset>

        {valid && (
          <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">
            Open {hourLabel(open)} to {hourLabel(close)}. The last booking starts at {hourLabel(close - 1)}. Peak rate applies{' '}
            {hourLabel(pStart)} to {hourLabel(pEnd)}.
          </div>
        )}

        {serverError && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
        {saved && <p className="rounded-md bg-green-50 p-2 text-sm text-green-800">Settings saved.</p>}

        <Button type="submit" disabled={save.isPending || !isDirty}>
          {save.isPending ? 'Saving…' : 'Save settings'}
        </Button>
      </form>
    </div>
  );
}
