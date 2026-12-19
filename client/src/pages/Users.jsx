// Users (admin only): add staff, change a name or role, reset a forgotten password, switch accounts off.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, patch, post, put } from '@/api/client';
import { errorText, useToast } from '@/components/Toast';
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { formatShort } from '@/lib/dates';
import { Plus } from 'lucide-react';
import Intro from '@/components/Intro';
import { LIMITS } from '@/lib/limits';
import { PASSWORD_TOO_LONG, isPasswordTooLong } from '@/lib/password';

// bcrypt reads 72 bytes, not 72 characters (see lib/password.js).
const password = z.string().min(8, 'Use at least 8 characters.').refine((s) => !isPasswordTooLong(s), { message: PASSWORD_TOO_LONG });
const name = z.string().trim().min(1, 'Enter a name.').max(LIMITS.userName, `Keep the name to ${LIMITS.userName} characters or fewer.`);
const createSchema = z.object({
  name,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'At least 3 characters.')
    .max(LIMITS.username, `Keep the username to ${LIMITS.username} characters or fewer.`)
    .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only.'),
  role: z.enum(['staff', 'admin']),
  password,
});
const editSchema = z.object({ name, role: z.enum(['staff', 'admin']) });
const resetSchema = z.object({ password });

const roleHelp = 'Staff can book, take payments and see reports. Admins can also manage courts, add-ons, settings and users.';

const ErrorBanner = ({ children }) => (
  <p role="alert" className="rounded-xl bg-[#fde8e6] px-4 py-3 text-sm font-medium text-[#8a1f19]">
    {children}
  </p>
);
// Buttons at the foot of a window: stacked (main action first) on a phone, side by side from tablets up.
const FormActions = ({ children }) => <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;

function RoleSelect({ register, disabled }) {
  return (
    <select className={inputClass} disabled={disabled} {...register('role')}>
      <option value="staff">Staff</option>
      <option value="admin">Admin</option>
    </select>
  );
}

function CreateForm({ onDone }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(createSchema), defaultValues: { name: '', username: '', role: 'staff', password: '' } });
  const save = useMutation({
    mutationFn: (v) => post('/users', v),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success(`${u.name} can now log in as ${u.username}.`);
      onDone();
    },
    onError: (err) => setServerError(err.status === 409 ? 'That username is taken. Try another.' : errorText(err)),
  });
  return (
    <form onSubmit={handleSubmit((v) => { setServerError(''); save.mutate(v); })} className="space-y-4" noValidate>
      <Field label="Name" error={errors.name?.message}>
        <input className={inputClass} autoComplete="off" maxLength={LIMITS.userName} {...register('name')} />
      </Field>
      <Field label="Username" error={errors.username?.message}>
        <input className={inputClass} autoComplete="off" autoCapitalize="none" maxLength={LIMITS.username} {...register('username')} />
      </Field>
      <Field label="Role" error={errors.role?.message} hint={roleHelp}>
        <RoleSelect register={register} />
      </Field>
      <Field label="Temporary password" error={errors.password?.message} hint="Tell them this password. They can change it themselves from the menu after logging in.">
        <input type="text" className={inputClass} autoComplete="off" {...register('password')} />
      </Field>
      {serverError && <ErrorBanner>{serverError}</ErrorBanner>}
      <FormActions>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Adding…' : 'Add user'}</Button>
      </FormActions>
    </form>
  );
}

function EditForm({ user, isSelf, onDone }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(editSchema), defaultValues: { name: user.name, role: user.role } });
  const save = useMutation({
    mutationFn: (v) => put(`/users/${user._id}`, v),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success(`${u.name} updated.`);
      onDone();
    },
    onError: (err) => setServerError(errorText(err)),
  });
  return (
    <form onSubmit={handleSubmit((v) => { setServerError(''); save.mutate(v); })} className="space-y-4" noValidate>
      <Field label="Name" error={errors.name?.message}>
        <input className={inputClass} maxLength={LIMITS.userName} {...register('name')} />
      </Field>
      <Field label="Role" error={errors.role?.message} hint={isSelf ? 'You cannot change your own role. Ask another admin.' : roleHelp}>
        <RoleSelect register={register} disabled={isSelf} />
      </Field>
      {serverError && <ErrorBanner>{serverError}</ErrorBanner>}
      <FormActions>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
      </FormActions>
    </form>
  );
}

