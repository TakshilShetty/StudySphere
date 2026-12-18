import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Search, ShieldCheck, Ban, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { Pagination, User } from '@/lib/types';
import {
  Page, PageHeader, Card, CardBody, Button, Field, Input, Select, Alert, Badge, Skeleton, EmptyState,
} from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { useSession } from '@/lib/store';
import { formatDate } from '@/lib/utils';

/** Accounts, and the only in-app way to provision a Senior Verifier. */
export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const me = useSession((s) => s.user);
  const [role, setRole] = useState('');
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(null);

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin-users', role, query],
    queryFn: () => api.get<{ users: User[]; pagination: Pagination }>(
      `/admin/users?${role ? `role=${role}&` : ''}${query ? `q=${encodeURIComponent(query)}` : ''}`
    ),
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/admin/users/${id}`, patch),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['admin-users'] }); setMessage({ tone: 'accent', text: 'Account updated.' }); },
    onError: (err) => setMessage({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not update that account.' }),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  return (
    <Page>
      <PageHeader
        title="Users"
        description="Students register themselves. Senior Verifiers are provisioned here."
        action={<Button size="sm" onClick={() => setShowForm((v) => !v)}><UserPlus className="h-4 w-4" aria-hidden="true" />New Senior Verifier</Button>}
      />

      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}

      {showForm && <CreateSeniorForm onDone={() => { setShowForm(false); void refetch(); setMessage({ tone: 'accent', text: 'Senior Verifier created.' }); }} />}

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-48 flex-1">
          <label htmlFor="user-search" className="sr-only">Search accounts</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
            <Input id="user-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or email" className="pl-9" />
          </div>
        </div>
        <div>
          <label htmlFor="user-role" className="sr-only">Filter by role</label>
          <Select id="user-role" value={role} onChange={(e) => setRole(e.target.value)} className="w-auto">
            <option value="">All roles</option>
            <option value="student">Students</option>
            <option value="senior">Senior Verifiers</option>
            <option value="admin">Administrators</option>
          </Select>
        </div>
      </div>

      {isPending && <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}

      {data && data.users.length === 0 && <EmptyState title="No accounts match" description="Try a different search or role filter." />}

      {data && data.users.length > 0 && (
        <ul className="overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card">
          {data.users.map((user, index) => (
            <li key={user.id} className={index > 0 ? 'border-t border-line' : undefined}>
              <div className="flex flex-wrap items-center gap-3 bg-surface px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-ink">{user.name}</span>
                    <Badge tone={user.role === 'senior' ? 'verified' : user.role === 'admin' ? 'accent' : 'neutral'} className="capitalize">
                      {user.role === 'senior' ? 'Senior Verifier' : user.role}
                    </Badge>
                    {!user.isActive && <Badge tone="danger">Deactivated</Badge>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">{user.email}</p>
                  <p className="text-2xs text-ink-faint">
                    Joined {formatDate(user.createdAt)}
                    {user.department ? ` · ${user.department}` : ''}
                    {user.reputation ? ` · ${user.reputation} points` : ''}
                  </p>
                </div>

                {user.id !== me?.id && (
                  <div className="flex flex-wrap gap-2">
                    {user.role === 'student' && (
                      <Button size="sm" variant="secondary" loading={update.isPending}
                        onClick={() => { if (window.confirm(`Make ${user.name} a Senior Verifier? They will be able to verify any submission.`)) update.mutate({ id: user.id, patch: { role: 'senior' } }); }}>
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Make senior
                      </Button>
                    )}
                    {user.role === 'senior' && (
                      <Button size="sm" variant="ghost" loading={update.isPending}
                        onClick={() => { if (window.confirm(`Remove Senior Verifier access from ${user.name}? Their past decisions are kept.`)) update.mutate({ id: user.id, patch: { role: 'student' } }); }}>
                        Remove senior access
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={user.isActive ? 'ghost' : 'secondary'}
                      loading={update.isPending}
                      onClick={() => {
                        const verb = user.isActive ? 'Deactivate' : 'Reactivate';
                        if (window.confirm(`${verb} ${user.name}?${user.isActive ? ' Their sessions will end immediately.' : ''}`)) {
                          update.mutate({ id: user.id, patch: { isActive: !user.isActive } });
                        }
                      }}
                    >
                      {user.isActive ? <><Ban className="h-3.5 w-3.5" aria-hidden="true" />Deactivate</> : <><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Reactivate</>}
                    </Button>
                  </div>
                )}
                {user.id === me?.id && <Badge tone="neutral">This is you</Badge>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function CreateSeniorForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', department: '', designation: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  const create = useMutation({
    mutationFn: () => api.post('/admin/seniors', form),
    onSuccess: onDone,
    onError: (error) => {
      if (error instanceof ApiError) { setMessage(error.message); setErrors(error.errors || {}); }
      else setMessage('Could not create that account.');
    },
  });

  return (
    <Card className="mb-6">
      <CardBody className="space-y-4 pt-5">
        <h2 className="text-sm font-semibold text-ink">New Senior Verifier</h2>
        {message && <Alert tone="danger">{message}</Alert>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="senior-name" required error={errors.name}>
            <Input id="senior-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} invalid={!!errors.name} />
          </Field>
          <Field label="Email" htmlFor="new-senior-email" required error={errors.email}>
            <Input id="new-senior-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!errors.email} />
          </Field>
          <Field label="Department" htmlFor="senior-dept" error={errors.department}>
            <Input id="senior-dept" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
          </Field>
          <Field label="Designation" htmlFor="senior-designation" error={errors.designation}>
            <Input id="senior-designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
          </Field>
        </div>

        <Field
          label="Temporary password"
          htmlFor="senior-password"
          required
          error={errors.password}
          hint="At least 10 characters, mixing upper case, lower case, numbers and symbols. Ask them to change it on first sign-in."
        >
          <Input id="senior-password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} invalid={!!errors.password} />
        </Field>

        <Button onClick={() => create.mutate()} loading={create.isPending} disabled={!form.name || !form.email || !form.password}>
          Create Senior Verifier
        </Button>
      </CardBody>
    </Card>
  );
}
