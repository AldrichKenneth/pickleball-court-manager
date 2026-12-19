// Settings (admin only): business details (printed on receipts and the availability image), opening hours and peak hours.
// Changing these affects new bookings only; existing slots keep the price they were booked at.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, put } from '@/api/client';
import { errorText, useToast } from '@/components/Toast';
import { Button, ErrorState, Field, Loading, PageHeader, hourLabel, inputClass } from '@/components/ui';
import Intro from '@/components/Intro';
import { LIMITS } from '@/lib/limits';

const hour = (max) =>
  z.coerce.number({ error: 'Enter an hour.' }).int('Use a whole number.').min(0, 'Use 0 to ' + max).max(max, 'Use 0 to ' + max);

// A required one-line detail, as the server checks it (1–120 characters).
const detail = (what) => z.string().trim().min(1, `Enter ${what}.`).max(120, `Keep ${what} under 120 characters.`);
const DETAILS = ['venueName', 'venueAddress', 'contactNumber', 'facebookPage', 'bookingLink'];

const schema = z
  .object({
    venueName: z.string().trim().min(1, 'Enter a venue name.').max(120, 'Keep the venue name under 120 characters.'),
    venueAddress: detail('the address'),
    contactNumber: detail('a contact number'),
    facebookPage: detail('the Facebook page'),
    bookingLink: detail('a booking link'),
    openHour: hour(23),
    closeHour: hour(24),
    peakStartHour: hour(23),
    peakEndHour: hour(24),
  })
  .refine((s) => s.openHour < s.closeHour, { path: ['closeHour'], message: 'Closing must be after opening.' })
  .refine((s) => s.peakStartHour < s.peakEndHour, { path: ['peakEndHour'], message: 'Peak end must be after peak start.' });

// "6:00 AM" for each whole hour. 24 is the end of the day, so it reads as midnight.
const clock = (h) => `${((h + 11) % 12) + 1}:00 ${h % 24 < 12 ? 'AM' : 'PM'}${h === 24 ? ' (midnight)' : ''}`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// A drop-down of times. Times that would make the range backwards are greyed out, and the form still checks on save.
function TimeSelect({ label, error, hint, from, to, notAfter, notBefore, ...rest }) {
  return (
    <Field label={label} error={error} hint={hint}>
      <select className={inputClass} {...rest}>
        {range(from, to).map((h) => (
          <option key={h} value={h} disabled={(notBefore !== undefined && h <= notBefore) || (notAfter !== undefined && h >= notAfter)}>
            {clock(h)}
          </option>
        ))}
      </select>
    </Field>
  );
}

export default function Settings() {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');

  const { data, isLoading, error } = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings') });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(schema),
    values: data && {
      ...Object.fromEntries(DETAILS.map((k) => [k, data[k] ?? ''])),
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
      qc.invalidateQueries({ queryKey: ['settings'] });
      setServerError('');
      toast.success('Settings saved.');
    },
    onError: (err) => setServerError(errorText(err)),
  });

  // Live summary under the form, so the numbers are easy to sanity-check.
  const [open, close, pStart, pEnd] = watch(['openHour', 'closeHour', 'peakStartHour', 'peakEndHour']).map(Number);
  const valid = [open, close, pStart, pEnd].every(Number.isInteger) && open < close && pStart < pEnd;

  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;

  const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-card sm:p-6';
  const hint = 'text-sm text-slate-600';

  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <Intro className="-mt-2 mb-4 md:-mt-4">Changes apply to new bookings. Bookings already made keep the price they were booked at.</Intro>
      <form
        onSubmit={handleSubmit((v) => {
          setServerError('');
          save.mutate(v);
        })}
        className="space-y-4"
      >
        <fieldset className={card}>
          <legend className="float-left mb-1 w-full p-0 text-base font-bold">Business details</legend>
          <p className={`${hint} clear-both mb-4`}>Shown on printed receipts and on the availability image.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Venue name" error={errors.venueName?.message}>
                <input className={inputClass} autoComplete="organization" maxLength={LIMITS.settingsDetail} {...register('venueName')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Address" error={errors.venueAddress?.message}>
                <input className={inputClass} autoComplete="street-address" maxLength={LIMITS.settingsDetail} {...register('venueAddress')} />
              </Field>
            </div>
            <Field label="Contact number" error={errors.contactNumber?.message}>
              <input className={inputClass} type="tel" autoComplete="tel" maxLength={LIMITS.settingsDetail} {...register('contactNumber')} />
            </Field>
            <Field label="Facebook page" error={errors.facebookPage?.message}>
              <input className={inputClass} autoComplete="url" maxLength={LIMITS.settingsDetail} {...register('facebookPage')} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Booking link" error={errors.bookingLink?.message}>
                <input className={inputClass} autoComplete="url" maxLength={LIMITS.settingsDetail} {...register('bookingLink')} />
              </Field>
            </div>
          </div>
        </fieldset>

        <fieldset className={card}>
          <legend className="float-left mb-1 w-full p-0 text-base font-bold">Operating hours</legend>
          <p className={`${hint} clear-both mb-4`}>Choose the times from the lists. The last booking starts one hour before closing.</p>
          <div className="grid grid-cols-2 gap-4">
            <TimeSelect label="Opens at" error={errors.openHour?.message} from={0} to={23} {...register('openHour')} />
            <TimeSelect label="Closes at" error={errors.closeHour?.message} from={1} to={24} notBefore={open} {...register('closeHour')} />
          </div>
        </fieldset>

        <fieldset className={card}>
          <legend className="float-left mb-1 w-full p-0 text-base font-bold">Peak hours</legend>
          <p className={`${hint} clear-both mb-4`}>Hours inside this range use each court&apos;s peak rate.</p>
          <div className="grid grid-cols-2 gap-4">
            <TimeSelect label="Peak starts at" error={errors.peakStartHour?.message} from={0} to={23} {...register('peakStartHour')} />
            <TimeSelect label="Peak ends at" error={errors.peakEndHour?.message} from={1} to={24} notBefore={pStart} {...register('peakEndHour')} />
          </div>
        </fieldset>

        {valid && (
          <p className="rounded-2xl bg-brand-50 px-5 py-4 text-sm text-navy-900" data-testid="settings-summary">
            Open <b>{hourLabel(open)}</b> to <b>{hourLabel(close)}</b>. The last booking starts at {hourLabel(close - 1)}. Peak rates apply{' '}
            <b>{hourLabel(pStart)}</b> to <b>{hourLabel(pEnd)}</b>.
          </p>
        )}

        {serverError && (
          <p role="alert" className="whitespace-pre-line break-words rounded-xl bg-[#fde8e6] px-4 py-3 text-sm font-medium text-[#8a1f19]" data-testid="settings-error">
            {serverError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="w-full sm:w-auto" disabled={save.isPending || !isDirty}>
            {save.isPending ? 'Saving…' : 'Save settings'}
          </Button>
          {isDirty && !save.isPending && <span className="text-sm text-slate-600">You have changes that are not saved yet.</span>}
        </div>
      </form>
    </div>
  );
}
