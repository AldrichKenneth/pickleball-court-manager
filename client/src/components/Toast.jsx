// Short messages that appear in the corner and fade on their own: "Booked PB-20261220-001", "Court is in use".
// Use anywhere with: const toast = useToast(); toast.success('Saved.'); toast.error(err.message);
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback((tone, text) => {
    const id = nextId.current++;
    // identical message twice in a row: keep one instead of stacking copies
    setItems((list) => [...list.filter((t) => !(t.text === text && t.tone === tone)), { id, tone, text }].slice(-4));
    return id;
  }, []);

  const api = useMemo(() => ({ success: (text) => show('success', text), error: (text) => show('error', text), dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end" aria-live="polite" data-testid="toasts">
        {items.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), toast.tone === 'error' ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);
  const isError = toast.tone === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
        isError ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-900'
      }`}
    >
      <span aria-hidden="true" className="mt-0.5 font-bold">
        {isError ? '!' : '✓'}
      </span>
      <span className="flex-1">{toast.text}</span>
      <button type="button" onClick={() => onDismiss(toast.id)} className="-m-1 rounded p-1 opacity-60 hover:opacity-100" aria-label="Dismiss message">
        ✕
      </button>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>.');
  return ctx;
}

// Turns an API error into one readable sentence: the field messages if there are any, else the main message.
export function errorText(err) {
  if (err?.errors?.length) return [...new Set(err.errors.map((e) => e.message))].join(' ');
  return err?.message || 'Something went wrong. Please try again.';
}
