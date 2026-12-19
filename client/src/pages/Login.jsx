import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/context/AuthContext';
import { Button, Field, inputClass } from '@/components/ui';
import { LIMITS } from '@/lib/limits';

const big = `${inputClass} !min-h-12 !text-base`;

const schema = z.object({
  username: z.string().trim().min(1, 'Enter your username.').max(LIMITS.loginUsername, 'That username is too long.'),
  password: z.string().min(1, 'Enter your password.').max(LIMITS.loginPassword, 'That password is too long.'),
});

// Where to go after logging in: the page the person was heading to, if the app remembered one. Only a path inside this
// app is accepted (one slash, no backslash or control characters), so a crafted link can never send someone to another site.
function nextPath(from) {
  // The control-character range in this pattern is deliberate: those characters are rejected on purpose.
  // eslint-disable-next-line no-control-regex
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || /[\\\u0000-\u001f]/.test(from)) return '/';
  if (from === '/login' || from.startsWith('/login?') || from.startsWith('/login#') || from.startsWith('/login/')) return '/';
  return from;
}

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const next = nextPath(useLocation().state?.from);
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  if (user) return <Navigate to={next} replace />;

  const onSubmit = async ({ username, password }) => {
    setServerError('');
    try {
      await login(username, password);
      navigate(next, { replace: true });
    } catch (err) {
      setServerError(err.message);
    }
  };

  return (
    <div className="on-navy flex min-h-dvh items-center justify-center bg-navy-900 p-4 pt-24">
      <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-sm space-y-5 rounded-3xl bg-white p-6 pt-0 shadow-lift sm:p-8 sm:pt-0" noValidate>
        <div className="text-center">
          <img src="/logo.png" alt="" width="112" height="112" className="mx-auto -mt-14 mb-3 h-28 w-28" />
          <h1 className="text-2xl font-extrabold">The Pickle Yard</h1>
          <p className="mt-1 text-sm text-slate-600">Log in to manage courts and bookings.</p>
        </div>
        <Field label="Username" error={errors.username?.message}>
          <input className={big} autoComplete="username" maxLength={LIMITS.loginUsername} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus aria-invalid={Boolean(errors.username)} {...register('username')} />
        </Field>
        <div>
          <label htmlFor="login-password" className="mb-1 block text-sm font-semibold text-navy-900">
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              className={`${big} pr-20`}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              maxLength={LIMITS.loginPassword}
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-1 my-auto flex h-10 min-w-16 items-center justify-center rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-slate-100"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {errors.password && <span className="mt-1 block text-xs font-medium text-red-700">{errors.password.message}</span>}
        </div>
        {serverError && (
          <p role="alert" className="rounded-xl bg-[#fde8e6] px-4 py-3 text-sm font-medium text-[#8a1f19]">
            {serverError}
          </p>
        )}
        <Button type="submit" className="w-full !min-h-12 !text-base" disabled={isSubmitting}>
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
        <p className="text-center text-sm text-slate-600">Forgot your password? Ask an admin to reset it.</p>
      </form>
    </div>
  );
}
