import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Award, Settings2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { User } from '@/lib/types';
import { Page, PageHeader, Card, CardBody, Button, Field, Input, Alert, Badge, DetailRow, ButtonLink } from '@/components/ui';
import { useSession } from '@/lib/store';
import { formatDate, yearLabel } from '@/lib/utils';

/** Profile. Role, reputation and account state are shown but never editable here. */
export function ProfilePage() {
  const { user, setUser } = useSession();
  const queryClient = useQueryClient();
  const [name, setName] = useState(user?.name || '');
  const [usn, setUsn] = useState(user?.usn || '');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: counts } = useQuery({
    queryKey: ['my-uploads', 'counts'],
    queryFn: () => api.get<{ counts: Record<string, number> }>('/materials/mine?limit=1'),
  });

  const save = useMutation({
    mutationFn: () => api.patch<{ user: User }>('/auth/me', { name, usn }),
    onSuccess: (data) => {
      setUser(data.user);
      setMessage('Profile updated.');
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) { setMessage(error.message); setErrors(error.errors || {}); }
      else setMessage('Could not save your profile.');
    },
  });

  const prefs = user?.preferences;
  const groupLabel = typeof prefs?.group === 'object' && prefs.group ? prefs.group.label : null;

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Profile" description="Your account details." />

      {message && <Alert tone={errors && Object.keys(errors).length ? 'danger' : 'accent'} className="mb-4">{message}</Alert>}

      <div className="space-y-5">
        <Card>
          <CardBody className="space-y-4 pt-5">
            <h2 className="text-sm font-semibold text-ink">Your details</h2>
            <Field label="Full name" htmlFor="profile-name" required error={errors.name}>
              <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
            </Field>
            <Field label="USN" htmlFor="profile-usn" hint="Optional." error={errors.usn}>
              <Input id="profile-usn" value={usn} onChange={(e) => setUsn(e.target.value)} invalid={!!errors.usn} />
            </Field>
            <Field label="Email" htmlFor="profile-email" hint="Contact an administrator to change your email.">
              <Input id="profile-email" value={user?.email || ''} readOnly disabled />
            </Field>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={name.trim().length < 2}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-2 text-sm font-semibold text-ink">Account</h2>
            <dl className="divide-y divide-line">
              <DetailRow label="Role">
                <Badge tone={user?.role === 'senior' ? 'verified' : user?.role === 'admin' ? 'accent' : 'neutral'} className="capitalize">
                  {user?.role === 'senior' ? 'Senior Verifier' : user?.role}
                </Badge>
              </DetailRow>
              <DetailRow label="Contributor badge">
                <span className="inline-flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                  {user?.badge || 'Newcomer'}
                  <span className="text-ink-muted">({user?.reputation || 0} points)</span>
                </span>
              </DetailRow>
              <DetailRow label="Uploads">
                {Object.values(counts?.counts || {}).reduce((a, b) => a + b, 0)}
                {counts?.counts.verified ? <span className="ml-1 text-verified">({counts.counts.verified} verified)</span> : null}
              </DetailRow>
              <DetailRow label="Joined">{formatDate(user?.createdAt)}</DetailRow>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink">Academic details</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {prefs?.completedSetup
                    ? [groupLabel, yearLabel(prefs.yearOfStudy), prefs.semester ? `Semester ${prefs.semester}` : null].filter(Boolean).join(' · ')
                    : 'Not set up yet. Your dashboard will stay empty until you choose a year and branch.'}
                </p>
                {!!prefs?.electives?.length && (
                  <p className="mt-1 text-xs text-ink-faint">{prefs.electives.length} elective choice(s) saved.</p>
                )}
              </div>
              <ButtonLink to="/setup" variant="secondary" size="sm">
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                Change
              </ButtonLink>
            </div>
          </CardBody>
        </Card>

        <p className="text-xs text-ink-faint">
          Looking for passwords, theme or sessions? Those live in <Link to="/settings" className="font-medium text-accent underline">Settings</Link>.
        </p>
      </div>
    </Page>
  );
}
