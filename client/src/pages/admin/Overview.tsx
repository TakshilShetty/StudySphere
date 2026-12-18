import { useQuery } from '@tanstack/react-query';
import { Users, FileStack, ShieldCheck, Flag, BookOpen } from 'lucide-react';
import { api } from '@/lib/api';
import { Page, PageHeader, Card, CardBody, Skeleton, ButtonLink, Alert } from '@/components/ui';
import { ErrorState } from '@/pages/Status';

interface Overview {
  users: Record<string, number>;
  materials: number;
  verification: Record<string, number>;
  openReports: number;
  subjects: number;
}

export function AdminOverviewPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api.get<Overview>('/admin/overview'),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;
  if (isPending) {
    return <Page><Skeleton className="mb-6 h-8 w-48" /><div className="grid gap-px rounded-lg border-1.5 border-line-strong shadow-card bg-line sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="bg-surface p-4"><Skeleton className="h-12 w-full" /></div>)}</div></Page>;
  }

  return (
    <Page>
      <PageHeader title="Administration" description="Accounts, catalogue and moderation." />

      <div className="stagger mb-8 grid gap-px overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card bg-line sm:grid-cols-2 lg:grid-cols-3">
        <Tile Icon={Users} label="Students" value={data.users.student || 0} />
        <Tile Icon={ShieldCheck} label="Senior Verifiers" value={data.users.senior || 0} verified />
        <Tile Icon={Users} label="Administrators" value={data.users.admin || 0} />
        <Tile Icon={FileStack} label="Materials" value={data.materials} />
        <Tile Icon={BookOpen} label="Active subjects" value={data.subjects} />
        <Tile Icon={Flag} label="Open reports" value={data.openReports} alert={data.openReports > 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Verification state</h2>
            <dl className="space-y-2 text-sm">
              {[
                ['Pending', data.verification.pending || 0],
                ['Resubmitted', data.verification.resubmitted || 0],
                ['Changes requested', data.verification.changes_requested || 0],
                ['Verified', data.verification.verified || 0],
                ['Rejected', data.verification.rejected || 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between gap-3 border-b border-line pb-2 last:border-0 last:pb-0">
                  <dt className="text-ink-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-2 text-sm font-semibold text-ink">Senior Verifiers</h2>
            <p className="mb-3 text-sm text-ink-muted">
              Senior accounts are created here or with <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-xs">npm run create:senior</code>.
              Public registration can never produce one.
            </p>
            <ButtonLink to="/admin/users" size="sm" variant="secondary">Manage accounts</ButtonLink>
          </CardBody>
        </Card>
      </div>

      {data.openReports > 0 && (
        <Alert tone="warn" className="mt-6" title={`${data.openReports} report(s) need attention`} action={<ButtonLink to="/admin/reports" size="sm" variant="secondary">Open reports</ButtonLink>}>
          Material auto-hidden by reports stays out of public listings until you act.
        </Alert>
      )}
    </Page>
  );
}

function Tile({ Icon, label, value, verified, alert }: { Icon: typeof Users; label: string; value: number; verified?: boolean; alert?: boolean }) {
  return (
    <div className="bg-surface p-4">
      <span className={`flex items-center gap-2 text-sm ${verified ? 'text-verified' : alert ? 'text-warn' : 'text-ink-muted'}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </span>
      <span className={`mt-1 block text-2xl font-semibold tabular-nums ${verified ? 'text-verified' : alert ? 'text-warn' : 'text-ink'}`}>{value}</span>
    </div>
  );
}
