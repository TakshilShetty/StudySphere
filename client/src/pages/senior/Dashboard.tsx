import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, ShieldCheck, XCircle, AlertTriangle, Clock, ArrowRight } from 'lucide-react';
import { api } from '@/lib/api';
import type { VerificationRecord } from '@/lib/types';
import { Page, PageHeader, Card, CardBody, Badge, Skeleton, ButtonLink, Alert } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { useSession } from '@/lib/store';
import { cn, formatRelative, pluralize } from '@/lib/utils';

interface SeniorDashboard {
  queueCounts: Record<string, number>;
  myDecisions: Record<string, number>;
  recent: VerificationRecord[];
  oldestWaiting: { id: string; title: string; subjectName: string; unitNumber: number; waitingSince: string } | null;
}

export function SeniorDashboardPage() {
  const user = useSession((s) => s.user);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['senior-dashboard'],
    queryFn: () => api.get<SeniorDashboard>('/senior/dashboard'),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  if (isPending) {
    return (
      <Page>
        <Skeleton className="mb-6 h-8 w-64" />
        <div className="grid gap-px rounded-lg border-1.5 border-line-strong shadow-card bg-line sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="bg-surface p-4"><Skeleton className="h-12 w-full" /></div>)}
        </div>
      </Page>
    );
  }

  const waiting = (data.queueCounts.pending || 0) + (data.queueCounts.resubmitted || 0);

  return (
    <Page>
      <PageHeader
        title={`Welcome, ${user?.name?.split(' ')[0] || 'reviewer'}`}
        description={waiting ? `${pluralize(waiting, 'submission')} waiting for review.` : 'The review queue is empty.'}
        action={waiting > 0 && <ButtonLink to="/senior/queue" variant="verified" size="sm">Open the queue<ArrowRight className="h-4 w-4" aria-hidden="true" /></ButtonLink>}
      />

      {data.oldestWaiting && (
        <Alert
          tone="warn"
          title="Longest wait"
          className="mb-6"
          action={<ButtonLink to={`/senior/materials/${data.oldestWaiting.id}`} size="sm" variant="secondary">Review it</ButtonLink>}
        >
          “{data.oldestWaiting.title}” ({data.oldestWaiting.subjectName}, Unit {data.oldestWaiting.unitNumber}) has been waiting since {formatRelative(data.oldestWaiting.waitingSince)}.
        </Alert>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-faint">Review queue</h2>
        <div className="stagger grid gap-px overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card bg-line sm:grid-cols-2 lg:grid-cols-4">
          <QueueTile to="/senior/queue?status=pending" Icon={Inbox} label="Pending" value={data.queueCounts.pending || 0} highlight />
          <QueueTile to="/senior/queue?status=resubmitted" Icon={Clock} label="Resubmitted" value={data.queueCounts.resubmitted || 0} highlight />
          <QueueTile to="/senior/queue?status=changes_requested" Icon={AlertTriangle} label="Awaiting the uploader" value={data.queueCounts.changes_requested || 0} />
          <QueueTile to="/senior/queue?status=verified" Icon={ShieldCheck} label="Verified" value={data.queueCounts.verified || 0} verified />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Your decisions</h2>
            <dl className="space-y-2">
              <DecisionRow Icon={ShieldCheck} label="Verified" value={data.myDecisions.verified || 0} tone="verified" />
              <DecisionRow Icon={AlertTriangle} label="Changes requested" value={data.myDecisions.changes_requested || 0} tone="warn" />
              <DecisionRow Icon={XCircle} label="Rejected" value={data.myDecisions.rejected || 0} tone="danger" />
            </dl>
            <Link to="/senior/history" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
              See the full history
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Recent activity</h2>
            {data.recent.length === 0 ? (
              <p className="text-sm text-ink-muted">You have not made any decisions yet.</p>
            ) : (
              <ol className="space-y-3">
                {data.recent.map((record) => (
                  <li key={record.id} className="border-l-2 border-line pl-3">
                    <p className="text-sm text-ink">
                      <span className="font-medium capitalize">{record.action.replace(/_/g, ' ')}</span>
                      {' — '}
                      <span className="text-ink-muted">{record.materialTitle}</span>
                    </p>
                    <p className="text-2xs text-ink-faint">
                      {record.subjectName}{record.unitNumber ? ` · Unit ${record.unitNumber}` : ''} · {formatRelative(record.createdAt)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      <Alert tone="neutral" className="mt-8">
        A badge applies to the exact revision you approved. If the uploader changes the file or
        moves it afterwards, the badge is withdrawn automatically and it returns to this queue.
        You cannot review your own uploads.
      </Alert>
    </Page>
  );
}

function QueueTile({ to, Icon, label, value, highlight, verified }: { to: string; Icon: typeof Inbox; label: string; value: number; highlight?: boolean; verified?: boolean }) {
  return (
    <Link to={to} className="flex flex-col gap-1 bg-surface p-4 transition-colors hover:bg-surface-sunken">
      <span className={cn('flex items-center gap-2 text-sm', verified ? 'text-verified' : 'text-ink-muted')}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </span>
      <span className={cn('text-2xl font-semibold tabular-nums', value > 0 && highlight ? 'text-accent' : verified ? 'text-verified' : 'text-ink')}>
        {value}
      </span>
    </Link>
  );
}

function DecisionRow({ Icon, label, value, tone }: { Icon: typeof ShieldCheck; label: string; value: number; tone: 'verified' | 'warn' | 'danger' }) {
  const colours = { verified: 'text-verified', warn: 'text-warn', danger: 'text-danger' };
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className={cn('flex items-center gap-2 text-sm', colours[tone])}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-sm font-semibold tabular-nums text-ink">{value}</dd>
      <Badge tone="neutral" className="sr-only">{value}</Badge>
    </div>
  );
}