function ResetForm({ user, onDone }) {
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(resetSchema), defaultValues: { password: '' } });
  const save = useMutation({
    mutationFn: (v) => post(`/users/${user._id}/password`, v),
    onSuccess: (res) => {
      toast.success(res.message);
      onDone();
    },
    onError: (err) => setServerError(errorText(err)),
  });
  return (
    <form onSubmit={handleSubmit((v) => { setServerError(''); save.mutate(v); })} className="space-y-4" noValidate>
      <p className="text-sm text-slate-600">Choose a new password for <strong className="text-navy-900">{user.name}</strong>. Tell them what it is; they can change it after logging in.</p>
      <Field label="New password" error={errors.password?.message}>
        <input type="text" className={inputClass} autoComplete="off" {...register('password')} />
      </Field>
      {serverError && <ErrorBanner>{serverError}</ErrorBanner>}
      <FormActions>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Set password'}</Button>
      </FormActions>
    </form>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState(null); // { kind: 'create' | 'edit' | 'reset', user }
  const { data, isLoading, error } = useQuery({ queryKey: ['users'], queryFn: () => get('/users') });

  const setActive = useMutation({
    mutationFn: ({ u, isActive }) => patch(`/users/${u._id}/status`, { isActive }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success(u.isActive ? `${u.name} can log in again.` : `${u.name} is switched off and is logged out.`);
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const items = data?.items ?? [];
  const close = () => setModal(null);

  // The same three buttons, in the same places, on every row, packed against the right edge: Switch off, Edit,
  // Reset password. Your own row cannot be switched off, so its first slot stays empty and Edit and Reset password
  // still line up with the rows above and below.
  const actions = (u) => {
    const isSelf = u._id === me?._id;
    return (
      <>
        {isSelf ? (
          <span aria-hidden="true" className="hidden w-28 md:block" />
        ) : (
          <Button
            variant={u.isActive ? 'dangerOutline' : 'secondary'}
            className="md:w-28"
            disabled={setActive.isPending}
            onClick={() => (u.isActive ? window.confirm(`Switch off ${u.name}? They will be logged out right away.`) && setActive.mutate({ u, isActive: false }) : setActive.mutate({ u, isActive: true }))}
          >
            {u.isActive ? 'Switch off' : 'Switch on'}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setModal({ kind: 'edit', user: u })}>Edit</Button>
        <Button variant="secondary" onClick={() => setModal({ kind: 'reset', user: u })}>Reset password</Button>
      </>
    );
  };

  return (
    <div>
      <PageHeader title="Users" action={<Button size="lg" icon={Plus} onClick={() => setModal({ kind: 'create' })}>Add user</Button>} />
      <Intro className="-mt-2 mb-4 md:-mt-4">People who can log in. Switching someone off logs them out at once and keeps their records.</Intro>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {data && items.length === 0 && <EmptyState>No users yet.</EmptyState>}

      {items.length > 0 && (
        <DataTable
          testId="user-cards"
          rows={items}
          actions={actions}
          rowClass={(u) => (u.isActive ? '' : 'bg-slate-50 text-slate-500')}
          columns={[
            {
              key: 'name',
              header: 'Name',
              card: 'title',
              cell: (u) => (
                <span className="inline-flex flex-wrap items-center gap-2 font-semibold">
                  <span className="whitespace-nowrap">{u.name}</span>
                  {u._id === me?._id && <Badge tone="navy">You</Badge>}
                  <span className="hidden basis-full text-xs font-normal text-slate-500 md:max-lg:block">
                    {u.username} · {u.role === 'admin' ? 'Admin' : 'Staff'}
                  </span>
                </span>
              ),
            },
            { key: 'username', header: 'Username', lgOnly: true, cell: (u) => u.username },
            { key: 'role', header: 'Role', width: '7.5rem', lgOnly: true, card: 'title', cell: (u) => <Badge tone={u.role === 'admin' ? 'green' : 'slate'}>{u.role === 'admin' ? 'Admin' : 'Staff'}</Badge> },
            { key: 'status', header: 'Status', width: '7.5rem', card: 'title', cell: (u) => <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Off'}</Badge> },
            { key: 'added', header: 'Added', nowrap: true, width: '8rem', lgOnly: true, cell: (u) => (u.createdAt ? formatShort(u.createdAt.slice(0, 10)) : '-') },
          ]}
        />
      )}

      {modal?.kind === 'create' && (
        <Modal title="Add user" onClose={close}>
          <CreateForm onDone={close} />
        </Modal>
      )}
      {modal?.kind === 'edit' && (
        <Modal title={`Edit ${modal.user.name}`} onClose={close}>
          <EditForm user={modal.user} isSelf={modal.user._id === me?._id} onDone={close} />
        </Modal>
      )}
      {modal?.kind === 'reset' && (
        <Modal title="Reset password" onClose={close}>
          <ResetForm user={modal.user} onDone={close} />
        </Modal>
      )}
    </div>
  );
}
