// "Share availability": pick a day, the first hour and up to six courts, see the picture, then copy, share or
// download it as a JPG to send to whoever asked. The picture shows only open and booked hours, never names.
// Its own window (wider than the app's usual dialog): two columns from tablets up, a full-height sheet on phones
// with the preview on top. Focus stays inside while it is open, Escape closes it, and focus goes back to the button.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { get } from '@/api/client';
import { errorText, useToast } from '@/components/Toast';
import { Button, FilterField, hourLabel, inputClass } from '@/components/ui';
import { addDays } from '@/lib/dates';
import { MAX_COURTS, canvasBlob, drawAvailability } from '@/lib/availabilityImage';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const dayLabel = (d, today) => {
  const base = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return d === today ? `${base} (today)` : d === addDays(today, 1) ? `${base} (tomorrow)` : base;
};
const DAYS_AHEAD = 30;
const slug = (s) => (s || 'venue').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function ShareAvailability({ date: initialDate, today, nowHour, onClose }) {
  const toast = useToast();
  const box = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // The day shown on the Schedule, unless it is in the past or more than 30 days ahead: then today.
  const [date, setDate] = useState(() => (initialDate >= today && initialDate <= addDays(today, DAYS_AHEAD) ? initialDate : today));
  const [fromHour, setFromHour] = useState(null); // null = the default for the day
  const [picked, setPicked] = useState(null); // null = the default courts
  const [headline, setHeadline] = useState('Court Availability');

  // Same cache keys as the Schedule page, so the day it already shows draws at once.
  const { data: day, error } = useQuery({
    queryKey: date === today ? ['schedule', 'today', today] : ['schedule', date, null],
    queryFn: () => get('/schedule', date === today ? {} : { date }),
  });
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings'), staleTime: 5 * 60_000 });

  // The hours you can start from: on today, from the next hour; on other days, from opening.
  const hourOptions = useMemo(() => {
    if (!day) return [];
    const { openHour, closeHour } = day.settings;
    const first = date === today ? Math.max(openHour, nowHour + 1) : openHour;
    return Array.from({ length: Math.max(closeHour - first, 0) }, (_, i) => first + i);
  }, [day, date, today, nowHour]);
  const start = fromHour != null && hourOptions.includes(fromHour) ? fromHour : (hourOptions[0] ?? day?.settings.closeHour ?? 0);

  const courts = day?.courts ?? [];
  const chosen = picked ?? courts.slice(0, MAX_COURTS).map((c) => c._id);
  const chosenInOrder = courts.filter((c) => chosen.includes(c._id)).map((c) => c._id);
  const toggle = (id) => {
    const now = new Set(chosen);
    if (now.has(id)) now.delete(id);
    else if (now.size < MAX_COURTS) now.add(id);
    setPicked([...now]);
  };

  const business = {
    venueName: settings?.venueName ?? day?.settings.venueName ?? '',
    contactNumber: settings?.contactNumber ?? '[Contact number]',
    facebookPage: settings?.facebookPage ?? '[Facebook page]',
    bookingLink: settings?.bookingLink ?? '[Booking link]',
  };

  // Draw the picture whenever a choice changes (a short pause first, so typing a headline stays smooth).
  const [image, setImage] = useState(null); // { canvas, url }
  const [drawing, setDrawing] = useState(false);
  const key = JSON.stringify([day?.date, chosenInOrder, start, headline, business]);
  useEffect(() => {
    if (!day || chosenInOrder.length === 0) {
      setImage(null);
      return undefined;
    }
    let cancelled = false;
    setDrawing(true);
    const t = setTimeout(async () => {
      try {
        const canvas = await drawAvailability({ day, courtIds: chosenInOrder, fromHour: start, headline: headline.trim(), today, business });
        const blob = await canvasBlob(canvas);
        if (cancelled) return;
        setImage({ canvas, blob, url: URL.createObjectURL(blob) });
      } catch (e) {
        if (!cancelled) toast.error(errorText(e));
      } finally {
        if (!cancelled) setDrawing(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Free each old picture once a newer one replaces it (and the last one when the window closes).
  useEffect(() => () => image && URL.revokeObjectURL(image.url), [image]);

  // Keep focus inside, Escape closes, focus returns to whatever opened the window.
  useEffect(() => {
    const opener = document.activeElement;
    box.current?.querySelector('select,input')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') closeRef.current();
      else if (e.key === 'Tab' && box.current) {
        const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!items.length) return;
        const [head, tail] = [items[0], items[items.length - 1]];
        if (e.shiftKey && document.activeElement === head) {
          e.preventDefault();
          tail.focus();
        } else if (!e.shiftKey && document.activeElement === tail) {
          e.preventDefault();
          head.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, []);

  const fileName = `${slug(business.venueName)}-availability-${date}.jpg`;
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && Boolean(navigator.clipboard?.write);
  const file = image ? new File([image.blob], fileName, { type: 'image/jpeg' }) : null;
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }));

  const download = () => {
    const a = document.createElement('a');
    a.href = image.url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
  };
  const copy = async () => {
    try {
      const png = await canvasBlob(image.canvas, 'image/png');
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': png })]);
      toast.success('Image copied. Paste it into your chat.');
    } catch {
      toast.error('Could not copy the image here. Use Download instead.');
    }
  };
  const share = async () => {
    try {
      await navigator.share({ files: [file], title: headline || 'Court Availability' });
    } catch (e) {
      if (e?.name !== 'AbortError') toast.error('Could not open sharing. Use Download instead.');
    }
  };

  // Any day from today up to 30 days ahead: people ask about next week and next month too.
  const lastDay = addDays(today, DAYS_AHEAD);
  const pickDate = (d) => {
    if (!d || d < today || d > lastDay) return;
    setDate(d);
    setFromHour(null);
  };
  const full = chosen.length >= MAX_COURTS;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/55 sm:items-center sm:p-6" onMouseDown={() => closeRef.current()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-lift outline-none sm:h-[min(44rem,calc(100dvh-3rem))] sm:max-w-[68rem] sm:rounded-2xl"
        data-testid="share-availability"
      >
        {/* Phones: title, preview and buttons, then the choices, all in one scrolling sheet.
            Tablets and up: title and choices on the left, the preview filling the right. */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto [grid-template-areas:'title'_'preview'_'choices'] md:grid-cols-[22.5rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)] md:overflow-hidden md:[grid-template-areas:'title_preview'_'choices_preview']">
          <div className="flex items-start justify-between gap-3 border-slate-200 px-5 pb-3 pt-5 [grid-area:title] md:border-r md:px-7 md:pb-0 md:pt-7">
            <div>
              <h2 id={titleId} className="text-xl font-extrabold text-navy-900">
                Share availability
              </h2>
              <p className="mt-1 text-[13px] text-slate-600">An image of open slots to send to anyone who asks. No customer names.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-navy-900 hover:bg-slate-100 md:hidden">
              <X size={20} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 border-slate-200 px-5 pb-6 pt-4 [grid-area:choices] md:overflow-y-auto md:border-r md:px-7 md:pb-7 md:pt-5">
            {/* Day: quick Today / Tomorrow beside the label, the full-width date picker under it. */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <label htmlFor={`${titleId}-day`} className="text-xs font-semibold text-slate-600">
                  Day
                </label>
                <div className="flex gap-1.5">
                  {[
                    [today, 'Today'],
                    [addDays(today, 1), 'Tomorrow'],
                  ].map(([d, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => pickDate(d)}
                      aria-pressed={date === d}
                      className={`h-8 rounded-full px-3 text-xs font-semibold ring-1 ring-inset transition-colors pointer-coarse:h-9 ${
                        date === d ? 'bg-brand-50 text-brand-800 ring-brand-500' : 'bg-white text-navy-900 ring-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id={`${titleId}-day`}
                type="date"
                className={inputClass}
                value={date}
                min={today}
                max={lastDay}
                onChange={(e) => pickDate(e.target.value)}
                data-testid="share-day"
              />
              <span className="mt-1.5 block text-xs text-slate-600">{dayLabel(date, today)} · up to 30 days ahead</span>
            </div>
            <FilterField label="Starting from">
              <select className={inputClass} value={start} onChange={(e) => setFromHour(Number(e.target.value))} disabled={!hourOptions.length} data-testid="share-from">
                {hourOptions.length === 0 && <option value={start}>No hours left today</option>}
                {hourOptions.map((h, i) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                    {i === 0 && date === today ? ' (the next hour)' : ''}
                  </option>
                ))}
              </select>
            </FilterField>
            {/* Courts: compact toggle buttons, like the court buttons on the Schedule, three to a row. */}
            <fieldset>
              <div className="mb-2 flex items-center justify-between gap-3">
                <legend className="float-left text-xs font-semibold text-slate-600">Courts in the image</legend>
                <span className="flex items-center gap-3 text-xs text-slate-600">
                  <span aria-live="polite" data-testid="share-count">
                    {chosen.length} of {Math.min(MAX_COURTS, courts.length)} picked
                  </span>
                  {chosen.length > 0 && (
                    <button type="button" onClick={() => setPicked([])} className="font-semibold text-brand-700 hover:underline">
                      Clear
                    </button>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {courts.map((c) => {
                  const on = chosen.includes(c._id);
                  const blocked = !on && full;
                  return (
                    <button
                      key={c._id}
                      type="button"
                      aria-pressed={on}
                      disabled={blocked}
                      onClick={() => toggle(c._id)}
                      className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-full px-2 text-[13px] font-medium ring-inset transition-colors pointer-coarse:h-11 ${
                        on
                          ? 'bg-brand-50 text-brand-800 ring-[1.5px] ring-brand-500'
                          : 'bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:ring-slate-200 disabled:hover:bg-white'
                      }`}
                    >
                      {on && <Check size={14} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />}
                      <span className="truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-600">Up to 6 courts per image, so it stays readable on a phone.</p>
            </fieldset>
            <FilterField label="Headline">
              <input className={inputClass} value={headline} maxLength={40} onChange={(e) => setHeadline(e.target.value)} data-testid="share-headline" />
            </FilterField>
          </div>

          <div className="flex flex-col gap-4 bg-canvas p-4 [grid-area:preview] md:min-h-0 md:p-7">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-semibold text-slate-600" aria-live="polite">
                {error ? 'Could not load this day.' : image ? `Preview · ${image.canvas.width} × ${image.canvas.height} JPG` : chosenInOrder.length === 0 ? 'Pick at least one court.' : 'Making the image…'}
              </span>
              <button type="button" onClick={onClose} aria-label="Close" className="hidden h-10 w-10 items-center justify-center rounded-xl text-navy-900 hover:bg-slate-200/60 md:flex">
                <X size={20} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-h-[12rem] items-center justify-center md:min-h-0 md:flex-1">
              {image && (
                <img
                  src={image.url}
                  alt={`Court availability for ${dayLabel(date, today)}, from ${hourLabel(start)}`}
                  className={`max-h-[52dvh] max-w-full rounded-xl object-contain shadow-[0_8px_24px_rgb(14_26_61/0.18)] transition-opacity md:max-h-full ${drawing ? 'opacity-70' : ''}`}
                  data-testid="share-preview"
                />
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {canCopy && (
                <Button variant="secondary" size="lg" icon={Copy} onClick={copy} disabled={!image}>
                  Copy image
                </Button>
              )}
              {canShare && (
                <Button variant="secondary" size="lg" icon={Share2} onClick={share} disabled={!image}>
                  Share…
                </Button>
              )}
              <Button size="lg" icon={Download} onClick={download} disabled={!image} data-testid="share-download">
                Download JPG
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
