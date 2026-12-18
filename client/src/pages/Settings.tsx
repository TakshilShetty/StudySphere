import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Sun, Moon, Monitor, LogOut, ShieldAlert } from 'lucide-react';
import { api, ApiError, setToken } from '@/lib/api';
import { Page, PageHeader, Card, CardBody, Button, Field, Input, Alert } from '@/components/ui';
import { useSession, useTheme } from '@/lib/store';
import { cn } from '@/lib/utils';

/** Settings: password, appearance and sessions. */
export function SettingsPage() {
  const navigate = useNavigate();
  const { signOut } = useSession();
  const { theme, setTheme } = useTheme();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const changePassword = useMutation({
    mutationFn: () => api.post<{ token: string }>('/auth/change-password', { currentPassword: current, newPassword: next }),
    onSuccess: (data) => {
      // The server issues a fresh token, so this device stays signed in while others are ended.
      if (data?.token) setToken(data.token);
      setMessage({ tone: 'accent', text: 'Password changed. Any other devices have been signed out.' });
      setCurrent(''); setNext(''); setConfirm(''); setErrors({});
    },
    onError: (error) => {
      if (error instanceof ApiError) { setMessage({ tone: 'danger', text: error.message }); setErrors(error.errors || {}); }
      else setMessage({ tone: 'danger', text: 'Could not change your password.' });
    },
  });

  const signOutEverywhere = useMutation({
    mutationFn: () => api.post('/auth/logout-all'),
    onSuccess: async () => { await signOut(); navigate('/login', { replace: true }); },
  });

  const mismatch = confirm.length > 0 && next !== confirm;

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Settings" />

      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}

      <div className="space-y-5">
        <Card>
          <CardBody className="space-y-4 pt-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-ink-faint" aria-hidden="true" />
              Change password
            </h2>
            <Field label="Current password" htmlFor="current-password" required error={errors.currentPassword}>
              <Input id="current-password" type="password" autoComplete="current-password" value={current}
                onChange={(e) => setCurrent(e.target.value)} invalid={!!errors.currentPassword} />
            </Field>
            <Field
              label="New password"
              htmlFor="new-password"
              required
              hint="At least 10 characters, mixing upper case, lower case, numbers and symbols."
              error={errors.newPassword}
            >
              <Input id="new-password" type="password" autoComplete="new-password" value={next}
                onChange={(e) => setNext(e.target.value)} invalid={!!errors.newPassword} />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm-password" required error={mismatch ? 'The two passwords do not match.' : undefined}>
              <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm}
                onChange={(e) => setConfirm(e.target.value)} invalid={mismatch} />
            </Field>
            <Button
              onClick={() => changePassword.mutate()}
              loading={changePassword.isPending}
              disabled={!current || !next || mismatch}
            >
              Change password
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Appearance</h2>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Theme">
              {([
                { value: 'light', label: 'Light', Icon: Sun },
                { value: 'dark', label: 'Dark', Icon: Moon },
                { value: 'system', label: 'Match my device', Icon: Monitor },
              ] as const).map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={cn(
                    'inline-flex min-h-10 items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                    theme === value ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink hover:bg-surface-sunken'
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldAlert className="h-4 w-4 text-ink-faint" aria-hidden="true" />
              Sessions
            </h2>
            <p className="mb-3 text-sm text-ink-muted">
              If you have signed in on a shared or lost device, end every session. You will need to sign in again here too.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                loading={signOutEverywhere.isPending}
                onClick={() => {
                  if (window.confirm('Sign out of every device, including this one?')) signOutEverywhere.mutate();
                }}
              >
                Sign out everywhere
              </Button>
              <Button variant="ghost" onClick={async () => { await signOut(); navigate('/', { replace: true }); }}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out of this device
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </Page>
  );
}
