import { useEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, LogOut } from 'lucide-react';

export const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';

export const roleLabel = (role) => (role === 'admin' ? 'Admin' : 'Staff');

export function Avatar({ name, className = 'h-10 w-10 text-sm' }) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-lime-400 font-bold text-navy-900 ${className}`}>
      {initials(name)}
    </span>
  );
}

// Your name, with a small menu for the two things that are about you: change password and log out.
// variant "full": name and role beside the avatar (desktop sidebar). "compact": the avatar alone (tablet rail).
export default function UserMenu({ user, onChangePassword, onLogout, variant = 'full' }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const compact = variant === 'compact';
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={compact ? `${user.name}, account menu` : undefined}
        className={`flex min-h-11 items-center rounded-xl text-left hover:bg-white/5 ${compact ? 'justify-center p-1.5' : 'w-full gap-3 px-2 py-2'}`}
      >
        <Avatar name={user.name} />
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
              <span className="block text-xs text-[#a9b3d1]">{roleLabel(user.role)}</span>
            </span>
            <ChevronDown size={16} className="text-[#a9b3d1]" />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute z-50 rounded-xl border border-white/10 bg-navy-800 p-1.5 shadow-lift ${compact ? 'bottom-0 left-full ml-2 w-56' : 'inset-x-0 bottom-full mb-2'}`}
        >
          <div className="px-3 py-2 text-xs text-[#a9b3d1]">
            Signed in as <span className="font-semibold text-white">{user.name}</span>
          </div>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              onChangePassword();
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-white hover:bg-white/10"
          >
            <KeyRound size={16} aria-hidden="true" /> Change password
          </button>
          <button role="menuitem" type="button" onClick={onLogout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-white hover:bg-white/10">
            <LogOut size={16} aria-hidden="true" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
