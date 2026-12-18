import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GraduationCap, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useSession } from '@/lib/store';
import { ApiError } from '@/lib/api';
import { Button, Field, Input, Alert, Card, CardBody } from '@/components/ui';

/** Shared shell so the three auth screens are visually identical. */
function AuthShell({ title, subtitle, children, footer, senior }: { title: string; subtitle: string; children: React.ReactNode; footer?: React.ReactNode; senior?: boolean }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface-sunken px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to StudySphere
        </Link>

        <Card>
          <CardBody className="pt-6">
            <div className="mb-5 flex items-center gap-2">
              {senior
                ? <ShieldCheck className="h-5 w-5 text-verified" aria-hidden="true" />
                : <GraduationCap className="h-5 w-5 text-accent" aria-hidden="true" />}
              <span className="font-semibold tracking-tight text-ink">StudySphere</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
            <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </CardBody>
        </Card>

        {footer && <div className="mt-4 text-center text-sm text-ink-muted">{footer}</div>}
      </div>
    </div>
  );
}

/** Reads field errors and the message off an ApiError. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    setErrors({});
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage(error.message);
        setErrors(error.errors || {});
      } else {
        setMessage('Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return { busy, message, errors, run };
}

export function LoginPage() {
  const { user, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { busy, message, errors, run } = useSubmit();
  const [form, setForm] = useState({ email: '', password: '' });

  if (user) return <Navigate to={(location.state as { from?: string })?.from || '/dashboard'} replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const signedIn = await signIn(form.email, form.password);
      // A senior landing on the student sign-in still gets to the right place.
      if (signedIn.role === 'senior') navigate('/senior', { replace: true });
      else if (signedIn.role === 'admin') navigate('/admin', { replace: true });
      else navigate(signedIn.preferences?.completedSetup ? '/dashboard' : '/setup', { replace: true });
    });
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Use your student account."
      footer={<>No account yet? <Link to="/register" className="font-medium text-accent hover:underline">Create one</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert tone="danger">{message}</Alert>}
        <Field label="Email" htmlFor="email" error={errors.email} required>
          <Input id="email" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!errors.email} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} required>
          <Input id="password" type="password" autoComplete="current-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} invalid={!!errors.password} />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
      </form>

      <p className="mt-4 border-t border-line pt-4 text-xs text-ink-muted">
        Senior Verifier? <Link to="/senior/login" className="font-medium text-verified hover:underline">Use the senior portal</Link>.
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { user, register } = useSession();
  const navigate = useNavigate();
  const { busy, message, errors, run } = useSubmit();
  const [form, setForm] = useState({ name: '', email: '', usn: '', password: '' });

  if (user) return <Navigate to="/dashboard" replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // New accounts always go to academic setup first, so the dashboard has something to show.
    void run(async () => { await register(form); navigate('/setup', { replace: true }); });
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Students only. Senior Verifier accounts are created by an administrator."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-accent hover:underline">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert tone="danger">{message}</Alert>}
        <Field label="Full name" htmlFor="name" error={errors.name} required>
          <Input id="name" autoComplete="name" required value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} invalid={!!errors.name} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email} required>
          <Input id="email" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!errors.email} />
        </Field>
        <Field label="USN" htmlFor="usn" hint="Optional." error={errors.usn}>
          <Input id="usn" autoComplete="off" value={form.usn}
            onChange={(e) => setForm({ ...form, usn: e.target.value })} invalid={!!errors.usn} />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="At least 10 characters, mixing upper case, lower case, numbers and symbols."
          error={errors.password}
          required
        >
          <Input id="password" type="password" autoComplete="new-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} invalid={!!errors.password} />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>Create account</Button>
      </form>
    </AuthShell>
  );
}

export function SeniorLoginPage() {
  const { user, signIn } = useSession();
  const navigate = useNavigate();
  const { busy, message, errors, run } = useSubmit();
  const [form, setForm] = useState({ email: '', password: '' });

  if (user?.role === 'senior') return <Navigate to="/senior" replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await signIn(form.email, form.password, 'senior'); navigate('/senior', { replace: true }); });
  };

  return (
    <AuthShell
      senior
      title="Senior Verifier sign-in"
      subtitle="Separate portal for review accounts."
      footer={<>Student? <Link to="/login" className="font-medium text-accent hover:underline">Use the student sign-in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert tone="danger">{message}</Alert>}
        <Field label="Email" htmlFor="senior-email" error={errors.email} required>
          <Input id="senior-email" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!errors.email} />
        </Field>
        <Field label="Password" htmlFor="senior-password" error={errors.password} required>
          <Input id="senior-password" type="password" autoComplete="current-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} invalid={!!errors.password} />
        </Field>
        <Button type="submit" variant="verified" className="w-full" loading={busy}>Sign in to review</Button>
      </form>

      <p className="mt-4 border-t border-line pt-4 text-xs text-ink-muted">
        Senior accounts cannot be self-registered. Ask an administrator to provision one.
      </p>
    </AuthShell>
  );
}
