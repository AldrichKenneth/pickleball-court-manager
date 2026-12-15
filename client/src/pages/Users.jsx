// Users (admin only): add staff, change a name or role, reset a forgotten password, switch accounts off.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { get, patch, post, put } from '@/api/client';
import { errorText, useToast } from '@/components/Toast';
import { Badge, Button, EmptyState, ErrorState, Field, Loading, Modal, PageHeader, inputClass } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { formatShort } from '@/lib/dates';

const password = z.string().min(8, 'Use at least 8 characters.').max(72, 'Use at most 72 characters.');
const createSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'At least 3 characters.')
    .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only.'),
  role: z.enum(['staff', 'admin']),
  password,
});
const editSchema = z.object({ name: z.string().trim().min(1, 'Enter a name.'), role: z.enum(['staff', 'admin']) });
const resetSchema = z.object({ password });

const roleHelp = 'Staff can book, take payments and see reports. Admins can also manage courts, add-ons, settings and users.';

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
        <input className={inputClass} autoComplete="off" {...register('name')} />
      </Field>
      <Field label="Username" error={errors.username?.message}>
        <input className={inputClass} autoComplete="off" autoCapitalize="none" {...register('username')} />
      </Field>
      <Field label="Role" error={errors.role?.message}>
        <RoleSelect register={register} />
      </Field>
      <p className="-mt-2 text-xs text-slate-500">{roleHelp}</p>
      <Field label="Temporary password" error={errors.password?.message}>
        <input type="text" className={inputClass} autoComplete="off" {...register('password')} />
      </Field>
      <p className="-mt-2 text-xs text-slate-500">Tell them this password. They can change it themselves from the menu after logging in.</p>
      {serverError && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Adding…' : 'Add user'}</Button>
      </div>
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
        <input className={inputClass} {...register('name')} />
      </Field>
      <Field label="Role" error={errors.role?.message}>
        <RoleSelect register={register} disabled={isSelf} />
      </Field>
      <p className="-mt-2 text-xs text-slate-500">{isSelf ? 'You cannot change your own role. Ask another admin.' : roleHelp}</p>
      {serverError && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
      </div>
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
      <p className="text-sm text-slate-600">Choose a new password for <strong>{user.name}</strong>. Tell them what it is; they can change it after logging in.</p>
      <Field label="New password" error={errors.password?.message}>
        <input type="text" className={inputClass} autoComplete="off" {...register('password')} />
      </Field>
      {serverError && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{serverError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Set password'}</Button>
      </div>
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

  const actions = (u, isSelf) => (
    <>
      <Button variant="ghost" onClick={() => setModal({ kind: 'edit', user: u })}>Edit</Button>
      <Button variant="ghost" onClick={() => setModal({ kind: 'reset', user: u })}>Reset password</Button>
      {!isSelf && (
        <Button
          variant="ghost"
          disabled={setActive.isPending}
          onClick={() => (u.isActive ? window.confirm(`Switch off ${u.name}? They will be logged out right away.`) && setActive.mutate({ u, isActive: false }) : setActive.mutate({ u, isActive: true }))}
        >
          {u.isActive ? 'Switch off' : 'Switch on'}
        </Button>
      )}
    </>
  );


  return (
    <div>
      <PageHeader title="Users" action={<Button onClick={() => setModal({ kind: 'create' })}>+ Add user</Button>} />
      <p className="-mt-3 mb-5 max-w-2xl text-sm text-slate-500">
        People who can log in. Switching someone off logs them out straight away and keeps everything they did on record.
      </p>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {data && items.length === 0 && <EmptyState>No users yet.</EmptyState>}

      {items.length > 0 && (
        <ul className="space-y-3 md:hidden" data-testid="user-cards">
          {items.map((u) => {
            const isSelf = u._id === me?._id;
            return (
              <li key={u._id} className={`rounded-lg border border-slate-200 p-4 ${u.isActive ? 'bg-white' : 'bg-slate-50 text-slate-500'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {u.name} {isSelf && <span className="text-xs font-normal text-slate-500">(you)</span>}
                    </div>
                    <div className="text-sm text-slate-500">{u.username}</div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Badge tone={u.role === 'admin' ? 'green' : 'slate'}>{u.role === 'admin' ? 'Admin' : 'Staff'}</Badge>
                    <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Off'}</Badge>
                  </div>
                </div>
                <div className="-mx-3 mt-2 flex flex-wrap">{actions(u, isSelf)}</div>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > 0 && (
        <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((u) => {
                const isSelf = u._id === me?._id;
                return (
                  <tr key={u._id} className={u.isActive ? '' : 'bg-slate-50 text-slate-500'}>
                    <td className="px-4 py-3 font-medium">
                      {u.name} {isSelf && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
                    </td>
                    <td className="px-4 py-3">{u.username}</td>
                    <td className="px-4 py-3">
                      <Badge tone={u.role === 'admin' ? 'green' : 'slate'}>{u.role === 'admin' ? 'Admin' : 'Staff'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Off'}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{u.createdAt ? formatShort(u.createdAt.slice(0, 10)) : '-'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{actions(u, isSelf)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
